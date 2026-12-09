using System.Globalization;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using MiniWebsite.Application.Admin.EmailTemplates;
using MiniWebsite.Application.Admin.Invoices;
using MiniWebsite.Application.Admin.KitManagement;
using MiniWebsite.Application.Admin.KitManagement.Dtos;
using MiniWebsite.Application.Common;
using MiniWebsite.Application.Common.Extensions;
using MiniWebsite.Application.Common.Interfaces;
using MiniWebsite.Application.Common.Models;
using MiniWebsite.Application.Common.Options;
using MiniWebsite.Application.Portal.Dtos;
using MiniWebsite.Application.Uploads;
using MiniWebsite.Domain.Entities;
using MiniWebsite.Domain.Enums;
using MiniWebsite.Domain.Common;

namespace MiniWebsite.Application.Portal;

public partial class PortalService : IPortalService
{
    private static readonly HashSet<string> AllowedProfileContentTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        "image/jpeg", "image/jpg", "image/png", "image/gif", "image/webp",
    };

    private const string PartnerAgreementVersion = "SB-PA-2026.1";
    private const string PartnerAgreementEffectiveDate = "26 November 2026";
    private const string VerificationSubmittedMessage =
        "Your verification details have been submitted successfully! Our team will review the submitted information and update your verification status accordingly.";

    private static readonly Regex PanPattern = new("^[A-Z]{5}[0-9]{4}[A-Z]$", RegexOptions.Compiled);
    private static readonly Regex IfscPattern = new("^[A-Z]{4}0[A-Z0-9]{6}$", RegexOptions.Compiled);
    private static readonly Regex PinPattern = new("^[1-9][0-9]{5}$", RegexOptions.Compiled);
    private static readonly Regex GstinPattern = new("^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$", RegexOptions.Compiled);

    private readonly IApplicationDbContext _db;
    private readonly IAdminKitManagementService _kits;
    private readonly IAdminInvoiceAccessService _invoices;
    private readonly IObjectStorage _storage;
    private readonly IUploadedFileTracker _files;
    private readonly IPayoutAcceptanceService _payouts;
    private readonly ILibraryEmailSender _mail;
    private readonly AppOptions _app;
    private readonly ILogger<PortalService> _log;

    public PortalService(
        IApplicationDbContext db,
        IAdminKitManagementService kits,
        IAdminInvoiceAccessService invoices,
        IObjectStorage storage,
        IUploadedFileTracker files,
        IPayoutAcceptanceService payouts,
        ILibraryEmailSender mail,
        IOptions<AppOptions> app,
        ILogger<PortalService> log)
    {
        _db = db;
        _kits = kits;
        _invoices = invoices;
        _storage = storage;
        _files = files;
        _payouts = payouts;
        _mail = mail;
        _app = app.Value;
        _log = log;
    }

    public async Task<ApiResult<PortalMeDto>> GetMeAsync(string email, CancellationToken ct = default)
    {
        var user = await FindUserAsync(email, ct);
        if (user == null) return ApiResult<PortalMeDto>.Fail("User not found.");
        await TryNotifyReferralUnlockAsync(user, ct);

        var mwPaid = await _db.Invoices.AsNoTracking()
            .AnyAsync(i =>
                i.CardId != null
                && _db.Cards.Any(c => c.Id == i.CardId && c.UserId == user.Id)
                && (i.PaymentStatus == "Success" || i.PaymentStatus == "Paid"), ct);

        var agreementPaid = false;
        var verified = false;
        var franchiseInvoiceId = (int?)null;
        if (user.LoginRole == UserRole.Franchisee)
        {
            (agreementPaid, franchiseInvoiceId) = await FranchiseInvoiceFactsAsync(user.Id, email, ct);

            var v = await _db.FranchiseVerifications.AsNoTracking()
                .Where(x => x.UserId == user.Id)
                .OrderByDescending(x => x.Id)
                .Select(x => x.Status)
                .FirstOrDefaultAsync(ct);
            verified = string.Equals(v, "approved", StringComparison.OrdinalIgnoreCase)
                       || string.Equals(v, "verified", StringComparison.OrdinalIgnoreCase);
        }

        return ApiResult<PortalMeDto>.Ok(new PortalMeDto(
            user.Id,
            user.Email,
            user.FullName,
            RoleApi(user.LoginRole),
            user.Referral.ReferralCode,
            user.Referral.CollaborationEnabled ? "YES" : "NO",
            user.Referral.SaleskitEnabled ? "YES" : "NO",
            user.Referral.Influencer ? "YES" : "NO",
            mwPaid,
            agreementPaid,
            verified,
            ToPublicProfileUrl(user.ProfileImage),
            franchiseInvoiceId.HasValue,
            franchiseInvoiceId,
            user.AssignedRole?.RoleName,
            user.AssignedRole?.Prefix,
            user.OnboardingStage,
            user.ReferralEligibleAt,
            user.OnboardingStage == OnboardingStage.ReadyToSell
                && OnboardingAccess.PaysMembership(user.AssignedRole?.Prefix),
            OnboardingAccess.PaysMembership(user.AssignedRole?.Prefix)
                ? OnboardingAccess.MembershipFeeLabel(user.AssignedRole?.Prefix)
                : null));
    }

    /// <summary>One read for the paid-agreement check and the downloadable franchise invoice.</summary>
    private async Task<(bool AgreementPaid, int? InvoiceId)> FranchiseInvoiceFactsAsync(int userId, string email, CancellationToken ct)
    {
        var emailKey = email.Trim().ToLowerInvariant();
        try
        {
            var rows = await _db.Invoices.AsNoTracking()
                .Where(i =>
                    (i.UserId == userId || i.BillingEmail.ToLower() == emailKey)
                    && (i.ServiceName == "Franchisee Registration Fees"
                        || i.ServiceName == "Franchisee Registration"
                        || i.ServiceName == "DM Membership fees"
                        || i.ServiceName == "Franchisee Partner Plan Fees"
                        || i.ServiceName == "Membership fees"
                        || i.PaymentType.ToLower() == "franchisee"
                        || i.PaymentType == PlanCommissionValues.CategoryMembership
                        || i.ReferenceNumber.StartsWith("FRAN")))
                .Select(i => new
                {
                    i.Id,
                    Paid = i.PaymentStatus.ToLower() == "success" || i.PaymentStatus.ToLower() == "paid",
                    Downloadable = i.ServiceName == "Franchisee Registration Fees"
                        || i.ServiceName == "DM Membership fees"
                        || i.ServiceName == "Franchisee Partner Plan Fees"
                        || i.ServiceName == "Membership fees"
                        || i.PaymentType.ToLower() == "franchisee"
                        || i.PaymentType == PlanCommissionValues.CategoryMembership
                        || i.ReferenceNumber.StartsWith("FRAN"),
                })
                .ToListAsync(ct);

            var agreementPaid = rows.Any(i => i.Paid);
            var invoiceId = rows
                .Where(i => i.Downloadable)
                .OrderByDescending(i => i.Id)
                .Select(i => (int?)i.Id)
                .FirstOrDefault();
            return (agreementPaid, invoiceId);
        }
        catch
        {
            return (false, null);
        }
    }

    private readonly record struct VerificationDocs(
        string? Pan, string? Front, string? Back, string? Gst, string? Agreement, bool Accepted);

    private static VerificationDocs ParseVerificationDocs(string? documentPath)
    {
        if (string.IsNullOrWhiteSpace(documentPath)) return new(null, null, null, null, null, false);
        var parts = documentPath.Split('|');
        string? At(int i) => parts.Length > i && !string.IsNullOrWhiteSpace(parts[i]) ? parts[i].Trim() : null;
        return new(At(0), At(1), At(2), At(3), At(4), At(5) == "1");
    }

    private static string EncodeVerificationDocs(
        string pan, string front, string back, string gst, string agreement, bool accepted) =>
        $"{pan}|{front}|{back}|{gst}|{agreement}|{(accepted ? "1" : "0")}";

    private static bool IsBankComplete(Domain.Entities.UserBankDetails? bank) =>
        bank != null
        && !string.IsNullOrWhiteSpace(bank.BankName)
        && !string.IsNullOrWhiteSpace(bank.AccountHolderName)
        && !string.IsNullOrWhiteSpace(bank.AccountNumber)
        && !string.IsNullOrWhiteSpace(bank.IfscCode)
        && !string.IsNullOrWhiteSpace(bank.UpiId)
        && !string.IsNullOrWhiteSpace(bank.UpiName);

    private async Task SaveVerificationBankAsync(
        int userId, SubmitVerificationRequest request, string accountNumber, CancellationToken ct)
    {
        var entity = await _db.UserBankDetails.FirstOrDefaultAsync(b => b.UserId == userId, ct);
        var now = AppClock.Now;
        var holder = request.AccountHolder!.Trim();
        var ifsc = request.IfscCode!.Trim().ToUpperInvariant();
        var upi = (request.UpiId ?? "").Trim();
        var bankName = string.IsNullOrWhiteSpace(request.BankName) ? entity?.BankName ?? "" : request.BankName.Trim();
        var upiName = string.IsNullOrWhiteSpace(request.UpiName) ? entity?.UpiName ?? "" : request.UpiName.Trim();
        if (entity == null)
        {
            _db.UserBankDetails.Add(new Domain.Entities.UserBankDetails
            {
                UserId = userId,
                BankName = bankName,
                AccountHolderName = holder,
                AccountNumber = accountNumber,
                IfscCode = ifsc,
                UpiId = upi,
                UpiName = upiName,
                CreatedAt = now,
                UpdatedAt = now,
            });
            return;
        }

        entity.BankName = bankName;
        entity.AccountHolderName = holder;
        entity.AccountNumber = accountNumber;
        entity.IfscCode = ifsc;
        entity.UpiId = upi;
        entity.UpiName = upiName;
        entity.UpdatedAt = now;
    }

    private static bool VerificationLocked(string status)
    {
        var key = status.Trim().ToLowerInvariant();
        return key is "submitted" or "pending review" or "under review" or "approved" or "verified";
    }

    private static string MaskAccount(string value)
    {
        var digits = value.Trim();
        if (digits.Length <= 4) return digits;
        return new string('X', digits.Length - 4) + digits[^4..];
    }

    private static (string ContentType, string Title) PartnerAgreementFor(string? prefix) =>
        (prefix ?? "").Trim().ToUpperInvariant() switch
        {
            RolePrefixes.FranchisePartner => ("franchisee_agreement", "ShareBizz Franchise Partner Agreement"),
            RolePrefixes.DigitalMarketingPartner => ("franchisee_agreement", "ShareBizz Digital Marketing Partner Agreement"),
            RolePrefixes.PrintShopPartner => ("franchisee_agreement", "ShareBizz Print Shop Partner Agreement"),
            RolePrefixes.SocialMediaPartner => ("franchisee_agreement", "ShareBizz Social Media Partner Agreement"),
            RolePrefixes.FieldSalesPartner => ("franchisee_agreement", "ShareBizz Field Sales Partner Agreement"),
            RolePrefixes.FieldSalesTeam => ("franchisee_agreement", "ShareBizz Field Sales Partner Agreement"),
            _ => ("franchisee_agreement", "ShareBizz Partner Agreement"),
        };

    private static string? ValidateVerificationForm(SubmitVerificationRequest request)
    {
        var pan = (request.PanNumber ?? "").Trim().ToUpperInvariant();
        if (!PanPattern.IsMatch(pan))
            return "Enter a valid 10-character PAN (e.g. ABCDE1234F).";

        var panName = (request.PanFullName ?? "").Trim();
        if (panName.Length < 2 || panName.Length > 150 || !panName.Any(char.IsLetter))
            return "Enter your full name as per PAN.";

        if (string.IsNullOrWhiteSpace(request.AddressLine))
            return "Address is required.";
        if (request.AddressLine.Trim().Length > 500)
            return "Address is too long.";
        if (string.IsNullOrWhiteSpace(request.Area))
            return "Area / Locality is required.";
        if (request.Area.Trim().Length > 500)
            return "Area / Locality is too long.";
        if (string.IsNullOrWhiteSpace(request.District) || request.District.Trim().Length > 100)
            return "District is required.";
        if (string.IsNullOrWhiteSpace(request.City) || request.City.Trim().Length > 100)
            return "City is required.";
        if (string.IsNullOrWhiteSpace(request.State) || request.State.Trim().Length > 100)
            return "State is required.";
        var country = string.IsNullOrWhiteSpace(request.Country) ? "India" : request.Country.Trim();
        if (country.Length > 100)
            return "Country is required.";
        if (!PinPattern.IsMatch((request.Pincode ?? "").Trim()))
            return "Enter a valid 6-digit PIN code.";

        if (string.IsNullOrWhiteSpace(request.AccountHolder) || !request.AccountHolder.Any(char.IsLetter))
            return "Account holder name is required.";
        if (string.IsNullOrWhiteSpace(request.AccountNumber))
            return "Account number is required.";
        if (string.IsNullOrWhiteSpace(request.ConfirmAccountNumber))
            return "Re-enter the account number.";
        if (!IfscPattern.IsMatch((request.IfscCode ?? "").Trim().ToUpperInvariant()))
            return "Enter a valid IFSC code (e.g. SBIN0001234).";

        var upi = (request.UpiId ?? "").Trim();
        if (upi.Length > 0 && (upi.Length > 100 || upi.Contains(' ') || !upi.Contains('@') || upi.StartsWith('@') || upi.EndsWith('@')))
            return "Enter a valid UPI ID (e.g. yourname@upi).";

        var gst = (request.GstNumber ?? "").Trim().ToUpperInvariant();
        if (gst.Length > 0 && !GstinPattern.IsMatch(gst))
            return "Enter a valid 15-character GSTIN (e.g. 27ABCDE1234F1Z5).";

        if (!request.ElectronicAcceptance)
            return "Electronic acceptance is required.";
        return null;
    }

    private async Task TryNotifyReferralUnlockAsync(User user, CancellationToken ct)
    {
        var prefix = user.AssignedRole?.Prefix;
        if (!string.Equals(prefix, RolePrefixes.ShareBizzUser, StringComparison.OrdinalIgnoreCase)) return;
        if (user.ReferralUnlockNotifiedAt != null || user.ReferralEligibleAt == null) return;
        if (!OnboardingAccess.ReferralUnlocked(prefix, user.ReferralEligibleAt, AppClock.Now)) return;

        var sent = await _mail.TrySendAsync(EmailLibraryCatalog.ReferralActivation, user.Email, new Dictionary<string, string?>
        {
            ["first_name"] = string.IsNullOrWhiteSpace(user.FirstName) ? "there" : user.FirstName,
            ["dashboard_link"] = _mail.Page("dashboard"),
            ["programme_link"] = _mail.Page("refer-and-earn"),
        }, ct: ct);
        if (!sent) return;

        user.ReferralUnlockNotifiedAt = AppClock.Now;
        user.UpdatedAt = AppClock.Now;
        await _db.SaveChangesAsync(ct);
    }

    private async Task NotifyDocumentsReceivedAsync(
        User user, FranchiseVerification row, DateTime submittedAt, bool hasGst, CancellationToken ct)
    {
        var names = new List<string> { "PAN", "Aadhaar (front)", "Aadhaar (back)", "Agreement" };
        if (hasGst) names.Add("GST certificate");
        names.Add("Bank and UPI details");
        var list = string.Join("<br>", names.Select(System.Net.WebUtility.HtmlEncode));
        await _mail.TrySendAsync(EmailLibraryCatalog.DocumentsReceived, user.Email, new Dictionary<string, string?>
        {
            ["first_name"] = string.IsNullOrWhiteSpace(user.FirstName) ? "there" : user.FirstName,
            ["document_list"] = list,
            ["submission_date"] = EmailLibraryMessages.Date(submittedAt),
            ["reference_id"] = row.Id.ToString(CultureInfo.InvariantCulture),
            ["verification_status"] = "Submitted for Verification",
            ["dashboard_link"] = _mail.Page("verification"),
        }, ct: ct);
    }

    private async Task<Domain.Entities.User?> FindUserAsync(string email, CancellationToken ct) =>
        await _db.Users.FirstOrDefaultAsync(u => u.Email.ToLower() == email.Trim().ToLowerInvariant(), ct);
    private string ResolveProfileFsDir()
    {
        if (!string.IsNullOrWhiteSpace(_app.ProfileUploadsFsPath))
            return _app.ProfileUploadsFsPath.Trim();
        return "";
    }

    private string? ToPublicProfileUrl(string? stored)
    {
        if (string.IsNullOrWhiteSpace(stored)) return null;
        var path = stored.Trim().Replace('\\', '/');
        if (path.StartsWith("http://", StringComparison.OrdinalIgnoreCase)
            || path.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
            return path;

        if (_storage.IsEnabled && _storage.IsUnder(path, _storage.ProfilePrefix))
            return _storage.ProfileReadUrl(path);

        // Match PHP header.php: only use DB path when the file exists on disk.
        if (!ProfileImageFileExists(path)) return null;

        var baseUrl = (_app.SiteBaseUrl ?? "").TrimEnd('/');
        if (string.IsNullOrWhiteSpace(baseUrl)) return "/" + path.TrimStart('/');
        return baseUrl + "/" + path.TrimStart('/');
    }

    /// <summary>
    /// Public URL for ID card photo. PHP idcard stores paths like <c>uploads/…_profile.jpg</c>
    /// relative to <c>user/idcard/</c>; portal uploads use <c>assets/upload/profile_image/…</c>.
    /// </summary>
    private string? ToPublicIdCardImageUrl(string? stored)
    {
        if (string.IsNullOrWhiteSpace(stored)) return null;
        var path = stored.Trim().Replace('\\', '/');
        if (path.StartsWith("http://", StringComparison.OrdinalIgnoreCase)
            || path.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
            return path;

        // Legacy PHP idcard relative path
        if (path.StartsWith("uploads/", StringComparison.OrdinalIgnoreCase)
            || path.StartsWith("user/idcard/", StringComparison.OrdinalIgnoreCase))
        {
            var rel = path.StartsWith("user/idcard/", StringComparison.OrdinalIgnoreCase)
                ? path
                : "user/idcard/" + path.TrimStart('/');
            var baseUrl = (_app.SiteBaseUrl ?? "").TrimEnd('/');
            if (string.IsNullOrWhiteSpace(baseUrl)) return "/" + rel;
            return baseUrl + "/" + rel;
        }

        return ToPublicProfileUrl(stored);
    }

    private static string ImageContentType(string path, string? fromStorage)
    {
        if (!string.IsNullOrWhiteSpace(fromStorage)
            && fromStorage.StartsWith("image/", StringComparison.OrdinalIgnoreCase))
            return fromStorage.Split(';')[0].Trim();

        return Path.GetExtension(path).ToLowerInvariant() switch
        {
            ".png" => "image/png",
            ".gif" => "image/gif",
            ".webp" => "image/webp",
            _ => "image/jpeg",
        };
    }

    private string? TryResolveProfileFile(string relativePath)
    {
        var fsDir = ResolveProfileFsDir();
        if (string.IsNullOrWhiteSpace(fsDir)) return null;

        try
        {
            var prefix = string.IsNullOrWhiteSpace(_app.ProfileUploadsRelativePath)
                ? "assets/upload/profile_image"
                : _app.ProfileUploadsRelativePath.Trim().Trim('/').Replace('\\', '/');

            if (relativePath.StartsWith(prefix + "/", StringComparison.OrdinalIgnoreCase))
            {
                var name = Path.GetFileName(relativePath);
                if (string.IsNullOrWhiteSpace(name)) return null;
                var full = Path.Combine(fsDir, name);
                return File.Exists(full) ? full : null;
            }

            var siteRoot = Path.GetFullPath(Path.Combine(fsDir, "..", "..", ".."));
            var resolved = Path.GetFullPath(
                Path.Combine(siteRoot, relativePath.Replace('/', Path.DirectorySeparatorChar)));
            if (!resolved.StartsWith(siteRoot, StringComparison.OrdinalIgnoreCase)) return null;
            return File.Exists(resolved) ? resolved : null;
        }
        catch
        {
            return null;
        }
    }

    /// <summary>True when <paramref name="relativePath"/> exists under the PHP site root (or profile upload folder).</summary>
    private bool ProfileImageFileExists(string relativePath)
    {
        var fsDir = ResolveProfileFsDir();
        if (string.IsNullOrWhiteSpace(fsDir)) return true; // cannot verify — keep URL

        try
        {
            var prefix = string.IsNullOrWhiteSpace(_app.ProfileUploadsRelativePath)
                ? "assets/upload/profile_image"
                : _app.ProfileUploadsRelativePath.Trim().Trim('/').Replace('\\', '/');

            if (relativePath.StartsWith(prefix + "/", StringComparison.OrdinalIgnoreCase))
            {
                var name = Path.GetFileName(relativePath);
                if (string.IsNullOrWhiteSpace(name)) return false;
                return File.Exists(Path.Combine(fsDir, name));
            }

            // e.g. assets/images/… — resolve against site root (3 levels up from profile_image)
            var siteRoot = Path.GetFullPath(Path.Combine(fsDir, "..", "..", ".."));
            var full = Path.GetFullPath(
                Path.Combine(siteRoot, relativePath.Replace('/', Path.DirectorySeparatorChar)));
            if (!full.StartsWith(siteRoot, StringComparison.OrdinalIgnoreCase)) return false;
            return File.Exists(full);
        }
        catch
        {
            return false;
        }
    }

    private static ReferredUserRowDto MapReferredUserRow(ReferredUserSql row)
    {
        var validity = TryParseDate(row.CardValidityDate);
        var (profileStatus, profileClass) = ResolveDbProfileStatus(row.CardId, row.CardStatus, validity);
        var referredUserId = !string.IsNullOrWhiteSpace(row.ReferredUserCode)
            ? row.ReferredUserCode
            : row.UserId is > 0 ? row.UserId.Value.ToString(CultureInfo.InvariantCulture) : "N/A";

        return new ReferredUserRowDto(
            row.UserId,
            referredUserId,
            row.CardId,
            string.IsNullOrWhiteSpace(row.DbId) ? "N/A" : row.DbId,
            row.CardId is > 0,
            row.ReferredEmail ?? row.UserEmail,
            string.IsNullOrWhiteSpace(row.UserName) ? "Unknown" : row.UserName,
            string.IsNullOrWhiteSpace(row.UserContact) ? "N/A" : row.UserContact,
            FormatDate(row.JoinedOn) ?? FormatDate(row.ReferralDate) ?? "-",
            FormatDate(row.CardUploadedDate) ?? "-",
            FormatDate(validity) ?? "-",
            profileStatus,
            profileClass,
            string.IsNullOrWhiteSpace(row.OrderDescription) ? "-" : row.OrderDescription,
            row.CommissionStatus,
            StatusClass(row.CommissionStatus),
            row.Amount,
            row.PayableAmount,
            row.PartnerInvoiceId,
            row.PartnerInvoiceApproval,
            StatusClass(row.PartnerInvoiceApproval),
            row.SbPayoutStatus,
            StatusClass(row.SbPayoutStatus));
    }

    private static (string Text, string Class) ResolveDbProfileStatus(int? cardId, string? cardStatus, DateTime? expiry) =>
        ReferralRowLabels.DbProfileStatus(cardId, cardStatus, expiry);

    private static string StatusClass(string label) => ReferralRowLabels.StatusClass(label);

    private static string DescribeOrder(string? serviceName, string? planName) =>
        ReferralRowLabels.DescribeOrder(serviceName, planName);

    private static (string Label, string Tone) PartnerInvoiceApproval(string? paymentStatus, bool hasInvoice) =>
        ReferralRowLabels.PartnerInvoiceApproval(paymentStatus, hasInvoice);

    private static DateTime? TryParseDate(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw) || raw.StartsWith("0000", StringComparison.Ordinal)) return null;
        return DateTime.TryParse(raw, CultureInfo.InvariantCulture, DateTimeStyles.AssumeLocal, out var dt) ? dt : null;
    }

    private static string RoleApi(UserRole role) => role switch
    {
        UserRole.Customer => "CUSTOMER",
        UserRole.Franchisee => "FRANCHISEE",
        UserRole.Team => "TEAM",
        UserRole.Admin => "ADMIN",
        _ => "CUSTOMER"
    };

    private static string? FormatDate(DateTime? value)
    {
        if (value is not { } d || d.Year < 2) return null;
        return d.ToString("dd-MM-yyyy", CultureInfo.InvariantCulture);
    }

    private static string? FormatDate(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw) || raw.StartsWith("0000", StringComparison.Ordinal)) return null;
        return DateTime.TryParse(raw, CultureInfo.InvariantCulture, DateTimeStyles.AssumeLocal, out var dt)
            ? dt.ToString("dd-MM-yyyy", CultureInfo.InvariantCulture)
            : raw;
    }

    private sealed class BankSql
    {
        public string? BankName { get; set; }
        public string? AccountHolder { get; set; }
        public string? AccountNumber { get; set; }
        public string? IfscCode { get; set; }
        public string? UpiId { get; set; }
        public string? UpiName { get; set; }
    }

    internal sealed class ReferredUserSql
    {
        public int ReferralId { get; set; }
        public string? ReferredEmail { get; set; }
        public string? ReferralDate { get; set; }
        public decimal Amount { get; set; }
        public string? Status { get; set; }
        public string? PaymentDate { get; set; }
        public string? IsCollaboration { get; set; }
        public int? UserId { get; set; }
        public string ReferredUserCode { get; set; } = "";
        public string? ReferredRole { get; set; }
        public string? UserEmail { get; set; }
        public string? UserContact { get; set; }
        public string? UserName { get; set; }
        public DateTime? JoinedOn { get; set; }
        public int? CardId { get; set; }
        public string DbId { get; set; } = "";
        public string? CardStatus { get; set; }
        public string? CardUploadedDate { get; set; }
        public string? CardValidityDate { get; set; }
        public string? ComplimentaryEnabled { get; set; }
        public string? DPaymentStatus { get; set; }
        public string? DPaymentDate { get; set; }
        public string? FUserEmail { get; set; }
        public string OrderDescription { get; set; } = "";
        public string CommissionStatus { get; set; } = "Not Eligible";
        public decimal PayableAmount { get; set; }
        public int? PartnerInvoiceId { get; set; }
        public string PartnerInvoiceApproval { get; set; } = "Pending";
        public string SbPayoutStatus { get; set; } = "Pending";
    }

    internal sealed record ReferralOrderFact(
        int Id,
        int? UserId,
        DateTime InvoiceDate,
        string? ServiceName,
        string? PlanName,
        string? PaymentStatus);

    /// <summary>Referred user identity; earnings without a linked account fall back to their email.</summary>
    internal readonly record struct ReferredKey(int? UserId, string Email)
    {
        public static ReferredKey From(int? userId, string? email) => userId is int id
            ? new ReferredKey(id, "")
            : new ReferredKey(null, (email ?? "").Trim().ToLowerInvariant());
    }
}
