using Microsoft.Extensions.Options;
using MiniWebsite.Application.Common.Interfaces;
using MiniWebsite.Application.Common.Models;
using MiniWebsite.Application.Common.Options;
using MiniWebsite.Application.DigiCards.Dtos;
using MiniWebsite.Domain.Entities;
using MiniWebsite.Domain.Enums;
using MiniWebsite.Application.Common;
using MiniWebsite.Application.Portal;
using MiniWebsite.Application.Common.Extensions;
using MiniWebsite.Domain.Common;

namespace MiniWebsite.Application.DigiCards;

public interface IDigiCardService
{
    Task<ApiResult<IReadOnlyList<DigiCardListItemDto>>> ListByUserEmailAsync(string userEmail, CancellationToken ct = default);
    Task<ApiResult<IReadOnlyList<DigiCardListItemDto>>> ListByFranchiseeEmailAsync(string franchiseeEmail, CancellationToken ct = default);
    Task<ApiResult<DigiCardDetailDto>> GetByIdAsync(int id, CancellationToken ct = default);
    Task<ApiResult<DigiCardSlugLookupDto>> ResolvePreviousSlugAsync(string previousSlug, CancellationToken ct = default);
    Task<ApiResult<CustomerDashboardDto>> GetCustomerDashboardAsync(string email, CancellationToken ct = default);
    Task<ApiResult<FranchiseeDashboardDto>> GetFranchiseeDashboardAsync(string email, CancellationToken ct = default);
}

public class DigiCardService : IDigiCardService
{
    private readonly IApplicationDbContext _db;
    private readonly AppOptions _app;

    public DigiCardService(IApplicationDbContext db, IOptions<AppOptions> app)
    {
        _db = db;
        _app = app.Value;
    }

    public async Task<ApiResult<IReadOnlyList<DigiCardListItemDto>>> ListByUserEmailAsync(string userEmail, CancellationToken ct = default)
    {
        var userId = await _db.FindUserIdAsync(userEmail, ct);
        var cards = userId == null
            ? []
            : await _db.Cards.AsNoTracking()
                .Where(c => c.UserId == userId)
                .OrderByDescending(c => c.Id)
                .ToListAsync(ct);

        var sales = await CardSales.ByCardIdAsync(_db, cards.Select(c => c.Id).ToList(), ct);
        return ApiResult<IReadOnlyList<DigiCardListItemDto>>.Ok(
            cards.Select(c => MapListItem(c, CardSales.For(sales, c.Id))).ToList());
    }

    public async Task<ApiResult<IReadOnlyList<DigiCardListItemDto>>> ListByFranchiseeEmailAsync(string franchiseeEmail, CancellationToken ct = default)
    {
        var franchiseeId = await _db.FindUserIdAsync(franchiseeEmail, ct);
        var cards = franchiseeId == null
            ? []
            : await _db.Cards.AsNoTracking()
                .Where(c => c.FranchiseeUserId == franchiseeId)
                .OrderByDescending(c => c.Id)
                .ToListAsync(ct);

        var sales = await CardSales.ByCardIdAsync(_db, cards.Select(c => c.Id).ToList(), ct);
        return ApiResult<IReadOnlyList<DigiCardListItemDto>>.Ok(
            cards.Select(c => MapListItem(c, CardSales.For(sales, c.Id))).ToList());
    }

    public async Task<ApiResult<DigiCardDetailDto>> GetByIdAsync(int id, CancellationToken ct = default)
    {
        var card = await _db.Cards.AsNoTracking().Include(c => c.User).FirstOrDefaultAsync(c => c.Id == id, ct);
        if (card == null)
            return ApiResult<DigiCardDetailDto>.Fail("ShareBizz / card not found.");

        var meta = await _db.CardSlugHistories.AsNoTracking()
            .FirstOrDefaultAsync(m => m.CardId == id, ct);

        var sales = await CardSales.ByCardIdAsync(_db, [id], ct);
        return ApiResult<DigiCardDetailDto>.Ok(MapDetail(card, meta, CardSales.For(sales, id)));
    }

    public async Task<ApiResult<DigiCardSlugLookupDto>> ResolvePreviousSlugAsync(string previousSlug, CancellationToken ct = default)
    {
        var slug = previousSlug.Trim();
        if (string.IsNullOrWhiteSpace(slug))
            return ApiResult<DigiCardSlugLookupDto>.Fail("previousSlug is required.");

        var meta = await _db.CardSlugHistories.AsNoTracking()
            .FirstOrDefaultAsync(m => m.PreviousSlug == slug, ct);
        if (meta == null)
            return ApiResult<DigiCardSlugLookupDto>.Fail("Slug not found.");

        var card = await _db.Cards.AsNoTracking()
            .FirstOrDefaultAsync(c => c.Id == meta.CardId, ct);

        return ApiResult<DigiCardSlugLookupDto>.Ok(new DigiCardSlugLookupDto(
            meta.CardId,
            meta.PreviousSlug,
            card?.CardId));
    }

    public async Task<ApiResult<CustomerDashboardDto>> GetCustomerDashboardAsync(string email, CancellationToken ct = default)
    {
        email = Normalize(email);
        var user = await _db.Users.AsNoTracking()
            .FirstOrDefaultAsync(u => u.Email.ToLower() == email, ct);
        if (user == null)
            return ApiResult<CustomerDashboardDto>.Fail("User not found.");

        if (!PortalMenu.Allows(user.AssignedRole?.Prefix, PortalMenu.Dashboard))
            return ApiResult<CustomerDashboardDto>.Fail("You do not have access to this page.");

        if (user.LoginRole is not (UserRole.Customer or UserRole.Team))
            return ApiResult<CustomerDashboardDto>.Fail("Use franchisee dashboard for this role.");

        var referralCode = user.Referral.ReferralCode;
        if (string.IsNullOrWhiteSpace(referralCode))
        {
            referralCode = Convert.ToHexString(System.Security.Cryptography.MD5.HashData(
                System.Text.Encoding.UTF8.GetBytes(email + AppClock.Now.Ticks)))[..8];
            var tracked = await _db.Users.FirstOrDefaultAsync(u => u.Id == user.Id, ct);
            if (tracked != null)
            {
                tracked.Referral.ReferralCode = referralCode;
                tracked.UpdatedAt = AppClock.Now;
                await _db.SaveChangesAsync(ct);
            }
        }

        var cards = await _db.Cards.AsNoTracking()
            .Where(c => c.UserId == user.Id)
            .OrderByDescending(c => c.Id)
            .ToListAsync(ct);

        var showInvoice = cards.Any(c => string.IsNullOrWhiteSpace(c.FUserEmail));

        return ApiResult<CustomerDashboardDto>.Ok(new CustomerDashboardDto(
            user.Email,
            user.LoginRole == UserRole.Team ? "TEAM" : "CUSTOMER",
            referralCode!,
            user.RefundStatus,
            user.RefundStatusDate,
            showInvoice,
            user.Referral.MwReferralId,
            user.Referral.Influencer ? "YES" : "NO",
            (await WithSales(cards, ct)).ToList(),
            user.FullName,
            user.Phone));
    }

    public async Task<ApiResult<FranchiseeDashboardDto>> GetFranchiseeDashboardAsync(string email, CancellationToken ct = default)
    {
        email = Normalize(email);
        var user = await _db.Users.AsNoTracking()
            .FirstOrDefaultAsync(u => u.Email.ToLower() == email, ct);
        if (user == null)
            return ApiResult<FranchiseeDashboardDto>.Fail("User not found.");
        if (user.LoginRole != UserRole.Franchisee
            || !PortalMenu.Allows(user.AssignedRole?.Prefix, PortalMenu.Dashboard))
            return ApiResult<FranchiseeDashboardDto>.Fail("User is not a franchisee.");

        var totalCards = await _db.Cards.AsNoTracking()
            .CountAsync(c => c.UserId == user.Id || c.FranchiseeUserId == user.Id, ct);

        // Same join as PHP manage-users query
        var managed = await (
            from ud in _db.Users.AsNoTracking().WhereRole(UserRole.Customer)
            join dc in _db.Cards.AsNoTracking()
                on (int?)ud.Id equals dc.UserId
            where dc.FranchiseeUserId == user.Id
            orderby ud.CreatedAt descending
            select new { ud, dc }
        ).ToListAsync(ct);

        var sales = await CardSales.ByCardIdAsync(_db, managed.Select(x => x.dc.Id).ToList(), ct);
        var rows = managed.Select(x =>
        {
            var sale = CardSales.For(sales, x.dc.Id);
            return new FranchiseeManagedUserDto(
                x.ud.Id,
                x.ud.FullName,
                x.ud.Phone,
                x.ud.Email,
                x.ud.CreatedAt,
                x.ud.Referral.ReferralCode,
                x.ud.Referral.ReferredBy,
                x.dc.Id,
                x.dc.DCompName,
                sale.Status,
                x.dc.UploadedDate,
                sale.PaidOn,
                x.dc.ValidityDate,
                FormatValidity(x.dc, sale),
                x.dc.CardId,
                UserCodeGenerator.FormatDbId(x.dc.DbCode));
        }).ToList();

        return ApiResult<FranchiseeDashboardDto>.Ok(new FranchiseeDashboardDto(
            user.Email,
            "FRANCHISEE",
            totalCards,
            rows));
    }

    private async Task<IEnumerable<DigiCardListItemDto>> WithSales(IReadOnlyList<Card> cards, CancellationToken ct)
    {
        var sales = await CardSales.ByCardIdAsync(_db, cards.Select(c => c.Id).ToList(), ct);
        return cards.Select(c => MapListItem(c, CardSales.For(sales, c.Id)));
    }

    private DigiCardListItemDto MapListItem(Card c, CardSale sale) =>
        new(
            c.Id,
            c.CardId,
            c.DCompName,
            c.UserEmail,
            c.FUserEmail,
            string.Equals(c.ComplimentaryEnabled, "Yes", StringComparison.OrdinalIgnoreCase)
                ? "Complimentary"
                : sale.Status,
            c.DCardStatus,
            c.UploadedDate,
            sale.PaidOn,
            c.ValidityDate,
            FormatValidity(c, sale),
            BuildPublicUrl(c.CardId),
            UserCodeGenerator.FormatDbId(c.DbCode));

    private DigiCardDetailDto MapDetail(Card c, CardSlugHistory? meta, CardSale sale) =>
        new(
            c.Id,
            c.CardId,
            c.DCompName,
            c.DDisplayName,
            c.UserEmail,
            c.FUserEmail,
            c.DFName,
            c.DLName,
            c.DPosition,
            c.DContact,
            c.DContact2,
            c.DWhatsapp,
            c.DEmail,
            c.DWebsite,
            c.User?.Address.AddressLine,
            c.User?.Address.Address2,
            c.User?.Address.City,
            c.User?.Address.State,
            c.User?.Address.Pincode,
            c.User?.Address.Country,
            c.DAboutUs,
            c.DNatureOfBusiness,
            c.DSpeciality,
            sale.Status,
            c.DCardStatus,
            c.DLogoLocation,
            c.DHeroImageLocation,
            c.UploadedDate,
            sale.PaidOn,
            c.ValidityDate,
            c.User?.Address.Gst,
            c.DBusinessHours,
            meta?.PreviousSlug,
            c.BusinessProfileType ?? "",
            c.BusinessType ?? "",
            c.BusinessOperationArea ?? "",
            c.BusinessOperationLocations);

    private string BuildPublicUrl(string? cardSlug)
    {
        if (string.IsNullOrWhiteSpace(cardSlug)) return "";
        return $"https://{_app.PublicHost}/{cardSlug.Trim()}";
    }

    private static string FormatValidity(Card row, CardSale sale)
    {
        if (row.ComplimentaryEnabled.Equals("Yes", StringComparison.OrdinalIgnoreCase)
            && row.ValidityDate is { Year: >= 2099 })
            return "Lifetime";

        if (row.ValidityDate is { } v && v.Year > 1)
            return DisplayDate.Day(v);

        if (sale.Paid && sale.PaidOn is { } pay)
            return DisplayDate.Day(pay.AddYears(1));

        if (row.UploadedDate is { } up)
            return DisplayDate.Day(up.AddDays(7));

        return "-";
    }

    private static string Normalize(string email) => email.Trim().ToLowerInvariant();
}
