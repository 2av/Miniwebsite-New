using System.Net;
using System.Security.Cryptography;
using Microsoft.Extensions.Options;
using MiniWebsite.Application.Common.Interfaces;
using MiniWebsite.Application.Common.Models;
using MiniWebsite.Application.Common.Options;
using MiniWebsite.Application.Registration;
using MiniWebsite.Domain.Common;
using MiniWebsite.Domain.Entities;

namespace MiniWebsite.Application.Portal;

public record ReferralPlanDiscountTermDto(int Years, string PlanName, decimal EligibleCommission);

public record ReferralDiscountTermsDto(
    decimal EligibleCommission,
    string RegistrationType,
    string PlanCategory,
    IReadOnlyList<ReferralPlanDiscountTermDto>? Plans = null);

public record ReferralDiscountLinkDto(
    string Code,
    string RegistrationPath,
    decimal DiscountAmount,
    decimal EligibleCommission,
    decimal DiscountYear1 = 0,
    decimal DiscountYear2 = 0,
    decimal DiscountYear3 = 0);

public record ReferralOfferPreviewDto(
    decimal DiscountAmount,
    decimal DiscountYear1,
    decimal DiscountYear2,
    decimal DiscountYear3,
    string PlanCategory);

public record CreateReferralDiscountRequest(
    string Email,
    decimal DiscountAmount,
    string? RecipientEmail = null,
    string? RegistrationType = null,
    bool NotifyRecipient = true,
    decimal DiscountYear1 = 0,
    decimal DiscountYear2 = 0,
    decimal DiscountYear3 = 0);

public interface IReferralOfferService
{
    Task<ApiResult<ReferralDiscountTermsDto>> TermsAsync(string email, string? registrationType = null, CancellationToken ct = default);

    Task<ApiResult<ReferralDiscountLinkDto>> CreateAsync(
        string email,
        decimal discountAmount,
        string? recipientEmail,
        CancellationToken ct = default,
        string? registrationType = null,
        bool notifyRecipient = true,
        decimal discountYear1 = 0,
        decimal discountYear2 = 0,
        decimal discountYear3 = 0);

    Task<ApiResult<ReferralOfferPreviewDto>> PreviewAsync(string code, CancellationToken ct = default);

    Task<ReferralOffer?> FindByLinkTokenAsync(string? token, CancellationToken ct = default);
}

public sealed class ReferralOfferService : IReferralOfferService
{
    private const string Alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    private readonly IApplicationDbContext _db;
    private readonly IReferralEarningLookup _earnings;
    private readonly IEmailSender _email;
    private readonly AppOptions _app;
    private readonly JwtOptions _jwt;

    public ReferralOfferService(
        IApplicationDbContext db,
        IReferralEarningLookup earnings,
        IEmailSender email,
        IOptions<AppOptions> app,
        IOptions<JwtOptions> jwt)
    {
        _db = db;
        _earnings = earnings;
        _email = email;
        _app = app.Value;
        _jwt = jwt.Value;
    }

    public async Task<ApiResult<ReferralDiscountTermsDto>> TermsAsync(
        string email, string? registrationType = null, CancellationToken ct = default)
    {
        var partner = await FindPartnerAsync(email, registrationType, ct);
        if (partner.Error != null) return ApiResult<ReferralDiscountTermsDto>.Fail(partner.Error);
        return ApiResult<ReferralDiscountTermsDto>.Ok(
            new ReferralDiscountTermsDto(
                partner.Commission,
                partner.Product!.Id,
                partner.PlanCategory,
                partner.Plans));
    }

    public async Task<ApiResult<ReferralDiscountLinkDto>> CreateAsync(
        string email,
        decimal discountAmount,
        string? recipientEmail,
        CancellationToken ct = default,
        string? registrationType = null,
        bool notifyRecipient = true,
        decimal discountYear1 = 0,
        decimal discountYear2 = 0,
        decimal discountYear3 = 0)
    {
        var partner = await FindPartnerAsync(email, registrationType, ct);
        if (partner.Error != null) return ApiResult<ReferralDiscountLinkDto>.Fail(partner.Error);

        var year1 = Whole(discountYear1);
        var year2 = Whole(discountYear2);
        var year3 = Whole(discountYear3);
        var single = Whole(discountAmount);
        if (year1 == null || year2 == null || year3 == null || single == null)
            return ApiResult<ReferralDiscountLinkDto>.Fail("Enter a whole discount amount.");

        var isDbProfile = partner.PlanCategory == PlanCommissionValues.CategoryDbProfile;
        if (isDbProfile && year1 == 0 && year2 == 0 && year3 == 0 && single > 0)
        {
            year1 = single;
            year2 = single;
            year3 = single;
        }

        decimal stored;
        if (isDbProfile)
        {
            var limitError = YearLimitError(partner.Plans, 1, year1.Value)
                ?? YearLimitError(partner.Plans, 2, year2.Value)
                ?? YearLimitError(partner.Plans, 3, year3.Value);
            if (limitError != null) return ApiResult<ReferralDiscountLinkDto>.Fail(limitError);
            if (year1 <= 0 && year2 <= 0 && year3 <= 0)
                return ApiResult<ReferralDiscountLinkDto>.Fail("Enter a discount greater than zero.");
            stored = year1.Value;
        }
        else
        {
            if (partner.Commission <= 0)
                return ApiResult<ReferralDiscountLinkDto>.Fail("No commission is set for your role, so a discount cannot be offered.");
            if (single <= 0)
                return ApiResult<ReferralDiscountLinkDto>.Fail("Enter a discount greater than zero.");
            if (single > partner.Commission)
                return ApiResult<ReferralDiscountLinkDto>.Fail(
                    "The discount cannot be more than your eligible commission of ₹" + partner.Commission.ToString("0.##") + ".");
            stored = single.Value;
            year1 = 0;
            year2 = 0;
            year3 = 0;
        }

        var recipient = (recipientEmail ?? "").Trim().ToLowerInvariant();
        if (recipient.Length > 0 && (recipient.Length > 255 || !recipient.Contains('@') || recipient.StartsWith('@') || recipient.EndsWith('@')))
            return ApiResult<ReferralDiscountLinkDto>.Fail("Enter a valid email address.");

        var user = partner.User!;
        var product = partner.Product!;
        var code = await NewCodeAsync(ct);
        _db.ReferralOffers.Add(new ReferralOffer
        {
            Code = code,
            ReferrerUserId = user.Id,
            DiscountAmount = stored,
            DiscountYear1 = year1.Value,
            DiscountYear2 = year2.Value,
            DiscountYear3 = year3.Value,
            RecipientEmail = recipient.Length == 0 ? null : recipient,
            PlanCategory = partner.PlanCategory,
            CreatedAt = AppClock.Now,
        });
        await _db.SaveChangesAsync(ct);

        var token = ReferralOfferSeal.Protect(code, _jwt.Key);
        var path = product.Path.TrimStart('/') + "?ref=" + Uri.EscapeDataString(user.Referral.ReferralCode ?? "")
            + "&offer=" + Uri.EscapeDataString(token);
        if (recipient.Length > 0)
        {
            path += "&email=" + Uri.EscapeDataString(recipient);
            if (notifyRecipient)
            {
                var link = _app.SiteBaseUrl.TrimEnd('/') + "/" + path;
                var roleLabel = string.Equals(user.AssignedRole?.Prefix, RolePrefixes.FranchisePartner, StringComparison.OrdinalIgnoreCase)
                    ? "A ShareBizz Franchise Partner"
                    : "A ShareBizz Field Sales Partner";
                var name = WebUtility.HtmlEncode(string.IsNullOrWhiteSpace(user.FullName) ? roleLabel : user.FullName);
                var safeLink = WebUtility.HtmlEncode(link);
                var safeEmail = WebUtility.HtmlEncode(recipient);
                var payFor = partner.PlanCategory == PlanCommissionValues.CategoryFranchise
                    ? "Franchise Partner payment"
                    : "Digital Business Profile payment";
                var amountText = isDbProfile
                    ? YearDiscountText(year1.Value, year2.Value, year3.Value)
                    : "₹" + stored.ToString("0.##");
                var html = "<p>Dear <a href=\"mailto:" + safeEmail + "\">" + safeEmail + "</a>,</p>"
                    + "<p>" + name + " has invited you to register with ShareBizz.</p>"
                    + "<p>Use this link to register. A discount of " + WebUtility.HtmlEncode(amountText)
                    + " will be applied on your " + payFor + ". That discount comes from the partner's commission.</p>"
                    + "<p><a href=\"" + safeLink + "\">Complete your registration</a></p>"
                    + "<p>Regards,<br>ShareBizz Business Team</p>";
                await _email.SendAsync(recipient, "Your ShareBizz registration link", html, "Business", "Business", ct);
            }
        }

        return ApiResult<ReferralDiscountLinkDto>.Ok(
            new ReferralDiscountLinkDto(token, path, stored, partner.Commission, year1.Value, year2.Value, year3.Value),
            recipient.Length == 0 || !notifyRecipient ? "Discount added to the link." : "The registration link was sent.");
    }

    public async Task<ApiResult<ReferralOfferPreviewDto>> PreviewAsync(string code, CancellationToken ct = default)
    {
        var offer = await FindByLinkTokenAsync(code, ct);
        if (offer == null) return ApiResult<ReferralOfferPreviewDto>.Fail("This discount link is not valid.");
        return ApiResult<ReferralOfferPreviewDto>.Ok(PreviewOf(offer));
    }

    public async Task<ReferralOffer?> FindByLinkTokenAsync(string? token, CancellationToken ct = default)
    {
        var raw = (token ?? "").Trim();
        if (raw.Length == 0) return null;
        if (ReferralOfferSeal.TryOpen(raw, _jwt.Key, out var opened))
            return await FindOfferAsync(opened, ct);
        if (raw.Length <= 16)
            return await FindOfferAsync(raw, ct);
        return null;
    }

    public static string CategoryFor(string? registrationType) =>
        string.Equals(registrationType, ReferralInviteProducts.Franchise, StringComparison.OrdinalIgnoreCase)
            ? PlanCommissionValues.CategoryFranchise
            : PlanCommissionValues.CategoryDbProfile;

    public static string NormalizeCategory(string? planCategory) =>
        string.Equals(planCategory, PlanCommissionValues.CategoryFranchise, StringComparison.OrdinalIgnoreCase)
            ? PlanCommissionValues.CategoryFranchise
            : PlanCommissionValues.CategoryDbProfile;

    public static int PlanYears(int? validityMonths) =>
        validityMonths is int months && months > 0 ? Math.Max(1, months / 12) : 1;

    public static decimal DiscountForPlan(ReferralOffer offer, int? validityMonths)
    {
        if (NormalizeCategory(offer.PlanCategory) == PlanCommissionValues.CategoryFranchise)
            return offer.DiscountAmount;

        var years = PlanYears(validityMonths);
        var yearAmount = years switch
        {
            2 => offer.DiscountYear2,
            >= 3 => offer.DiscountYear3,
            _ => offer.DiscountYear1,
        };
        if (offer.DiscountYear1 == 0 && offer.DiscountYear2 == 0 && offer.DiscountYear3 == 0)
            return offer.DiscountAmount;
        return yearAmount;
    }

    public static ReferralOfferPreviewDto PreviewOf(ReferralOffer offer)
    {
        var legacy = offer.DiscountYear1 == 0 && offer.DiscountYear2 == 0 && offer.DiscountYear3 == 0;
        var db = NormalizeCategory(offer.PlanCategory) == PlanCommissionValues.CategoryDbProfile;
        return new ReferralOfferPreviewDto(
            offer.DiscountAmount,
            db && legacy ? offer.DiscountAmount : offer.DiscountYear1,
            db && legacy ? offer.DiscountAmount : offer.DiscountYear2,
            db && legacy ? offer.DiscountAmount : offer.DiscountYear3,
            NormalizeCategory(offer.PlanCategory));
    }

    public static string YearDiscountText(decimal year1, decimal year2, decimal year3) =>
        "1 Year ₹" + year1.ToString("0") + ", 2 Years ₹" + year2.ToString("0") + ", 3 Years ₹" + year3.ToString("0");

    private async Task<(User? User, decimal Commission, string PlanCategory, ReferralInviteProduct? Product, IReadOnlyList<ReferralPlanDiscountTermDto> Plans, string? Error)> FindPartnerAsync(
        string email, string? registrationType, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(email)) return (null, 0, "", null, [], "Email is required.");
        var key = email.Trim().ToLowerInvariant();
        var user = await _db.Users.Include(u => u.AssignedRole)
            .FirstOrDefaultAsync(u => u.Email.ToLower() == key, ct);
        if (user == null) return (null, 0, "", null, [], "User not found.");

        var prefix = user.AssignedRole?.Prefix;
        var isFsp = string.Equals(prefix, RolePrefixes.FieldSalesPartner, StringComparison.OrdinalIgnoreCase);
        var isFrp = string.Equals(prefix, RolePrefixes.FranchisePartner, StringComparison.OrdinalIgnoreCase);
        if (!isFsp && !isFrp)
            return (null, 0, "", null, [], "Only a Franchise Partner or Field Sales Partner can set this discount.");

        var product = ReferralInviteProducts.Resolve(prefix, registrationType);
        if (product == null || product.Id == ReferralInviteProducts.PrintShop)
            return (null, 0, "", null, [], "This registration type is not available for a discount.");
        if (isFsp && product.Id != ReferralInviteProducts.DbProfile)
            return (null, 0, "", null, [], "A Field Sales Partner discount applies to a Digital Business Profile registration.");

        if (user.OnboardingStage != OnboardingStage.ReadyToSell)
            return (null, 0, "", null, [], "Document verification must be approved before you can share a discount.");
        if (string.IsNullOrWhiteSpace(user.Referral.ReferralCode))
            return (null, 0, "", null, [], "Your referral code is not ready yet.");

        var category = CategoryFor(product.Id);
        var planRows = await _earnings.GetPlanEarningsAsync(user.Id, category, ct);
        var plans = planRows
            .Select(p => new ReferralPlanDiscountTermDto(p.Years, p.PlanName, p.EarningAmount))
            .ToList();
        var commission = category == PlanCommissionValues.CategoryDbProfile
            ? plans.Select(p => p.EligibleCommission).DefaultIfEmpty(0).Max()
            : await _earnings.GetSignupEarningAsync(user.Id, category, ct);
        return (user, commission, category, product, plans, null);
    }

    private static decimal? Whole(decimal amount) =>
        amount == decimal.Truncate(amount) ? decimal.Truncate(amount) : null;

    private static string? YearLimitError(IReadOnlyList<ReferralPlanDiscountTermDto> plans, int years, decimal amount)
    {
        if (amount < 0) return "Enter a whole discount amount.";
        if (amount == 0) return null;
        var plan = plans.FirstOrDefault(p => p.Years == years);
        var limit = plan == null ? 0 : decimal.Truncate(plan.EligibleCommission);
        var label = years == 1 ? "1 Year" : years + " Years";
        if (limit <= 0)
            return "No commission is set for the " + label + " plan, so a discount cannot be offered for that plan.";
        if (amount > limit)
            return "The " + label + " discount cannot be more than your eligible commission of ₹" + limit.ToString("0") + ".";
        return null;
    }

    private async Task<string> NewCodeAsync(CancellationToken ct)
    {
        for (var attempt = 0; attempt < 8; attempt++)
        {
            var chars = new char[10];
            for (var i = 0; i < chars.Length; i++)
                chars[i] = Alphabet[RandomNumberGenerator.GetInt32(Alphabet.Length)];
            var code = new string(chars);
            var taken = await _db.ReferralOffers.AnyAsync(o => o.Code == code, ct);
            if (!taken) return code;
        }
        return Guid.NewGuid().ToString("N")[..10].ToUpperInvariant();
    }

    private Task<ReferralOffer?> FindOfferAsync(string code, CancellationToken ct)
    {
        var key = (code ?? "").Trim().ToUpperInvariant();
        if (key.Length == 0) return Task.FromResult<ReferralOffer?>(null);
        return _db.ReferralOffers.AsNoTracking().FirstOrDefaultAsync(o => o.Code == key, ct);
    }
}
