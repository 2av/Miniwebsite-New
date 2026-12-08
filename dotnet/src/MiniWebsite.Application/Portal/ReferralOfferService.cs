using System.Net;
using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using MiniWebsite.Application.Common.Interfaces;
using MiniWebsite.Application.Common.Models;
using MiniWebsite.Application.Common.Options;
using MiniWebsite.Domain.Common;
using MiniWebsite.Domain.Entities;

namespace MiniWebsite.Application.Portal;

public record ReferralDiscountTermsDto(decimal EligibleCommission);

public record ReferralDiscountLinkDto(string Code, string RegistrationPath, decimal DiscountAmount, decimal EligibleCommission);

public record CreateReferralDiscountRequest(string Email, decimal DiscountAmount, string? RecipientEmail = null);

public interface IReferralOfferService
{
    Task<ApiResult<ReferralDiscountTermsDto>> TermsAsync(string email, CancellationToken ct = default);

    Task<ApiResult<ReferralDiscountLinkDto>> CreateAsync(
        string email, decimal discountAmount, string? recipientEmail, CancellationToken ct = default);

    Task<ApiResult<decimal>> PreviewAsync(string code, CancellationToken ct = default);
}

public sealed class ReferralOfferService : IReferralOfferService
{
    private const string Alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    private readonly IApplicationDbContext _db;
    private readonly IReferralEarningLookup _earnings;
    private readonly IEmailSender _email;
    private readonly AppOptions _app;

    public ReferralOfferService(
        IApplicationDbContext db,
        IReferralEarningLookup earnings,
        IEmailSender email,
        IOptions<AppOptions> app)
    {
        _db = db;
        _earnings = earnings;
        _email = email;
        _app = app.Value;
    }

    public async Task<ApiResult<ReferralDiscountTermsDto>> TermsAsync(string email, CancellationToken ct = default)
    {
        var partner = await FindPartnerAsync(email, ct);
        if (partner.Error != null) return ApiResult<ReferralDiscountTermsDto>.Fail(partner.Error);
        return ApiResult<ReferralDiscountTermsDto>.Ok(new ReferralDiscountTermsDto(partner.Commission));
    }

    public async Task<ApiResult<ReferralDiscountLinkDto>> CreateAsync(
        string email, decimal discountAmount, string? recipientEmail, CancellationToken ct = default)
    {
        var partner = await FindPartnerAsync(email, ct);
        if (partner.Error != null) return ApiResult<ReferralDiscountLinkDto>.Fail(partner.Error);
        if (partner.Commission <= 0)
            return ApiResult<ReferralDiscountLinkDto>.Fail("No commission is set for your role, so a discount cannot be offered.");

        var discount = decimal.Round(discountAmount, 2, MidpointRounding.AwayFromZero);
        if (discount <= 0)
            return ApiResult<ReferralDiscountLinkDto>.Fail("Enter a discount greater than zero.");
        if (discount > partner.Commission)
            return ApiResult<ReferralDiscountLinkDto>.Fail(
                "The discount cannot be more than your eligible commission of ₹" + partner.Commission.ToString("0.##") + ".");

        var recipient = (recipientEmail ?? "").Trim().ToLowerInvariant();
        if (recipient.Length > 0 && (recipient.Length > 255 || !recipient.Contains('@') || recipient.StartsWith('@') || recipient.EndsWith('@')))
            return ApiResult<ReferralDiscountLinkDto>.Fail("Enter a valid email address.");

        var user = partner.User!;
        var code = await NewCodeAsync(ct);
        _db.ReferralOffers.Add(new ReferralOffer
        {
            Code = code,
            ReferrerUserId = user.Id,
            DiscountAmount = discount,
            RecipientEmail = recipient.Length == 0 ? null : recipient,
            CreatedAt = AppClock.Now,
        });
        await _db.SaveChangesAsync(ct);

        var path = "registration/customer?ref=" + Uri.EscapeDataString(user.Referral.ReferralCode ?? "")
            + "&offer=" + Uri.EscapeDataString(code);
        if (recipient.Length > 0)
        {
            path += "&email=" + Uri.EscapeDataString(recipient);
            var link = _app.SiteBaseUrl.TrimEnd('/') + "/" + path;
            var name = WebUtility.HtmlEncode(string.IsNullOrWhiteSpace(user.FullName) ? "A ShareBizz Field Sales Partner" : user.FullName);
            var amount = WebUtility.HtmlEncode("₹" + discount.ToString("0.##"));
            var safeLink = WebUtility.HtmlEncode(link);
            var safeEmail = WebUtility.HtmlEncode(recipient);
            var html = "<p>Dear <a href=\"mailto:" + safeEmail + "\">" + safeEmail + "</a>,</p>"
                + "<p>" + name + " has invited you to register with ShareBizz.</p>"
                + "<p>Use this link to register. A discount of " + amount + " will be applied on your Digital Business Profile payment. That discount comes from the partner's commission.</p>"
                + "<p><a href=\"" + safeLink + "\">Complete your registration</a></p>"
                + "<p>Regards,<br>ShareBizz Business Team</p>";
            await _email.SendAsync(recipient, "Your ShareBizz registration link", html, "Business", "Business", ct);
        }

        return ApiResult<ReferralDiscountLinkDto>.Ok(
            new ReferralDiscountLinkDto(code, path, discount, partner.Commission),
            recipient.Length == 0 ? "Discount added to the link." : "The registration link was sent.");
    }

    public async Task<ApiResult<decimal>> PreviewAsync(string code, CancellationToken ct = default)
    {
        var offer = await FindOfferAsync(code, ct);
        if (offer == null) return ApiResult<decimal>.Fail("This discount link is not valid.");
        return ApiResult<decimal>.Ok(offer.DiscountAmount);
    }

    private async Task<(User? User, decimal Commission, string? Error)> FindPartnerAsync(string email, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(email)) return (null, 0, "Email is required.");
        var key = email.Trim().ToLowerInvariant();
        var user = await _db.Users.Include(u => u.AssignedRole)
            .FirstOrDefaultAsync(u => u.Email.ToLower() == key, ct);
        if (user == null) return (null, 0, "User not found.");
        if (!string.Equals(user.AssignedRole?.Prefix, RolePrefixes.FieldSalesPartner, StringComparison.OrdinalIgnoreCase))
            return (null, 0, "Only a Field Sales Partner can set this discount.");
        if (user.OnboardingStage != OnboardingStage.ReadyToSell)
            return (null, 0, "Document verification must be approved before you can share a discount.");
        if (string.IsNullOrWhiteSpace(user.Referral.ReferralCode))
            return (null, 0, "Your referral code is not ready yet.");
        var commission = await _earnings.GetSignupEarningAsync(user.Id, PlanCommissionValues.CategoryDbProfile, ct);
        return (user, commission, null);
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
