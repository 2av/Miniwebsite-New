using System.Globalization;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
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

public class PortalService : IPortalService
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

    public PortalService(
        IApplicationDbContext db,
        IAdminKitManagementService kits,
        IAdminInvoiceAccessService invoices,
        IObjectStorage storage,
        IUploadedFileTracker files,
        IPayoutAcceptanceService payouts,
        ILibraryEmailSender mail,
        IOptions<AppOptions> app)
    {
        _db = db;
        _kits = kits;
        _invoices = invoices;
        _storage = storage;
        _files = files;
        _payouts = payouts;
        _mail = mail;
        _app = app.Value;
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
            agreementPaid = await IsFranchiseAgreementPaidAsync(user.Id, email, ct);
            franchiseInvoiceId = await FindFranchiseInvoiceIdAsync(user.Id, email, ct);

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

    public async Task<ApiResult<ReferralPageDto>> GetReferralAsync(string email, CancellationToken ct = default)
    {
        var user = await FindUserAsync(email, ct);
        if (user == null) return ApiResult<ReferralPageDto>.Fail("User not found.");
        if (!PortalMenu.AllowsReferralArea(user))
            return ApiResult<ReferralPageDto>.Fail("You do not have access to this page.");
        await _payouts.EnsureDueAsync(user.Id, ct);

        var isTeam = PortalMenu.IsSalesDetails(user.AssignedRole?.Prefix);

        var earnings = await _db.ReferralEarnings.AsNoTracking()
            .Where(re => re.ReferrerUserId == user.Id)
            .ToListAsync(ct);

        var pendingAmount = earnings.Where(e => e.Status == "Pending").Sum(e => e.Amount);
        var totalEarning = earnings.Sum(e => e.Amount);

        var referredIdsFromUsers = await _db.Users.AsNoTracking()
            .Where(u => u.Referral.ReferrerUserId == user.Id)
            .Select(u => u.Id)
            .ToListAsync(ct);

        var allReferredKeys = earnings
            .Select(e => ReferredKey.From(e.ReferredUserId, e.ReferredEmail))
            .Where(k => k.UserId != null || k.Email.Length > 0)
            .Concat(referredIdsFromUsers.Select(id => ReferredKey.From(id, null)))
            .Distinct()
            .Take(500)
            .ToList();

        var allReferredIds = allReferredKeys
            .Where(k => k.UserId != null)
            .Select(k => k.UserId!.Value)
            .ToList();

        var userById = allReferredIds.Count == 0
            ? new Dictionary<int, Domain.Entities.User>()
            : await _db.Users.AsNoTracking()
                .Where(u => allReferredIds.Contains(u.Id))
                .ToDictionaryAsync(u => u.Id, ct);

        var cards = allReferredIds.Count == 0
            ? new List<Domain.Entities.Card>()
            : await _db.Cards.AsNoTracking()
                .Where(c => c.UserId != null && allReferredIds.Contains(c.UserId.Value))
                .OrderByDescending(c => c.Id)
                .ToListAsync(ct);

        var cardByUser = new Dictionary<int, Domain.Entities.Card>();
        foreach (var c in cards)
            cardByUser.TryAdd(c.UserId!.Value, c);
        var cardSales = await CardSales.ByCardIdAsync(_db, cards.Select(c => c.Id).ToList(), ct);

        var linkedInvoiceIds = earnings.Where(e => e.InvoiceId != null).Select(e => e.InvoiceId!.Value).Distinct().ToList();
        var orderFacts = allReferredIds.Count == 0 && linkedInvoiceIds.Count == 0
            ? new List<ReferralOrderFact>()
            : await _db.Invoices.AsNoTracking()
                .Where(i =>
                    (i.UserId != null && allReferredIds.Contains(i.UserId.Value))
                    || linkedInvoiceIds.Contains(i.Id))
                .Select(i => new ReferralOrderFact(
                    i.Id,
                    i.UserId,
                    i.InvoiceDate,
                    i.ServiceName,
                    i.PlanName,
                    i.PaymentStatus))
                .ToListAsync(ct);
        var ordersByUser = orderFacts
            .Where(i => i.UserId != null)
            .GroupBy(i => i.UserId!.Value)
            .ToDictionary(g => g.Key, g => g.Select(i => (i.Id, i.InvoiceDate)).ToList());
        var orderById = orderFacts.ToDictionary(i => i.Id);

        var earningIds = earnings.Select(e => e.Id).ToList();
        var paymentRows = earningIds.Count == 0
            ? []
            : await _db.ReferralPayments.AsNoTracking()
                .Where(p => earningIds.Contains(p.ReferralEarningId))
                .Select(p => new { p.ReferralEarningId, p.Amount, p.PaymentDate })
                .ToListAsync(ct);
        var paymentsByEarning = paymentRows
            .GroupBy(p => p.ReferralEarningId)
            .ToDictionary(g => g.Key, g => (Paid: g.Sum(x => x.Amount), Last: (DateTime?)g.Max(x => x.PaymentDate)));

        var paidCardUsers = await CardSales.PaidUserIdsAsync(_db, allReferredIds, ct);
        var partnerInvoices = await _db.Invoices.AsNoTracking()
            .Where(i => i.UserId == user.Id)
            .Select(i => new { i.Id, i.PaymentStatus })
            .ToListAsync(ct);

        var earningByReferred = earnings
            .GroupBy(e => ReferredKey.From(e.ReferredUserId, e.ReferredEmail))
            .ToDictionary(g => g.Key, g => g.OrderByDescending(x => x.Id).First());

        var referredRows = new List<ReferredUserSql>();
        foreach (var key in allReferredKeys)
        {
            Domain.Entities.User? ud = null;
            Domain.Entities.Card? dc = null;
            if (key.UserId is int referredId)
            {
                userById.TryGetValue(referredId, out ud);
                cardByUser.TryGetValue(referredId, out dc);
            }
            earningByReferred.TryGetValue(key, out var re);
            var sale = dc == null ? CardSale.Unpaid : CardSales.For(cardSales, dc.Id);
            var amount = re?.Amount ?? 0;
            paymentsByEarning.TryGetValue(re?.Id ?? 0, out var pay);

            ReferralOrderFact? order = null;
            if (re != null)
            {
                var candidates = re.ReferredUserId is int orderUserId
                    ? ordersByUser.GetValueOrDefault(orderUserId) ?? []
                    : [];
                var orderId = ReferralOrderMatching.ResolveInvoiceId(re.InvoiceId, re.ReferralDate, candidates);
                if (orderId is int resolvedId)
                    orderById.TryGetValue(resolvedId, out order);
            }

            var customerPaid = sale.Paid
                || (ud != null && paidCardUsers.Contains(ud.Id))
                || (order != null && CardSales.IsPaid(order.PaymentStatus))
                || string.Equals(re?.Status, "Paid", StringComparison.OrdinalIgnoreCase)
                || pay.Paid > 0;
            var isRejected = string.Equals(re?.Status, "Rejected", StringComparison.OrdinalIgnoreCase);
            var referralLocked = !OnboardingAccess.ReferralUnlocked(
                user.AssignedRole?.Prefix, user.ReferralEligibleAt, AppClock.Now);
            var commission = isRejected
                ? "Rejected"
                : amount <= 0 || !customerPaid || referralLocked
                    ? "Not Eligible"
                    : "Eligible";
            var pending = Math.Max(0, amount - pay.Paid);
            var isPaid = string.Equals(re?.Status, "Paid", StringComparison.OrdinalIgnoreCase)
                         || (amount > 0 && pending <= 0);
            string payout;
            if (isRejected && pay.Paid <= 0)
                payout = "Rejected";
            else if (isPaid)
            {
                var paidOn = re?.PaymentDate ?? (pay.Paid > 0 ? pay.Last : null);
                payout = "Paid on " + (paidOn ?? AppClock.Now).ToString("dd-MM-yyyy", CultureInfo.InvariantCulture);
            }
            else
                payout = "Pending";

            var commissionGst = decimal.Round(amount * 0.18m, 2, MidpointRounding.AwayFromZero);
            var priorFy = re == null
                ? 0m
                : earnings
                    .Where(other => other.Id != re.Id && other.Amount > 0 && other.Status != "Rejected")
                    .Where(other =>
                    {
                        var saleDay = DateOnly.FromDateTime(re.ReferralDate);
                        var (fyStart, fyEnd) = ReferralCommissionRules.FinancialYearRange(saleDay);
                        var otherDay = DateOnly.FromDateTime(other.ReferralDate);
                        if (otherDay < fyStart || otherDay > fyEnd) return false;
                        return other.ReferralDate < re.ReferralDate
                            || (other.ReferralDate == re.ReferralDate && other.Id < re.Id);
                    })
                    .Sum(other => other.Amount);
            var tds = ReferralCommissionRules.TdsFor(priorFy, amount);
            var partnerInvoice = partnerInvoices
                .Where(i => i.Id != order?.Id)
                .OrderByDescending(i => i.Id)
                .FirstOrDefault();
            var (approval, _) = PartnerInvoiceApproval(partnerInvoice?.PaymentStatus, partnerInvoice != null);
            var dbId = dc == null
                ? ""
                : UserCodeGenerator.FormatDbId(string.IsNullOrWhiteSpace(dc.DbCode) ? dc.Slug : dc.DbCode);

            referredRows.Add(new ReferredUserSql
            {
                ReferralId = re?.Id ?? 0,
                ReferredEmail = re?.ReferredEmail ?? ud?.Email,
                ReferralDate = (re?.ReferralDate ?? ud?.CreatedAt)?.ToString("o", CultureInfo.InvariantCulture),
                Amount = amount,
                Status = re?.Status ?? "Pending",
                PaymentDate = re?.PaymentDate?.ToString("o", CultureInfo.InvariantCulture),
                IsCollaboration = re?.IsCollaboration ?? "NO",
                UserId = ud?.Id,
                ReferredUserCode = ud == null ? "" : UserCodeGenerator.FormatDisplay(ud.UserCode),
                ReferredRole = ud == null ? null : RoleApi(ud.LoginRole),
                UserEmail = ud?.Email,
                UserContact = ud?.Phone,
                UserName = ud?.FullName,
                JoinedOn = ud?.CreatedAt,
                CardId = dc?.Id,
                DbId = dbId,
                CardStatus = dc?.CardStatus,
                CardUploadedDate = dc?.CreatedAt?.ToString("o", CultureInfo.InvariantCulture),
                CardValidityDate = dc?.ValidityDate?.ToString("o", CultureInfo.InvariantCulture),
                ComplimentaryEnabled = dc?.ComplimentaryEnabled,
                DPaymentStatus = dc == null ? null : sale.Paid ? "Success" : sale.Status,
                DPaymentDate = dc == null ? null : sale.PaidOn?.ToString("o", CultureInfo.InvariantCulture),
                FUserEmail = dc?.FranchiseeEmail,
                OrderDescription = order == null ? "" : DescribeOrder(order.ServiceName, order.PlanName),
                CommissionStatus = commission,
                PayableAmount = amount + commissionGst - tds,
                PartnerInvoiceId = partnerInvoice?.Id,
                PartnerInvoiceApproval = approval,
                SbPayoutStatus = payout,
            });
        }

        referredRows = referredRows
            .OrderByDescending(r => r.ReferralId)
            .ThenByDescending(r => TryParseDate(r.ReferralDate) ?? DateTime.MinValue)
            .ToList();

        var totalSales = 0;
        var totalMwCreated = 0;
        if (isTeam)
        {
            totalSales = referredRows
                .Where(r => !string.IsNullOrWhiteSpace(r.UserEmail)
                            && string.Equals(r.DPaymentStatus, "Success", StringComparison.OrdinalIgnoreCase))
                .Select(r => r.UserEmail!.Trim().ToLowerInvariant())
                .Distinct()
                .Count();

            totalMwCreated = referredRows.Count(r => r.CardId is > 0);
        }

        var bankEntity = await _db.UserBankDetails.AsNoTracking()
            .FirstOrDefaultAsync(b => b.UserId == user.Id, ct);

        var bank = bankEntity == null
            ? null
            : new BankSql
            {
                BankName = bankEntity.BankName,
                AccountHolder = bankEntity.AccountHolderName,
                AccountNumber = bankEntity.AccountNumber,
                IfscCode = bankEntity.IfscCode,
                UpiId = bankEntity.UpiId,
                UpiName = bankEntity.UpiName,
            };

        var bankComplete = !string.IsNullOrWhiteSpace(bank?.BankName)
            && !string.IsNullOrWhiteSpace(bank?.AccountHolder)
            && !string.IsNullOrWhiteSpace(bank?.AccountNumber)
            && !string.IsNullOrWhiteSpace(bank?.IfscCode)
            && !string.IsNullOrWhiteSpace(bank?.UpiId)
            && !string.IsNullOrWhiteSpace(bank?.UpiName);

        var code = user.Referral.ReferralCode ?? "";
        var link = string.IsNullOrWhiteSpace(code) ? "" : $"/registration/customer?ref={code}";
        var role = RoleApi(user.LoginRole);
        var pageTitle = isTeam ? "Sales Details" : "Referral Details";

        var referredUsers = referredRows.Select(MapReferredUserRow).ToList();
        var legacyEarnings = referredRows
            .Where(r => r.ReferralId > 0)
            .Select(e => new ReferralEarningRowDto(
                e.ReferralId,
                e.ReferredEmail,
                e.Status,
                e.Amount,
                FormatDate(e.ReferralDate),
                e.Status))
            .ToList();

        return ApiResult<ReferralPageDto>.Ok(new ReferralPageDto(
            role,
            isTeam,
            pageTitle,
            code,
            link,
            pendingAmount,
            totalEarning,
            referredRows.Count,
            totalSales,
            totalMwCreated,
            bankComplete,
            new BankDetailsDto(
                bank?.BankName, bank?.AccountHolder, bank?.AccountNumber,
                bank?.IfscCode, bank?.UpiId, bank?.UpiName),
            referredUsers,
            legacyEarnings));
    }

    public async Task<ApiResult> SaveBankDetailsAsync(SaveBankDetailsRequest request, CancellationToken ct = default)
    {
        var email = request.Email.Trim().ToLowerInvariant();
        var bankUser = await FindUserAsync(email, ct);
        if (bankUser == null) return ApiResult.Fail("No account found for this email.");
        if (!PortalMenu.AllowsReferralArea(bankUser.AssignedRole?.Prefix))
            return ApiResult.Fail("You do not have access to this page.");

        if (string.IsNullOrWhiteSpace(request.BankName) || string.IsNullOrWhiteSpace(request.AccountHolder)
            || string.IsNullOrWhiteSpace(request.AccountNumber) || string.IsNullOrWhiteSpace(request.IfscCode)
            || string.IsNullOrWhiteSpace(request.UpiId) || string.IsNullOrWhiteSpace(request.UpiName))
            return ApiResult.Fail("All fields are mandatory. Please fill all the required fields.");

        var userId = await _db.Users.AsNoTracking()
            .Where(u => u.Email == email)
            .Select(u => (int?)u.Id)
            .FirstOrDefaultAsync(ct);
        if (userId == null)
            return ApiResult.Fail("No account found for this email.");

        var entity = await _db.UserBankDetails.FirstOrDefaultAsync(b => b.UserId == userId, ct);
        var now = AppClock.Now;

        if (entity != null)
        {
            entity.BankName = request.BankName.Trim();
            entity.AccountHolderName = request.AccountHolder.Trim();
            entity.AccountNumber = request.AccountNumber.Trim();
            entity.IfscCode = request.IfscCode.Trim();
            entity.UpiId = request.UpiId.Trim();
            entity.UpiName = request.UpiName.Trim();
            entity.UpdatedAt = now;
            await _db.SaveChangesAsync(ct);
            return ApiResult.Ok("Bank details updated successfully!");
        }

        _db.UserBankDetails.Add(new Domain.Entities.UserBankDetails
        {
            UserId = userId.Value,
            BankName = request.BankName.Trim(),
            AccountHolderName = request.AccountHolder.Trim(),
            AccountNumber = request.AccountNumber.Trim(),
            IfscCode = request.IfscCode.Trim(),
            UpiId = request.UpiId.Trim(),
            UpiName = request.UpiName.Trim(),
            CreatedAt = now,
            UpdatedAt = now,
        });
        await _db.SaveChangesAsync(ct);
        return ApiResult.Ok("Bank details saved successfully!");
    }

    public async Task<ApiResult<IReadOnlyList<InvoiceListItemDto>>> ListInvoicesForCardAsync(
        string email, int cardId, CancellationToken ct = default)
    {
        if (cardId <= 0) return ApiResult<IReadOnlyList<InvoiceListItemDto>>.Fail("Invalid card id.");
        var userId = await _db.FindUserIdAsync(email, ct);

        var owns = userId != null && await _db.Cards.AsNoTracking()
            .AnyAsync(c =>
                c.Id == cardId
                && (c.UserId == userId || c.FranchiseeUserId == userId), ct);
        if (!owns) return ApiResult<IReadOnlyList<InvoiceListItemDto>>.Fail("Access denied.");

        var rows = await _db.Invoices.AsNoTracking()
            .Where(i => i.CardId == cardId)
            .OrderByDescending(i => i.Id)
            .Select(i => new
            {
                i.Id,
                i.InvoiceNumber,
                i.InvoiceDate,
                Amount = i.TotalAmount,
                Status = i.PaymentType ?? "",
            })
            .ToListAsync(ct);

        IReadOnlyList<InvoiceListItemDto> list = rows.Select(r => new InvoiceListItemDto(
            r.Id, r.InvoiceNumber, FormatDate(r.InvoiceDate), r.Amount, r.Status)).ToList();
        return ApiResult<IReadOnlyList<InvoiceListItemDto>>.Ok(list);
    }

    public async Task<ApiResult<InvoiceDetailDto>> GetInvoiceAsync(string email, int invoiceId, CancellationToken ct = default)
    {
        var row = await _db.Invoices.AsNoTracking()
            .FirstOrDefaultAsync(i => i.Id == invoiceId, ct);

        if (row == null) return ApiResult<InvoiceDetailDto>.Fail("Invoice not found.");

        var userId = await _db.FindUserIdAsync(email, ct);
        var allowed = userId != null && row.UserId == userId;
        if (!allowed)
        {
            var cardOk = userId != null && row.CardId is > 0 && await _db.Cards.AsNoTracking()
                .AnyAsync(c =>
                    c.Id == row.CardId.Value
                    && (c.UserId == userId || c.FranchiseeUserId == userId), ct);
            if (!cardOk) return ApiResult<InvoiceDetailDto>.Fail("Access denied.");
        }

        return ApiResult<InvoiceDetailDto>.Ok(new InvoiceDetailDto(
            row.Id, row.InvoiceNumber, FormatDate(row.InvoiceDate),
            row.BillingName, row.UserEmail, row.BillingContact, row.ServiceName,
            row.TotalAmount, row.BillingGstNumber, "Use /html endpoint to download printable invoice."));
    }

    public async Task<ApiResult<BillingInvoicesDto>> GetBillingInvoicesAsync(string email, CancellationToken ct = default)
    {
        var userId = await _db.FindUserIdAsync(email, ct);
        if (userId == null) return ApiResult<BillingInvoicesDto>.Fail("User not found.");
        var emailKey = email.Trim().ToLowerInvariant();

        var rows = await _db.Invoices.AsNoTracking()
            .Where(i => i.UserId == userId || i.BillingEmail.ToLower() == emailKey)
            .OrderByDescending(i => i.InvoiceDate)
            .ThenByDescending(i => i.Id)
            .ToListAsync(ct);

        var membership = rows
            .Where(i => i.UserId == userId || string.Equals(i.BillingEmail, emailKey, StringComparison.OrdinalIgnoreCase))
            .Where(IsMembershipInvoice)
            .Select(i =>
            {
                var when = i.InvoiceDate.Year > 1 ? i.InvoiceDate : i.CreatedAt ?? AppClock.Now;
                var plan = FirstText(i.PlanName, i.ServiceName, "Membership");
                var validity = (i.PlanValidity ?? "").Trim();
                if (validity.Length > 0 && !plan.Contains(validity, StringComparison.OrdinalIgnoreCase))
                    plan = plan + " – " + validity;
                return new MembershipInvoiceRowDto(
                    i.Id,
                    when.Year,
                    i.InvoiceNumber,
                    FormatDate(when) ?? "",
                    plan,
                    i.TotalAmount,
                    MembershipPaymentLabel(i.PaymentStatus));
            })
            .ToList();

        var self = rows
            .Where(i => i.UserId == userId && i.PaymentType == ReferralCommissionRules.PaymentType)
            .Select(i =>
            {
                var status = string.IsNullOrWhiteSpace(i.PayoutStatus) ? i.PaymentStatus : i.PayoutStatus;
                if (!PayoutWorkflowStatus.ShownToPartner(status)) return null;
                var doc = ReferralCommissionInvoiceFactory.Read(i.CommissionSnapshot);
                var when = i.InvoiceDate.Year > 1 ? i.InvoiceDate : i.CreatedAt ?? AppClock.Now;
                return new SelfInvoiceRowDto(
                    i.Id,
                    i.InvoiceNumber,
                    doc?.InvoiceDate ?? FormatDate(when) ?? "",
                    doc?.EarningsPeriod ?? i.ServiceDescription ?? "",
                    doc?.FinancialYear ?? "",
                    doc?.NetPayable ?? i.FinalAmount,
                    status ?? "");
            })
            .Where(row => row != null)
            .Cast<SelfInvoiceRowDto>()
            .ToList();

        return ApiResult<BillingInvoicesDto>.Ok(new BillingInvoicesDto(membership, self));
    }

    private static bool IsMembershipInvoice(Invoice invoice)
    {
        if (string.Equals(invoice.PaymentType, ReferralCommissionRules.PaymentType, StringComparison.Ordinal))
            return false;
        if (string.Equals(invoice.PaymentType, PlanCommissionValues.CategoryDbProfile, StringComparison.OrdinalIgnoreCase))
            return false;
        if (string.Equals(invoice.PaymentType, PlanCommissionValues.CategoryMembership, StringComparison.OrdinalIgnoreCase)
            || string.Equals(invoice.PaymentType, "franchisee", StringComparison.OrdinalIgnoreCase))
            return true;

        var service = (invoice.ServiceName ?? "").Trim();
        if (service is "Franchisee Registration Fees" or "Franchisee Registration"
            or "DM Membership fees" or "Franchisee Partner Plan Fees"
            or "Digital Marketing Partner Plan Fees" or "Field Sales Partner Plan Fees"
            or "Print Shop Partner Plan Fees" or "Membership Plan Fees" or "Membership fees")
            return true;

        return (invoice.ReferenceNumber ?? "").StartsWith("FRAN", StringComparison.OrdinalIgnoreCase);
    }

    private static string MembershipPaymentLabel(string? status) => (status ?? "").Trim().ToLowerInvariant() switch
    {
        "success" or "paid" => "Paid",
        "failed" => "Failed",
        "refunded" => "Refunded",
        "rejected" => "Rejected",
        _ => "Pending",
    };

    private static string FirstText(params string?[] values)
    {
        foreach (var value in values)
        {
            var text = (value ?? "").Trim();
            if (text.Length > 0) return text;
        }
        return "";
    }

    public async Task<ApiResult<InvoiceHtmlResult>> GetInvoiceHtmlAsync(string email, int invoiceId, CancellationToken ct = default)
    {
        var detail = await GetInvoiceAsync(email, invoiceId, ct);
        if (!detail.Success) return ApiResult<InvoiceHtmlResult>.Fail(detail.Message ?? "Access denied.");
        return await _invoices.GetInvoiceHtmlByIdAsync(invoiceId, ct);
    }

    public async Task<ApiResult<InvoiceHtmlResult>> GetFranchiseInvoiceHtmlAsync(string email, CancellationToken ct = default)
    {
        var user = await FindUserAsync(email, ct);
        if (user == null) return ApiResult<InvoiceHtmlResult>.Fail("User not found.");
        if (user.LoginRole != UserRole.Franchisee)
            return ApiResult<InvoiceHtmlResult>.Fail("Franchisee invoice is only available for franchisee accounts.");

        var invoiceId = await FindFranchiseInvoiceIdAsync(user.Id, email, ct);
        if (!invoiceId.HasValue)
            return ApiResult<InvoiceHtmlResult>.Fail("Invoice will be available only after franchise agreement payment verification.");

        return await _invoices.GetInvoiceHtmlByIdAsync(invoiceId.Value, ct);
    }

    public async Task<ApiResult<KitExplorerDto>> GetKitExplorerAsync(
        string email, string category, int folderId, CancellationToken ct = default)
    {
        var user = await FindUserAsync(email, ct);
        if (user == null) return ApiResult<KitExplorerDto>.Fail("User not found.");
        if (!PortalMenu.Allows(user, PortalMenu.Marketing))
            return ApiResult<KitExplorerDto>.Fail("You do not have access to this page.");
        return await _kits.GetExplorerAsync(category, folderId, ct);
    }

    public async Task<ApiResult<VerificationStatusDto>> GetVerificationAsync(string email, CancellationToken ct = default)
    {
        var me = await GetMeAsync(email, ct);
        if (!me.Success || me.Data == null) return ApiResult<VerificationStatusDto>.Fail(me.Message ?? "User not found.");
        if (!OnboardingAccess.Allows(
                me.Data.RolePrefix, me.Data.OnboardingStage, me.Data.ReferralEligibleAt, PortalMenu.Verification, AppClock.Now))
            return ApiResult<VerificationStatusDto>.Fail("You do not have access to this page.");

        var agreementPaid = OnboardingAccess.DocumentsOpen(
            me.Data.RolePrefix, me.Data.OnboardingStage, me.Data.ReferralEligibleAt, AppClock.Now);

        var status = "pending";
        string? message = null;
        string? pan = null, front = null, back = null, gstDoc = null, agreementDoc = null;
        string? remarks = null, reviewedAt = null, reviewedBy = null;
        var accepted = false;
        var isLocked = false;

        var profile = await _db.Users.AsNoTracking()
            .Where(u => u.Id == me.Data.UserId)
            .Select(u => new
            {
                u.Address.Gst,
                u.Address.AddressLine,
                u.Address.Address2,
                u.Address.District,
                u.Address.City,
                u.Address.State,
                u.Address.Country,
                u.Address.Pincode,
            })
            .FirstOrDefaultAsync(ct);
        var bank = await _db.UserBankDetails.AsNoTracking()
            .FirstOrDefaultAsync(b => b.UserId == me.Data.UserId, ct);
        var gstNumber = profile?.Gst?.Trim();
        string? panNumber = null, panName = null, acceptedAt = null;
        DateTime? rowSubmittedAt = null, rowReviewedAt = null;

        try
        {
            var row = await _db.FranchiseVerifications.AsNoTracking()
                .Where(v => v.UserId == me.Data.UserId)
                .OrderByDescending(v => v.Id)
                .FirstOrDefaultAsync(ct);

            if (row != null)
            {
                status = string.IsNullOrWhiteSpace(row.Status) ? "pending" : row.Status.Trim();
                var docs = ParseVerificationDocs(row.DocumentPath);
                pan = docs.Pan;
                front = docs.Front;
                back = docs.Back;
                gstDoc = docs.Gst;
                agreementDoc = docs.Agreement;
                accepted = docs.Accepted;
                remarks = row.AdminRemarks;
                reviewedAt = FormatDateTime(row.ReviewedAt);
                reviewedBy = row.ReviewedBy;
                panNumber = row.PanNumber;
                panName = row.PanFullName;
                acceptedAt = FormatDateTime(row.AcceptedAt);
                rowSubmittedAt = row.SubmittedAt;
                rowReviewedAt = row.ReviewedAt;
                isLocked = VerificationLocked(status);
            }
        }
        catch
        {
            status = "pending";
        }

        message = status.ToLowerInvariant() switch
        {
            "approved" or "verified" => "Congratulations! Your verification has been approved successfully.",
            "rejected" => "Your verification was not approved. Please review the remarks and submit the corrected details.",
            "resubmission" or "resubmission required" or "correction required" or "resubmit" =>
                "Your submitted information requires correction. Please review the remarks provided by the ShareBizz verification team and resubmit the required details.",
            "under review" => "Your verification is under review. Our team will update your status once the review is complete.",
            "submitted" or "pending review" =>
                "Your verification details have been submitted successfully! Our team will review the submitted information and update your verification status accordingly.",
            _ => "Complete your verification details to activate your account for all eligible features, including payouts, commissions and partner benefits.",
        };

        var canSubmit = agreementPaid && !isLocked
            && !string.Equals(status, "approved", StringComparison.OrdinalIgnoreCase)
            && !string.Equals(status, "verified", StringComparison.OrdinalIgnoreCase);
        var agreement = PartnerAgreementFor(me.Data.RolePrefix);
        var accountNumber = bank?.AccountNumber;
        if (isLocked && !string.IsNullOrWhiteSpace(accountNumber))
            accountNumber = MaskAccount(accountNumber);
        var historyEvents = await _db.VerificationReviewEvents.AsNoTracking()
            .Where(e => e.UserId == me.Data.UserId)
            .ToListAsync(ct);
        var history = VerificationHistory.Build(
            historyEvents,
            rowSubmittedAt,
            rowReviewedAt,
            status,
            remarks,
            reviewedBy);

        return ApiResult<VerificationStatusDto>.Ok(new VerificationStatusDto(
            status,
            message,
            canSubmit,
            agreementPaid,
            isLocked,
            ToVerificationPublicUrl(pan),
            ToVerificationPublicUrl(front),
            ToVerificationPublicUrl(back),
            remarks,
            reviewedAt,
            reviewedBy,
            ToVerificationPublicUrl(gstDoc),
            ToVerificationPublicUrl(agreementDoc),
            gstNumber,
            bank?.BankName,
            bank?.AccountHolderName,
            accountNumber,
            bank?.IfscCode,
            bank?.UpiId,
            bank?.UpiName,
            accepted,
            panNumber,
            panName,
            profile?.AddressLine,
            profile?.Address2,
            profile?.District,
            profile?.City,
            profile?.State,
            string.IsNullOrWhiteSpace(profile?.Country) ? "India" : profile!.Country,
            profile?.Pincode,
            agreement.Title,
            agreement.ContentType,
            PartnerAgreementVersion,
            PartnerAgreementEffectiveDate,
            acceptedAt,
            history));
    }

    public async Task<ApiResult<VerificationStatusDto>> SubmitVerificationAsync(
        SubmitVerificationRequest request, CancellationToken ct = default)
    {
        var email = (request.Email ?? "").Trim();
        if (string.IsNullOrWhiteSpace(email))
            return ApiResult<VerificationStatusDto>.Fail("Email is required.");

        var current = await GetVerificationAsync(email, ct);
        if (!current.Success || current.Data == null)
            return ApiResult<VerificationStatusDto>.Fail(current.Message ?? "Unable to load verification.");
        if (!current.Data.AgreementPaid)
            return ApiResult<VerificationStatusDto>.Fail("Document verification is not open yet.");
        if (current.Data.IsLocked)
            return ApiResult<VerificationStatusDto>.Fail("Documents are locked and cannot be changed.");

        var formError = ValidateVerificationForm(request);
        if (formError != null)
            return ApiResult<VerificationStatusDto>.Fail(formError);

        var panNumber = request.PanNumber!.Trim().ToUpperInvariant();
        var panName = request.PanFullName!.Trim();
        var gstNumber = (request.GstNumber ?? "").Trim().ToUpperInvariant();
        var hasGst = gstNumber.Length > 0;
        var accountNumber = request.AccountNumber!.Trim();
        var confirmAccount = (request.ConfirmAccountNumber ?? "").Trim();
        if (!string.Equals(accountNumber, confirmAccount, StringComparison.Ordinal))
            return ApiResult<VerificationStatusDto>.Fail("Confirm Account Number must match the Account Number.");

        var user = await FindUserAsync(email, ct);
        if (user == null)
            return ApiResult<VerificationStatusDto>.Fail("Unable to save verification: no account found for this email.");

        var existingBank = await _db.UserBankDetails.AsNoTracking()
            .FirstOrDefaultAsync(b => b.UserId == user.Id, ct);
        if (accountNumber.Contains('X'))
        {
            var storedAccount = existingBank?.AccountNumber?.Trim() ?? "";
            if (storedAccount.Length == 0 || !string.Equals(MaskAccount(storedAccount), accountNumber, StringComparison.Ordinal))
                return ApiResult<VerificationStatusDto>.Fail("Enter the account number again.");
            accountNumber = storedAccount;
        }
        else if (!accountNumber.All(char.IsDigit) || accountNumber.Length is < 9 or > 18)
        {
            return ApiResult<VerificationStatusDto>.Fail("Account number should be 9 to 18 digits.");
        }

        var hasUpload = !string.IsNullOrWhiteSpace(request.PanCardBase64)
            || !string.IsNullOrWhiteSpace(request.AadhaarFrontBase64)
            || !string.IsNullOrWhiteSpace(request.AadhaarBackBase64)
            || !string.IsNullOrWhiteSpace(request.GstCertificateBase64)
            || !string.IsNullOrWhiteSpace(request.AgreementBase64);
        if (hasUpload && !_storage.IsEnabled)
            return ApiResult<VerificationStatusDto>.Fail("Cloudflare storage is not configured.");

        VerificationSave? panFile = null, frontFile = null, backFile = null, gstFile = null, agreementFile = null;
        try
        {
            panFile = await SaveVerificationImageAsync(user.UserCode, request.PanCardBase64, "pan", UploadedFileDocument.Pan, ct);
            frontFile = await SaveVerificationImageAsync(user.UserCode, request.AadhaarFrontBase64, "aadhaar_front", UploadedFileDocument.AadhaarFront, ct);
            backFile = await SaveVerificationImageAsync(user.UserCode, request.AadhaarBackBase64, "aadhaar_back", UploadedFileDocument.AadhaarBack, ct);
            gstFile = hasGst
                ? await SaveVerificationImageAsync(user.UserCode, request.GstCertificateBase64, "gst", UploadedFileDocument.GstCertificate, ct)
                : null;
            agreementFile = await SaveVerificationImageAsync(user.UserCode, request.AgreementBase64, "agreement", UploadedFileDocument.Agreement, ct);
        }
        catch (Exception ex)
        {
            return ApiResult<VerificationStatusDto>.Fail(ex.Message);
        }

        var storedDocs = await LoadStoredVerificationDocsAsync(email, ct);
        var finalPan = panFile?.Stored ?? storedDocs.Pan ?? "";
        var finalFront = frontFile?.Stored ?? storedDocs.Front ?? "";
        var finalBack = backFile?.Stored ?? storedDocs.Back ?? "";
        var finalGstDoc = gstFile?.Stored ?? storedDocs.Gst ?? "";
        var finalAgreement = agreementFile?.Stored ?? storedDocs.Agreement ?? "";

        try
        {
            user.Address.AddressLine = request.AddressLine!.Trim();
            user.Address.Address2 = request.Area!.Trim();
            user.Address.District = request.District!.Trim();
            user.Address.City = request.City!.Trim();
            user.Address.State = request.State!.Trim();
            user.Address.Country = string.IsNullOrWhiteSpace(request.Country) ? "India" : request.Country.Trim();
            user.Address.Pincode = request.Pincode!.Trim();
            user.Address.Gst = gstNumber;
            user.UpdatedAt = AppClock.Now;
            await SaveVerificationBankAsync(user.Id, request, accountNumber, ct);

            var entity = await _db.FranchiseVerifications
                .FirstOrDefaultAsync(v => v.UserId == user.Id, ct);
            var now = AppClock.Now;
            var docPath = EncodeVerificationDocs(finalPan, finalFront, finalBack, finalGstDoc, finalAgreement, true);
            OnboardingAccess.MarkDocumentsSubmitted(user, now);
            foreach (var uploaded in new[] { panFile, frontFile, backFile, gstFile, agreementFile })
            {
                if (uploaded?.Tracked is { } tracked)
                    await _files.TrackAsync(user.Id, tracked, ct);
            }

            if (entity != null)
            {
                entity.DocumentPath = docPath;
                entity.Status = "submitted";
                entity.PanNumber = panNumber;
                entity.PanFullName = panName;
                entity.AgreementVersion = PartnerAgreementVersion;
                entity.AcceptedAt = now;
                entity.SubmittedAt = now;
                entity.UpdatedAt = now;
                entity.AdminRemarks = null;
                entity.ReviewedAt = null;
                entity.ReviewedBy = null;
            }
            else
            {
                entity = new Domain.Entities.FranchiseVerification
                {
                    UserId = user.Id,
                    DocumentPath = docPath,
                    Status = "submitted",
                    PanNumber = panNumber,
                    PanFullName = panName,
                    AgreementVersion = PartnerAgreementVersion,
                    AcceptedAt = now,
                    SubmittedAt = now,
                    CreatedAt = now,
                    UpdatedAt = now,
                };
                _db.FranchiseVerifications.Add(entity);
            }

            _db.VerificationReviewEvents.Add(new Domain.Entities.VerificationReviewEvent
            {
                UserId = user.Id,
                Kind = "submitted",
                ActorEmail = user.Email,
                ActorName = user.FullName,
                CreatedAt = now,
            });

            await _db.SaveChangesAsync(ct);
            await NotifyDocumentsReceivedAsync(user, entity, now, hasGst, ct);
        }
        catch (Exception)
        {
            return ApiResult<VerificationStatusDto>.Fail(
                "Something went wrong while submitting your verification details. Please check your information and try again.");
        }

        var refreshed = await GetVerificationAsync(email, ct);
        if (!refreshed.Success || refreshed.Data == null)
            return ApiResult<VerificationStatusDto>.Ok(
                current.Data with { Status = "submitted", Message = VerificationSubmittedMessage, CanSubmit = false, IsLocked = true },
                VerificationSubmittedMessage);

        return ApiResult<VerificationStatusDto>.Ok(refreshed.Data, VerificationSubmittedMessage);
    }

    private async Task<VerificationDocs> LoadStoredVerificationDocsAsync(string email, CancellationToken ct)
    {
        var user = await FindUserAsync(email, ct);
        if (user == null) return new(null, null, null, null, null, false);
        var row = await _db.FranchiseVerifications.AsNoTracking()
            .Where(v => v.UserId == user.Id)
            .OrderByDescending(v => v.Id)
            .FirstOrDefaultAsync(ct);
        return ParseVerificationDocs(row?.DocumentPath);
    }

    private string? ToVerificationPublicUrl(string? filename)
    {
        if (string.IsNullOrWhiteSpace(filename)) return null;
        var stored = filename.Trim().Replace('\\', '/');
        if (stored.StartsWith("http://", StringComparison.OrdinalIgnoreCase)
            || stored.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
            return stored;
        if (_storage.IsEnabled && _storage.IsUnder(stored, _storage.VerificationPrefix))
            return _storage.PublicUrl(stored) ?? _storage.VerificationReadUrl(stored);

        var name = Path.GetFileName(stored);
        if (string.IsNullOrWhiteSpace(name)) return null;
        var prefix = string.IsNullOrWhiteSpace(_app.VerificationUploadsRelativePath)
            ? "assets/upload/verification"
            : _app.VerificationUploadsRelativePath.Trim().Trim('/').Replace('\\', '/');
        var baseUrl = (_app.SiteBaseUrl ?? "").TrimEnd('/');
        if (string.IsNullOrWhiteSpace(baseUrl)) return "/" + prefix + "/" + name;
        return baseUrl + "/" + prefix + "/" + name;
    }

    public async Task<ApiResult<VerificationStatusDto>> UploadVerificationDocumentAsync(
        string email,
        string kind,
        Stream file,
        string fileName,
        string contentType,
        long length,
        CancellationToken ct = default)
    {
        email = (email ?? "").Trim();
        if (string.IsNullOrWhiteSpace(email))
            return ApiResult<VerificationStatusDto>.Fail("Email is required.");
        if (!_storage.IsEnabled)
            return ApiResult<VerificationStatusDto>.Fail("Cloudflare storage is not configured.");
        if (file == null || length <= 0)
            return ApiResult<VerificationStatusDto>.Fail("No document selected.");
        if (length > 2_500_000)
            return ApiResult<VerificationStatusDto>.Fail("Image is too large (max ~2.5MB).");

        var slot = (kind ?? "").Trim().ToLowerInvariant();
        var storedKind = slot switch
        {
            "pan" => "pan",
            "front" => "aadhaar_front",
            "back" => "aadhaar_back",
            "gst" => "gst",
            "agreement" => "agreement",
            _ => "",
        };
        var document = slot switch
        {
            "pan" => UploadedFileDocument.Pan,
            "front" => UploadedFileDocument.AadhaarFront,
            "back" => UploadedFileDocument.AadhaarBack,
            "gst" => UploadedFileDocument.GstCertificate,
            "agreement" => UploadedFileDocument.Agreement,
            _ => "",
        };
        if (storedKind.Length == 0)
            return ApiResult<VerificationStatusDto>.Fail("Unknown document.");

        var type = (contentType ?? "").Split(';')[0].Trim().ToLowerInvariant();
        var ext = Path.GetExtension(fileName ?? "").ToLowerInvariant();
        if (type is not ("image/jpeg" or "image/jpg" or "image/png" or "image/gif" or "image/webp")
            && ext is not (".jpg" or ".jpeg" or ".png" or ".gif" or ".webp"))
            return ApiResult<VerificationStatusDto>.Fail("Please choose an image file (JPG, PNG, GIF, or WebP).");
        if (ext is not (".jpg" or ".jpeg" or ".png" or ".gif" or ".webp"))
        {
            ext = type switch
            {
                "image/png" => ".png",
                "image/gif" => ".gif",
                "image/webp" => ".webp",
                _ => ".jpg",
            };
        }
        if (!type.StartsWith("image/", StringComparison.Ordinal))
        {
            type = ext switch
            {
                ".png" => "image/png",
                ".gif" => "image/gif",
                ".webp" => "image/webp",
                _ => "image/jpeg",
            };
        }

        var user = await FindUserAsync(email, ct);
        if (user == null)
            return ApiResult<VerificationStatusDto>.Fail("User not found.");
        if (!PortalMenu.Allows(user, PortalMenu.Verification))
            return ApiResult<VerificationStatusDto>.Fail("You do not have access to this page.");

        var current = await GetVerificationAsync(email, ct);
        if (!current.Success || current.Data == null)
            return ApiResult<VerificationStatusDto>.Fail(current.Message ?? "Unable to load verification.");
        if (current.Data.IsLocked)
            return ApiResult<VerificationStatusDto>.Fail("Documents are approved and cannot be changed.");

        using var buffer = new MemoryStream();
        await file.CopyToAsync(buffer, ct);
        var bytes = buffer.ToArray();
        if (bytes.Length == 0 || bytes.Length > 2_500_000)
            return ApiResult<VerificationStatusDto>.Fail("Image is too large (max ~2.5MB).");

        var stamp = AppClock.Now.ToString("yyMMddHHmmss", CultureInfo.InvariantCulture);
        var storedName = $"{stamp}_{storedKind}{ext}";
        var key = _storage.BuildUserKey(user.UserCode, _storage.VerificationPrefix, storedName);
        try
        {
            await _storage.UploadAsync(key, bytes, type, ct);
        }
        catch (Exception ex)
        {
            return ApiResult<VerificationStatusDto>.Fail("Unable to upload document: " + ex.Message);
        }

        var docs = await LoadStoredVerificationDocsAsync(email, ct);
        var docPath = EncodeVerificationDocs(
            slot == "pan" ? key : docs.Pan ?? "",
            slot == "front" ? key : docs.Front ?? "",
            slot == "back" ? key : docs.Back ?? "",
            slot == "gst" ? key : docs.Gst ?? "",
            slot == "agreement" ? key : docs.Agreement ?? "",
            docs.Accepted);

        var now = AppClock.Now;
        var entity = await _db.FranchiseVerifications.FirstOrDefaultAsync(v => v.UserId == user.Id, ct);
        if (entity == null)
        {
            entity = new Domain.Entities.FranchiseVerification
            {
                UserId = user.Id,
                Status = "pending",
                CreatedAt = now,
            };
            _db.FranchiseVerifications.Add(entity);
        }
        entity.DocumentPath = docPath;
        entity.UpdatedAt = now;

        var original = Path.GetFileName(fileName ?? "");
        await _files.TrackAsync(user.Id, new NewUploadedFile(
            UploadedFileFolder.Verification,
            document,
            string.IsNullOrWhiteSpace(original) ? storedName : original,
            storedName,
            key,
            type,
            bytes.LongLength), ct);

        try
        {
            await _db.SaveChangesAsync(ct);
        }
        catch (Exception ex)
        {
            try { await _storage.DeleteAsync(key, ct); } catch { /* the database row was not saved */ }
            return ApiResult<VerificationStatusDto>.Fail("Unable to save document: " + ex.Message);
        }

        return await GetVerificationAsync(email, ct);
    }

    public async Task<ApiResult<VerificationStatusDto>> DeleteVerificationDocumentAsync(
        string email, string kind, CancellationToken ct = default)
    {
        email = (email ?? "").Trim();
        if (string.IsNullOrWhiteSpace(email))
            return ApiResult<VerificationStatusDto>.Fail("Email is required.");

        var slot = (kind ?? "").Trim().ToLowerInvariant();
        var document = slot switch
        {
            "pan" => UploadedFileDocument.Pan,
            "front" => UploadedFileDocument.AadhaarFront,
            "back" => UploadedFileDocument.AadhaarBack,
            "gst" => UploadedFileDocument.GstCertificate,
            "agreement" => UploadedFileDocument.Agreement,
            _ => "",
        };
        if (document.Length == 0)
            return ApiResult<VerificationStatusDto>.Fail("Unknown document.");

        var user = await FindUserAsync(email, ct);
        if (user == null)
            return ApiResult<VerificationStatusDto>.Fail("User not found.");
        if (!PortalMenu.Allows(user, PortalMenu.Verification))
            return ApiResult<VerificationStatusDto>.Fail("You do not have access to this page.");

        var current = await GetVerificationAsync(email, ct);
        if (!current.Success || current.Data == null)
            return ApiResult<VerificationStatusDto>.Fail(current.Message ?? "Unable to load verification.");
        if (current.Data.IsLocked)
            return ApiResult<VerificationStatusDto>.Fail("Documents are approved and cannot be changed.");

        var docs = await LoadStoredVerificationDocsAsync(email, ct);
        var key = slot switch
        {
            "pan" => docs.Pan,
            "front" => docs.Front,
            "back" => docs.Back,
            "gst" => docs.Gst,
            "agreement" => docs.Agreement,
            _ => null,
        };

        var entity = await _db.FranchiseVerifications.FirstOrDefaultAsync(v => v.UserId == user.Id, ct);
        if (entity != null)
        {
            entity.DocumentPath = EncodeVerificationDocs(
                slot == "pan" ? "" : docs.Pan ?? "",
                slot == "front" ? "" : docs.Front ?? "",
                slot == "back" ? "" : docs.Back ?? "",
                slot == "gst" ? "" : docs.Gst ?? "",
                slot == "agreement" ? "" : docs.Agreement ?? "",
                docs.Accepted);
            entity.UpdatedAt = AppClock.Now;
        }

        if (!string.IsNullOrWhiteSpace(key))
        {
            var tracked = await _db.UploadedFiles
                .Where(f => f.UserId == user.Id && f.ObjectKey == key)
                .ToListAsync(ct);
            _db.UploadedFiles.RemoveRange(tracked);
        }

        await _db.SaveChangesAsync(ct);

        if (!string.IsNullOrWhiteSpace(key) && _storage.IsEnabled && _storage.IsUnder(key, _storage.VerificationPrefix))
        {
            try { await _storage.DeleteAsync(key, ct); } catch { /* the form no longer points at this file */ }
        }

        return await GetVerificationAsync(email, ct);
    }

    private readonly record struct VerificationSave(string Stored, NewUploadedFile? Tracked);

    private async Task<VerificationSave?> SaveVerificationImageAsync(
        string userCode, string? base64OrDataUrl, string kind, string document, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(base64OrDataUrl)) return null;
        var raw = base64OrDataUrl.Trim();
        var comma = raw.IndexOf(',');
        if (raw.StartsWith("data:", StringComparison.OrdinalIgnoreCase) && comma > 0)
            raw = raw[(comma + 1)..];

        byte[] bytes;
        try
        {
            bytes = Convert.FromBase64String(raw);
        }
        catch
        {
            throw new InvalidOperationException($"Invalid image data for {kind}.");
        }

        if (bytes.Length == 0) return null;
        if (bytes.Length > 2_500_000)
            throw new InvalidOperationException($"{kind} image is too large (max ~2.5MB).");

        var stamp = AppClock.Now.ToString("yyMMddHHmmss", CultureInfo.InvariantCulture);
        var fileName = $"{stamp}_{kind}.jpg";
        var key = _storage.BuildUserKey(userCode, _storage.VerificationPrefix, fileName);
        await _storage.UploadAsync(key, bytes, "image/jpeg", ct);
        return new VerificationSave(key, new NewUploadedFile(
            UploadedFileFolder.Verification,
            document,
            fileName,
            fileName,
            key,
            "image/jpeg",
            bytes.LongLength));
    }

    public async Task<ApiResult<IdCardProfileDto>> GetIdCardAsync(string email, CancellationToken ct = default)
    {
        var user = await FindUserAsync(email, ct);
        if (user == null) return ApiResult<IdCardProfileDto>.Fail("User not found.");
        if (!PortalMenu.Allows(user, PortalMenu.IdCard))
            return ApiResult<IdCardProfileDto>.Fail("You do not have access to this page.");

        var isFranchisee = user.LoginRole == UserRole.Franchisee;
        var employeeId = isFranchisee
            ? user.Id.ToString("D3", CultureInfo.InvariantCulture)
            : user.Id.ToString("D6", CultureInfo.InvariantCulture);
        var idPrefix = isFranchisee ? "FR ID: " : "ID: ";
        var designation = isFranchisee ? "Franchise Partner" : "Sales Executive";

        // PHP idcard: if phone empty, fall back to any user_details row with same email
        var phone = user.Phone?.Trim() ?? "";
        if (string.IsNullOrEmpty(phone) && !string.IsNullOrWhiteSpace(user.Email))
        {
            var phoneRow = await _db.Users.AsNoTracking()
                .Where(u => u.Email == user.Email && u.Phone != null && u.Phone != "")
                .OrderByDescending(u => u.Id)
                .Select(u => u.Phone)
                .FirstOrDefaultAsync(ct);
            if (!string.IsNullOrWhiteSpace(phoneRow))
                phone = phoneRow.Trim();
        }

        return ApiResult<IdCardProfileDto>.Ok(new IdCardProfileDto(
            user.FullName,
            user.Email,
            string.IsNullOrEmpty(phone) ? null : phone,
            user.Department,
            ToPublicIdCardImageUrl(user.ProfileImage),
            RoleApi(user.LoginRole),
            employeeId,
            idPrefix,
            designation));
    }

    public async Task<ApiResult<ProfileImageUploadDto>> UploadProfileImageAsync(
        string email,
        Stream fileStream,
        string originalFileName,
        string contentType,
        long contentLength,
        CancellationToken ct = default)
    {
        var user = await FindUserAsync(email, ct);
        if (user == null) return ApiResult<ProfileImageUploadDto>.Fail("User not found.");

        if (fileStream == null || contentLength <= 0)
            return ApiResult<ProfileImageUploadDto>.Fail("No image file selected. Please choose an image to upload.");

        // Allow up to ~2MB raw; PHP compresses to ~250KB — we accept a bit more for uncropped photos
        const long maxBytes = 2_000_000;
        if (contentLength > maxBytes)
            return ApiResult<ProfileImageUploadDto>.Fail("Image is too large. Max size is 2MB.");

        var ctNorm = (contentType ?? "").Split(';')[0].Trim();
        if (string.IsNullOrWhiteSpace(ctNorm) || !AllowedProfileContentTypes.Contains(ctNorm))
            return ApiResult<ProfileImageUploadDto>.Fail("Invalid image type. Use JPG, PNG, GIF, or WebP.");

        var fsDir = "";
        if (!_storage.IsEnabled)
        {
            fsDir = ResolveProfileFsDir();
            if (string.IsNullOrWhiteSpace(fsDir))
                return ApiResult<ProfileImageUploadDto>.Fail("Profile upload path is not configured (App:ProfileUploadsFsPath).");

            try
            {
                Directory.CreateDirectory(fsDir);
            }
            catch (Exception ex)
            {
                return ApiResult<ProfileImageUploadDto>.Fail("Cannot create upload folder: " + ex.Message);
            }
        }

        var ext = Path.GetExtension(originalFileName ?? "").ToLowerInvariant();
        if (ext is not (".jpg" or ".jpeg" or ".png" or ".gif" or ".webp"))
        {
            ext = ctNorm switch
            {
                "image/png" => ".png",
                "image/gif" => ".gif",
                "image/webp" => ".webp",
                _ => ".jpg",
            };
        }

        var uniqueName = $"{Guid.NewGuid():N}_{DateTimeOffset.UtcNow.ToUnixTimeSeconds()}{ext}";
        var relativePrefix = string.IsNullOrWhiteSpace(_app.ProfileUploadsRelativePath)
            ? "assets/upload/profile_image"
            : _app.ProfileUploadsRelativePath.Trim().Trim('/').Replace('\\', '/');
        var useR2 = _storage.IsEnabled;
        var dbPath = useR2
            ? _storage.BuildUserKey(user.UserCode, _storage.ProfilePrefix, uniqueName)
            : $"{relativePrefix}/{uniqueName}";
        var fullPath = useR2 ? "" : Path.Combine(fsDir, uniqueName);

        try
        {
            byte[]? uploadedBytes = null;
            if (useR2)
            {
                using var buffer = new MemoryStream();
                await fileStream.CopyToAsync(buffer, ct);
                uploadedBytes = buffer.ToArray();
                await _storage.UploadAsync(dbPath, uploadedBytes, ctNorm, ct);
            }
            else
            {
                await using var fs = new FileStream(fullPath, FileMode.CreateNew, FileAccess.Write, FileShare.None);
                await fileStream.CopyToAsync(fs, ct);
            }

            var oldRel = user.ProfileImage?.Trim().Replace('\\', '/');
            if (useR2 && _storage.IsUnder(oldRel, _storage.ProfilePrefix))
            {
                try { await _storage.DeleteAsync(oldRel!, ct); } catch { /* ignore */ }
            }
            else if (!string.IsNullOrWhiteSpace(oldRel)
                && oldRel.StartsWith(relativePrefix + "/", StringComparison.OrdinalIgnoreCase))
            {
                var oldName = Path.GetFileName(oldRel);
                if (!string.IsNullOrWhiteSpace(oldName) && !string.IsNullOrWhiteSpace(fsDir))
                {
                    var oldFull = Path.Combine(fsDir, oldName);
                    if (File.Exists(oldFull))
                    {
                        try { File.Delete(oldFull); } catch { /* ignore */ }
                    }
                }
            }

            user.ProfileImage = dbPath;
            user.UpdatedAt = AppClock.Now;
            if (useR2 && uploadedBytes != null)
            {
                var originalName = Path.GetFileName(originalFileName ?? "");
                await _files.TrackAsync(user.Id, new NewUploadedFile(
                    UploadedFileFolder.Profile,
                    UploadedFileDocument.ProfilePhoto,
                    string.IsNullOrWhiteSpace(originalName) ? uniqueName : originalName,
                    uniqueName,
                    dbPath,
                    ctNorm,
                    uploadedBytes.LongLength), ct);
            }
            await _db.SaveChangesAsync(ct);

            var publicUrl = ToPublicProfileUrl(dbPath) ?? "";
            return ApiResult<ProfileImageUploadDto>.Ok(
                new ProfileImageUploadDto(dbPath, publicUrl),
                "Profile image updated successfully! Your new image will be visible immediately.");
        }
        catch (Exception ex)
        {
            if (useR2)
            {
                try { await _storage.DeleteAsync(dbPath, ct); } catch { /* ignore */ }
            }
            else if (!string.IsNullOrWhiteSpace(fullPath) && File.Exists(fullPath))
            {
                try { File.Delete(fullPath); } catch { /* ignore */ }
            }
            return ApiResult<ProfileImageUploadDto>.Fail("Failed to save profile image: " + ex.Message);
        }
    }

    public async Task<ProfileImageContent?> OpenProfileImageAsync(string email, CancellationToken ct = default)
    {
        var user = await FindUserAsync(email, ct);
        if (user == null) return null;
        var stored = user.ProfileImage?.Trim().Replace('\\', '/');
        if (string.IsNullOrWhiteSpace(stored)
            || stored.StartsWith("http://", StringComparison.OrdinalIgnoreCase)
            || stored.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
            return null;

        if (_storage.IsEnabled && _storage.IsUnder(stored, _storage.ProfilePrefix))
        {
            var downloaded = await _storage.DownloadAsync(stored, ct);
            if (downloaded == null || downloaded.Content.Length == 0) return null;
            return new ProfileImageContent(downloaded.Content, ImageContentType(stored, downloaded.ContentType));
        }

        var fullPath = TryResolveProfileFile(stored);
        if (fullPath == null) return null;
        var bytes = await File.ReadAllBytesAsync(fullPath, ct);
        if (bytes.Length == 0) return null;
        return new ProfileImageContent(bytes, ImageContentType(fullPath, null));
    }

    public async Task<ApiResult<CustomerTrackerPageDto>> ListCustomersAsync(
        string ownerEmail, string? search = null, CancellationToken ct = default)
    {
        var user = await FindUserAsync(ownerEmail, ct);
        if (user == null) return ApiResult<CustomerTrackerPageDto>.Fail("User not found.");
        if (!PortalMenu.Allows(user, PortalMenu.Customers))
            return ApiResult<CustomerTrackerPageDto>.Fail("You do not have access to this page.");

        var role = RoleApi(user.LoginRole);
        var collaboration = user.Referral.CollaborationEnabled;
        var canTeam = user.LoginRole is UserRole.Team or UserRole.Franchisee
            || (user.LoginRole == UserRole.Customer && collaboration);
        var variant = canTeam ? "team" : "customer";
        var showApproachedFor = variant == "team" && user.LoginRole != UserRole.Franchisee;

        try
        {
            var q = search?.Trim() ?? "";
            var customersQuery = _db.Customers.AsNoTracking()
                .Where(c => c.OwnerUserId == user.Id && c.OwnerRole == role);

            if (!string.IsNullOrEmpty(q))
            {
                var like = q.ToLowerInvariant();
                customersQuery = customersQuery.Where(c =>
                    c.CustomerName.ToLower().Contains(like)
                    || c.PhoneNumber.ToLower().Contains(like)
                    || (c.EmailId != null && c.EmailId.ToLower().Contains(like))
                    || (c.CompanyName != null && c.CompanyName.ToLower().Contains(like))
                    || c.Source.ToLower().Contains(like)
                    || (c.Website != null && c.Website.ToLower().Contains(like))
                    || (c.AddressLine1 != null && c.AddressLine1.ToLower().Contains(like))
                    || (c.AreaCity != null && c.AreaCity.ToLower().Contains(like))
                    || (c.Comments != null && c.Comments.ToLower().Contains(like))
                    || (c.LabelTag != null && c.LabelTag.ToLower().Contains(like))
                    || c.Status.ToLower().Contains(like)
                    || (c.BusinessType != null && c.BusinessType.ToLower().Contains(like))
                    || (c.ApproachedFor != null && c.ApproachedFor.ToLower().Contains(like))
                    || (c.FollowupMethod != null && c.FollowupMethod.ToLower().Contains(like)));
            }

            var rows = await customersQuery
                .OrderByDescending(c => c.Id)
                .Take(500)
                .Select(c => new
                {
                    c.Id,
                    c.CustomerName,
                    c.PhoneNumber,
                    c.EmailId,
                    c.CompanyName,
                    c.Website,
                    c.AddressLine1,
                    c.AreaCity,
                    c.Comments,
                    c.LabelTag,
                    c.Source,
                    c.Status,
                    c.BusinessType,
                    c.ApproachedFor,
                    c.FollowupMethod,
                    c.CreatedAt,
                    c.UpdatedAt,
                    c.LastSharedAt,
                    LastFollowupAt = c.Followups
                        .Where(f => f.OwnerUserId == c.OwnerUserId && f.OwnerRole == c.OwnerRole)
                        .Select(f => (DateTime?)f.FollowupDatetime)
                        .Max(),
                })
                .ToListAsync(ct);

            var businessTypes = await LoadBusinessTypeOptionsAsync(ct);

            return ApiResult<CustomerTrackerPageDto>.Ok(new CustomerTrackerPageDto(
                variant,
                showApproachedFor,
                role,
                user.Id,
                businessTypes,
                rows.Select(r => MapCustomerRow(
                    r.Id, r.CustomerName, r.PhoneNumber, r.EmailId, r.CompanyName, r.Website,
                    r.AddressLine1, r.AreaCity, r.Comments, r.LabelTag, r.Source, r.Status,
                    r.BusinessType, r.ApproachedFor, r.FollowupMethod,
                    r.CreatedAt, r.UpdatedAt, r.LastSharedAt, r.LastFollowupAt)).ToList()));
        }
        catch (Exception ex)
        {
            return ApiResult<CustomerTrackerPageDto>.Fail("Unable to load customers: " + ex.Message);
        }
    }

    public async Task<ApiResult<CustomerManagerRowDto>> SaveCustomerAsync(SaveCustomerRequest request, CancellationToken ct = default)
    {
        var user = await FindUserAsync(request.OwnerEmail, ct);
        if (user == null) return ApiResult<CustomerManagerRowDto>.Fail("User not found.");
        if (!PortalMenu.Allows(user, PortalMenu.Customers))
            return ApiResult<CustomerManagerRowDto>.Fail("You do not have access to this page.");

        var name = (request.CustomerName ?? "").Trim();
        var phone = PhoneDigits(request.PhoneNumber ?? "");
        if (string.IsNullOrWhiteSpace(name))
            return ApiResult<CustomerManagerRowDto>.Fail("Customer name is required.");
        if (string.IsNullOrWhiteSpace(phone) || phone.Length > 12)
            return ApiResult<CustomerManagerRowDto>.Fail("Valid phone number is required (max 12 digits).");

        var role = RoleApi(user.LoginRole);
        var collaboration = user.Referral.CollaborationEnabled;
        var isTeam = user.LoginRole is UserRole.Team or UserRole.Franchisee
            || (user.LoginRole == UserRole.Customer && collaboration);
        var showApproachedFor = isTeam && user.LoginRole != UserRole.Franchisee;

        var label = Limit((request.LabelTag ?? "").Trim(), 18);
        var source = Limit(string.IsNullOrWhiteSpace(request.Source) ? "Direct" : request.Source.Trim(), 18);
        var status = Limit(string.IsNullOrWhiteSpace(request.Status) ? "Followup required" : request.Status.Trim(), 40);
        var businessType = isTeam ? Limit((request.BusinessType ?? "").Trim(), 150) : "";
        var approachedFor = showApproachedFor ? Limit((request.ApproachedFor ?? "").Trim(), 150) : "";
        var followupMethod = isTeam ? Limit((request.FollowupMethod ?? "").Trim(), 150) : "";
        var emailId = (request.EmailId ?? "").Trim();
        var company = (request.CompanyName ?? "").Trim();
        var website = (request.Website ?? "").Trim();
        var line1 = (request.AddressLine1 ?? "").Trim();
        var areaCity = (request.AreaCity ?? "").Trim();
        var comments = (request.Comments ?? "").Trim();

        try
        {
            if (request.Id is > 0)
            {
                var entity = await _db.Customers.FirstOrDefaultAsync(
                    c => c.Id == request.Id.Value && c.OwnerUserId == user.Id && c.OwnerRole == role, ct);
                if (entity == null)
                    return ApiResult<CustomerManagerRowDto>.Fail("Customer not found.");

                if (!isTeam)
                {
                    entity.CustomerName = name;
                    entity.PhoneNumber = phone;
                }

                entity.LabelTag = label;
                entity.EmailId = emailId;
                entity.CompanyName = company;
                entity.Website = website;
                entity.Source = source;
                entity.Status = status;
                entity.AddressLine1 = line1;
                entity.AreaCity = areaCity;
                entity.Comments = comments;
                entity.BusinessType = businessType;
                entity.ApproachedFor = approachedFor;
                entity.FollowupMethod = followupMethod;
                entity.UpdatedAt = AppClock.Now;
            }
            else
            {
                _db.Customers.Add(new Domain.Entities.Customer
                {
                    OwnerUserId = user.Id,
                    OwnerRole = role,
                    CustomerName = name,
                    LabelTag = label,
                    PhoneNumber = phone,
                    EmailId = emailId,
                    CompanyName = company,
                    Website = website,
                    AddressLine1 = line1,
                    AreaCity = areaCity,
                    Comments = comments,
                    Source = source,
                    Status = status,
                    BusinessType = businessType,
                    ApproachedFor = approachedFor,
                    FollowupMethod = followupMethod,
                    CreatedAt = AppClock.Now,
                    UpdatedAt = AppClock.Now,
                });
            }

            await _db.SaveChangesAsync(ct);

            var page = await ListCustomersAsync(request.OwnerEmail, null, ct);
            var row = page.Data?.Customers.FirstOrDefault(c =>
                request.Id is > 0 ? c.Id == request.Id.Value : c.CustomerName == name && c.PhoneNumber == phone);
            return ApiResult<CustomerManagerRowDto>.Ok(
                row ?? new CustomerManagerRowDto(
                    request.Id ?? 0, name, phone, emailId, company, website, line1, areaCity,
                    MergeAddress(line1, areaCity), comments, label is { Length: > 0 } ? label : "Regular",
                    source, status, businessType, approachedFor, followupMethod, null, null, null),
                request.Id is > 0 ? "Customer updated." : "Customer saved.");
        }
        catch (Exception ex)
        {
            return ApiResult<CustomerManagerRowDto>.Fail("Unable to save customer: " + ex.Message);
        }
    }

    public async Task<ApiResult> DeleteCustomerAsync(string ownerEmail, int id, CancellationToken ct = default)
    {
        var user = await FindUserAsync(ownerEmail, ct);
        if (user == null) return ApiResult.Fail("User not found.");
        if (!PortalMenu.Allows(user, PortalMenu.Customers))
            return ApiResult.Fail("You do not have access to this page.");
        var role = RoleApi(user.LoginRole);
        try
        {
            var entity = await _db.Customers.FirstOrDefaultAsync(
                c => c.Id == id && c.OwnerUserId == user.Id && c.OwnerRole == role, ct);
            if (entity == null) return ApiResult.Fail("Customer not found.");

            var followups = await _db.CustomerFollowups
                .Where(f => f.CustomerId == id && f.OwnerUserId == user.Id && f.OwnerRole == role)
                .ToListAsync(ct);
            _db.CustomerFollowups.RemoveRange(followups);
            _db.Customers.Remove(entity);
            await _db.SaveChangesAsync(ct);
            return ApiResult.Ok("Customer deleted.");
        }
        catch (Exception ex)
        {
            return ApiResult.Fail("Unable to delete: " + ex.Message);
        }
    }

    public async Task<ApiResult<IReadOnlyList<CustomerFollowupRowDto>>> ListFollowupsAsync(
        string ownerEmail, int customerId, CancellationToken ct = default)
    {
        var user = await FindUserAsync(ownerEmail, ct);
        if (user == null) return ApiResult<IReadOnlyList<CustomerFollowupRowDto>>.Fail("User not found.");
        if (!PortalMenu.Allows(user, PortalMenu.Customers))
            return ApiResult<IReadOnlyList<CustomerFollowupRowDto>>.Fail("You do not have access to this page.");
        var role = RoleApi(user.LoginRole);
        try
        {
            var rows = await _db.CustomerFollowups.AsNoTracking()
                .Where(f => f.CustomerId == customerId && f.OwnerUserId == user.Id && f.OwnerRole == role)
                .OrderByDescending(f => f.FollowupDatetime)
                .ThenByDescending(f => f.Id)
                .Select(f => new
                {
                    f.Id,
                    f.FollowupDatetime,
                    f.FollowupMethod,
                    f.FollowupStatus,
                    f.Comments,
                })
                .ToListAsync(ct);

            IReadOnlyList<CustomerFollowupRowDto> list = rows.Select(r => new CustomerFollowupRowDto(
                r.Id,
                FormatDateTime(r.FollowupDatetime),
                r.FollowupMethod ?? "",
                r.FollowupStatus ?? "",
                r.Comments)).ToList();
            return ApiResult<IReadOnlyList<CustomerFollowupRowDto>>.Ok(list);
        }
        catch (Exception ex)
        {
            return ApiResult<IReadOnlyList<CustomerFollowupRowDto>>.Fail("Unable to load followups: " + ex.Message);
        }
    }

    public async Task<ApiResult> AddFollowupAsync(AddFollowupRequest request, CancellationToken ct = default)
    {
        var user = await FindUserAsync(request.OwnerEmail, ct);
        if (user == null) return ApiResult.Fail("User not found.");
        if (!PortalMenu.Allows(user, PortalMenu.Customers))
            return ApiResult.Fail("You do not have access to this page.");

        var methods = new[] { "Call", "Visited", "WhatsApp", "Email" };
        var statuses = new[] { "Followup required", "Phone Busy/Not Picked", "Important", "Joined", "Interested", "Not Interested" };
        var method = (request.FollowupMethod ?? "").Trim();
        var status = (request.FollowupStatus ?? "").Trim();
        if (string.IsNullOrWhiteSpace(request.FollowupDatetime) || !methods.Contains(method) || !statuses.Contains(status))
            return ApiResult.Fail("Please fill Date & Time, Followup Method, and Status.");

        if (!DateTime.TryParse(request.FollowupDatetime, CultureInfo.InvariantCulture, DateTimeStyles.AssumeLocal, out var dt)
            && !DateTime.TryParse(request.FollowupDatetime, out dt))
            return ApiResult.Fail("Invalid follow-up date/time.");

        var role = RoleApi(user.LoginRole);
        var comments = (request.FollowupComments ?? "").Trim();
        try
        {
            var customer = await _db.Customers.FirstOrDefaultAsync(
                c => c.Id == request.CustomerId && c.OwnerUserId == user.Id && c.OwnerRole == role, ct);
            if (customer == null) return ApiResult.Fail("Customer not found.");

            _db.CustomerFollowups.Add(new Domain.Entities.CustomerFollowup
            {
                CustomerId = request.CustomerId,
                OwnerUserId = user.Id,
                OwnerRole = role,
                FollowupDatetime = dt,
                FollowupMethod = method,
                FollowupStatus = status,
                Comments = comments,
                CreatedAt = AppClock.Now,
            });

            customer.Status = status;
            customer.FollowupMethod = method;
            customer.Comments = comments;
            customer.UpdatedAt = AppClock.Now;

            await _db.SaveChangesAsync(ct);
            return ApiResult.Ok("Followup added successfully.");
        }
        catch (Exception ex)
        {
            return ApiResult.Fail("Unable to add followup: " + ex.Message);
        }
    }

    public async Task<ApiResult> RecordLastSharedAsync(string ownerEmail, int customerId, CancellationToken ct = default)
    {
        var user = await FindUserAsync(ownerEmail, ct);
        if (user == null) return ApiResult.Fail("User not found.");
        if (!PortalMenu.Allows(user, PortalMenu.Customers))
            return ApiResult.Fail("You do not have access to this page.");
        var role = RoleApi(user.LoginRole);
        try
        {
            var customer = await _db.Customers.FirstOrDefaultAsync(
                c => c.Id == customerId && c.OwnerUserId == user.Id && c.OwnerRole == role, ct);
            if (customer == null) return ApiResult.Fail("Customer not found.");
            customer.LastSharedAt = AppClock.Now;
            await _db.SaveChangesAsync(ct);
            return ApiResult.Ok("ok");
        }
        catch (Exception ex)
        {
            return ApiResult.Fail(ex.Message);
        }
    }

    private async Task<IReadOnlyList<string>> LoadBusinessTypeOptionsAsync(CancellationToken ct)
    {
        var fallback = new List<string> { "Retail", "Wholesale", "Service", "Online", "Manufacturing", "Other" };
        try
        {
            var list = await _db.ProductCategories.AsNoTracking()
                .Where(c => c.IsActive && c.BusinessCategory != null && c.BusinessCategory != "")
                .Select(c => c.BusinessCategory!)
                .Distinct()
                .OrderBy(n => n)
                .Take(200)
                .ToListAsync(ct);
            return list.Count > 0 ? list : fallback;
        }
        catch
        {
            return fallback;
        }
    }

    private static CustomerManagerRowDto MapCustomerRow(
        int id,
        string? customerName,
        string? phoneNumber,
        string? emailId,
        string? companyName,
        string? website,
        string? addressLine1,
        string? areaCity,
        string? comments,
        string? labelTag,
        string? source,
        string? status,
        string? businessType,
        string? approachedFor,
        string? followupMethod,
        DateTime createdAt,
        DateTime? updatedAt,
        DateTime? lastSharedAt,
        DateTime? lastFollowupAt)
    {
        var a1 = (addressLine1 ?? "").Trim();
        var ac = (areaCity ?? "").Trim();
        var label = string.IsNullOrWhiteSpace(labelTag) ? "Regular" : labelTag.Trim();
        var lastUpdated = lastFollowupAt.HasValue
            ? FormatDateTime(lastFollowupAt)
            : FormatDateTime(updatedAt);
        return new CustomerManagerRowDto(
            id,
            customerName ?? "",
            phoneNumber ?? "",
            string.IsNullOrWhiteSpace(emailId) ? null : emailId,
            string.IsNullOrWhiteSpace(companyName) ? null : companyName,
            string.IsNullOrWhiteSpace(website) ? null : website,
            string.IsNullOrWhiteSpace(a1) ? null : a1,
            string.IsNullOrWhiteSpace(ac) ? null : ac,
            MergeAddress(a1, ac),
            comments,
            label,
            string.IsNullOrWhiteSpace(source) ? "Direct" : source!,
            string.IsNullOrWhiteSpace(status) ? "Followup required" : status!,
            string.IsNullOrWhiteSpace(businessType) ? null : businessType,
            string.IsNullOrWhiteSpace(approachedFor) ? null : approachedFor,
            string.IsNullOrWhiteSpace(followupMethod) ? null : followupMethod,
            FormatDate(createdAt),
            FormatDateTime(lastSharedAt) ?? "-",
            lastUpdated ?? "-");
    }

    private static string? MergeAddress(string? a1, string? ac)
    {
        a1 = (a1 ?? "").Trim();
        ac = (ac ?? "").Trim();
        var merged = (a1 + ((a1 != "" && ac != "") ? ", " : "") + ac).Trim();
        return string.IsNullOrEmpty(merged) ? null : merged;
    }

    private static string PhoneDigits(string v) =>
        new string(v.Where(char.IsDigit).ToArray());

    private static string Limit(string v, int max) =>
        v.Length <= max ? v : v[..max];

    private static string? FormatDateTime(DateTime? value)
    {
        if (value is not { } d || d.Year < 2) return null;
        return d.ToString("dd-MM-yyyy HH:mm", CultureInfo.InvariantCulture);
    }

    private static string? FormatDateTime(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw) || raw.StartsWith("0000", StringComparison.Ordinal)) return null;
        return DateTime.TryParse(raw, CultureInfo.InvariantCulture, DateTimeStyles.AssumeLocal, out var dt)
            ? dt.ToString("dd-MM-yyyy HH:mm", CultureInfo.InvariantCulture)
            : raw;
    }

    /// <summary>Matches PHP isFranchiseeRegistrationAgreementPaid().</summary>
    private async Task<bool> IsFranchiseAgreementPaidAsync(int userId, string email, CancellationToken ct)
    {
        var emailKey = email.Trim().ToLowerInvariant();

        try
        {
            return await _db.Invoices.AsNoTracking()
                .AnyAsync(i =>
                    (i.UserId == userId || i.BillingEmail.ToLower() == emailKey)
                    && (i.PaymentStatus.ToLower() == "success" || i.PaymentStatus.ToLower() == "paid")
                    && (i.ServiceName == "Franchisee Registration Fees"
                        || i.ServiceName == "Franchisee Registration"
                        || i.ServiceName == "DM Membership fees"
                        || i.ServiceName == "Franchisee Partner Plan Fees"
                        || i.ServiceName == "Membership fees"
                        || i.PaymentType.ToLower() == "franchisee"
                        || i.PaymentType == PlanCommissionValues.CategoryMembership
                        || i.ReferenceNumber.StartsWith("FRAN")), ct);
        }
        catch
        {
            return false;
        }
    }

    /// <summary>Matches PHP sidebar download_invoice availability check (invoice row exists).</summary>
    private async Task<int?> FindFranchiseInvoiceIdAsync(int userId, string email, CancellationToken ct)
    {
        var emailKey = email.Trim().ToLowerInvariant();
        try
        {
            return await _db.Invoices.AsNoTracking()
                .Where(i =>
                    (i.UserId == userId || i.BillingEmail.ToLower() == emailKey)
                    && (i.ServiceName == "Franchisee Registration Fees"
                        || i.ServiceName == "DM Membership fees"
                        || i.ServiceName == "Franchisee Partner Plan Fees"
                        || i.ServiceName == "Membership fees"
                        || i.PaymentType.ToLower() == "franchisee"
                        || i.PaymentType == PlanCommissionValues.CategoryMembership
                        || i.ReferenceNumber.StartsWith("FRAN")))
                .OrderByDescending(i => i.Id)
                .Select(i => (int?)i.Id)
                .FirstOrDefaultAsync(ct);
        }
        catch
        {
            return null;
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

    private static (string Text, string Class) ResolveDbProfileStatus(int? cardId, string? cardStatus, DateTime? expiry)
    {
        if (cardId is not > 0) return ("-", "");

        var raw = (cardStatus ?? "").Trim();
        if (raw.Equals("Suspended", StringComparison.OrdinalIgnoreCase)
            || raw.Equals("Inactive", StringComparison.OrdinalIgnoreCase)
            || raw.Equals("InActive", StringComparison.OrdinalIgnoreCase))
            return ("Suspended", "bg-unpaid");

        if (expiry.HasValue && expiry.Value.Date < AppClock.Now.Date)
            return ("Expired on " + expiry.Value.ToString("dd-MM-yyyy", CultureInfo.InvariantCulture), "bg-secondary");

        return ("Active", "bg-success");
    }

    private static string StatusClass(string label)
    {
        if (label.StartsWith("Paid on ", StringComparison.OrdinalIgnoreCase)
            || label is "Active" or "Eligible" or "Approved")
            return "bg-success";
        if (label is "Pending") return "bg-pending";
        if (label is "Not Eligible") return "not-eligible";
        if (label is "Rejected" or "Suspended") return "bg-unpaid";
        if (label.StartsWith("Expired on ", StringComparison.OrdinalIgnoreCase)) return "bg-secondary";
        return "";
    }

    private static string DescribeOrder(string? serviceName, string? planName)
    {
        var name = (serviceName ?? "").Trim();
        var plan = (planName ?? "").Trim();
        if (plan.Length == 0 || name.Contains(plan, StringComparison.OrdinalIgnoreCase))
            return name;
        return name.Length == 0 ? plan : $"{name} ({plan})";
    }

    private static (string Label, string Tone) PartnerInvoiceApproval(string? paymentStatus, bool hasInvoice)
    {
        if (!hasInvoice) return ("Pending", "warn");
        if (string.Equals(paymentStatus, "Rejected", StringComparison.OrdinalIgnoreCase))
            return ("Rejected", "danger");
        if (CardSales.IsPaid(paymentStatus)) return ("Approved", "ok");
        return ("Pending", "warn");
    }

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

    private sealed class ReferredUserSql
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

    private sealed record ReferralOrderFact(
        int Id,
        int? UserId,
        DateTime InvoiceDate,
        string? ServiceName,
        string? PlanName,
        string? PaymentStatus);

    /// <summary>Referred user identity; earnings without a linked account fall back to their email.</summary>
    private readonly record struct ReferredKey(int? UserId, string Email)
    {
        public static ReferredKey From(int? userId, string? email) => userId is int id
            ? new ReferredKey(id, "")
            : new ReferredKey(null, (email ?? "").Trim().ToLowerInvariant());
    }
}
