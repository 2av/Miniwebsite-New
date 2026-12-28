using Microsoft.Extensions.Options;
using MiniWebsite.Application.Common.Interfaces;
using MiniWebsite.Application.Common.Models;
using MiniWebsite.Application.Common.Options;
using MiniWebsite.Application.Portal;
using MiniWebsite.Domain.Common;
using MiniWebsite.Domain.Entities;

namespace MiniWebsite.Application.Admin.IdCards;

public record AdminIdCardStatsDto(int Total, int Active, int PendingApproval, int InActive, int Revoked);

public record AdminIdCardTypeDto(string Prefix, string Label);

public record AdminIdCardRowDto(
    int UserId,
    string Name,
    string UserType,
    string TypePrefix,
    string Status,
    string StatusTone,
    string? ProfileImageUrl);

public record AdminIdCardHistoryDto(string Title, string Detail, string? AtDisplay);

public record AdminIdCardDetailsDto(
    int UserId,
    string CardCode,
    string FullName,
    string UserType,
    string TypePrefix,
    string RoleTitle,
    string RoleType,
    string? Phone,
    string Email,
    string WebsiteUrl,
    string VerifyUrl,
    string DocumentVerification,
    string PolicyAcceptance,
    string? PolicyVersion,
    string? AcceptedOnDisplay,
    string? IpAddress,
    string Status,
    string StatusTone,
    string? ProfileImageUrl,
    IReadOnlyList<AdminIdCardHistoryDto> History);

public record AdminIdCardsPageDto(
    IReadOnlyList<AdminIdCardRowDto> Rows,
    int TotalCount,
    int Page,
    int PageSize,
    AdminIdCardStatsDto Stats,
    IReadOnlyList<AdminIdCardTypeDto> Types);

public class AdminIdCardsQuery
{
    public int Page { get; set; } = 1;
    public int PageSize { get; set; } = 10;
    public string? Search { get; set; }
    public string? Status { get; set; }
    public string? Type { get; set; }
}

public record AdminIdCardActionRequest(string Action);

public interface IAdminIdCardsService
{
    Task<ApiResult<AdminIdCardsPageDto>> ListAsync(AdminIdCardsQuery query, CancellationToken ct = default);
    Task<ApiResult<AdminIdCardDetailsDto>> GetAsync(int userId, CancellationToken ct = default);
    Task<ApiResult<AdminIdCardDetailsDto>> ActAsync(int userId, string action, CancellationToken ct = default);
}

public class AdminIdCardsService : IAdminIdCardsService
{
    private static readonly string[] EligiblePrefixes =
    [
        RolePrefixes.FranchisePartner,
        RolePrefixes.FieldSalesPartner,
        RolePrefixes.FieldSalesTeam,
        RolePrefixes.DigitalMarketingPartner,
        RolePrefixes.PrintShopPartner,
        RolePrefixes.SocialMediaPartner,
    ];

    private readonly IApplicationDbContext _db;
    private readonly IObjectStorage _storage;
    private readonly AppOptions _app;
    private readonly IIdCardVerifyTokenService _verifyTokens;

    public AdminIdCardsService(
        IApplicationDbContext db,
        IObjectStorage storage,
        IOptions<AppOptions> app,
        IIdCardVerifyTokenService verifyTokens)
    {
        _db = db;
        _storage = storage;
        _app = app.Value;
        _verifyTokens = verifyTokens;
    }

    public async Task<ApiResult<AdminIdCardsPageDto>> ListAsync(AdminIdCardsQuery query, CancellationToken ct = default)
    {
        query.Page = query.Page < 1 ? 1 : query.Page;
        query.PageSize = query.PageSize is < 1 or > 100 ? 10 : query.PageSize;

        var eligible = EligibleUsers();
        var snapshot = await eligible
            .Select(u => new { u.Status, u.OnboardingStage })
            .ToListAsync(ct);
        var stats = new AdminIdCardStatsDto(
            snapshot.Count,
            snapshot.Count(u => CardStatus(u.Status, u.OnboardingStage).Status == "Active"),
            snapshot.Count(u => CardStatus(u.Status, u.OnboardingStage).Status == "Pending Review"),
            snapshot.Count(u => CardStatus(u.Status, u.OnboardingStage).Status == "InActive"),
            0);

        var filtered = ApplySearch(eligible, query.Search);
        filtered = ApplyType(filtered, query.Type);
        filtered = ApplyCardStatus(filtered, query.Status);

        var total = await filtered.CountAsync(ct);
        var page = await filtered
            .OrderBy(u => u.FirstName)
            .ThenBy(u => u.LastName)
            .ThenBy(u => u.Id)
            .Skip((query.Page - 1) * query.PageSize)
            .Take(query.PageSize)
            .Select(u => new
            {
                u.Id,
                u.FirstName,
                u.LastName,
                u.Status,
                u.OnboardingStage,
                u.ProfileImage,
                Prefix = u.AssignedRole != null ? u.AssignedRole.Prefix : "",
                RoleName = u.AssignedRole != null ? u.AssignedRole.RoleName : "",
            })
            .ToListAsync(ct);

        var rows = page.Select(u =>
        {
            var (status, tone) = CardStatus(u.Status, u.OnboardingStage);
            var prefix = (u.Prefix ?? "").Trim().ToUpperInvariant();
            return new AdminIdCardRowDto(
                u.Id,
                $"{u.FirstName} {u.LastName}".Trim(),
                string.IsNullOrWhiteSpace(u.RoleName) ? prefix : u.RoleName,
                prefix,
                status,
                tone,
                PublicImageUrl(u.ProfileImage));
        }).ToList();

        var roles = await _db.Roles.AsNoTracking()
            .Where(r => r.Prefix != null && EligiblePrefixes.Contains(r.Prefix))
            .OrderBy(r => r.RoleName)
            .Select(r => new { r.Prefix, r.RoleName })
            .ToListAsync(ct);
        var types = roles
            .GroupBy(r => (r.Prefix ?? "").Trim().ToUpperInvariant())
            .Where(g => g.Key.Length > 0)
            .Select(g => new AdminIdCardTypeDto(g.Key, g.First().RoleName))
            .ToList();

        return ApiResult<AdminIdCardsPageDto>.Ok(
            new AdminIdCardsPageDto(rows, total, query.Page, query.PageSize, stats, types));
    }

    public async Task<ApiResult<AdminIdCardDetailsDto>> GetAsync(int userId, CancellationToken ct = default)
    {
        var details = await LoadDetailsAsync(userId, ct);
        return details == null
            ? ApiResult<AdminIdCardDetailsDto>.Fail("ID card user not found.")
            : ApiResult<AdminIdCardDetailsDto>.Ok(details);
    }

    public async Task<ApiResult<AdminIdCardDetailsDto>> ActAsync(int userId, string action, CancellationToken ct = default)
    {
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user == null || !IsEligible(user.AssignedRole?.Prefix))
            return ApiResult<AdminIdCardDetailsDto>.Fail("ID card user not found.");

        var key = (action ?? "").Trim().ToLowerInvariant();
        switch (key)
        {
            case "activate":
            case "approve":
            case "issue":
                if (!IdCardLabels.IdentityVerified(user.OnboardingStage))
                    return ApiResult<AdminIdCardDetailsDto>.Fail("Document verification must be Approved before this ID card can be activated.");
                user.Status = "ACTIVE";
                break;
            case "suspend":
            case "revoke":
                user.Status = "INACTIVE";
                break;
            case "reissue":
                break;
            default:
                return ApiResult<AdminIdCardDetailsDto>.Fail("Unknown ID card action.");
        }

        user.UpdatedAt = AppClock.Now;
        await _db.SaveChangesAsync(ct);
        var details = await LoadDetailsAsync(userId, ct);
        return details == null
            ? ApiResult<AdminIdCardDetailsDto>.Fail("ID card user not found.")
            : ApiResult<AdminIdCardDetailsDto>.Ok(details, ActionMessage(key));
    }

    private async Task<AdminIdCardDetailsDto?> LoadDetailsAsync(int userId, CancellationToken ct)
    {
        var user = await EligibleUsers().FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user == null) return null;

        var verification = await _db.FranchiseVerifications.AsNoTracking()
            .Where(v => v.UserId == user.Id)
            .OrderByDescending(v => v.Id)
            .FirstOrDefaultAsync(ct);
        var slug = await _db.Cards.AsNoTracking()
            .Where(c => (c.UserId == user.Id || c.FranchiseeUserId == user.Id) && c.Slug != null && c.Slug != "")
            .OrderByDescending(c => c.Id)
            .Select(c => c.Slug)
            .FirstOrDefaultAsync(ct);

        var prefix = user.AssignedRole?.Prefix;
        var (roleTitle, roleType) = IdCardLabels.For(prefix, user.AssignedRole?.RoleName);
        var (status, tone) = CardStatus(user.Status, user.OnboardingStage);
        var docStatus = DocumentLabel(verification?.Status, user.OnboardingStage);
        var accepted = verification?.AcceptedAt != null;
        var cardCode = IdCardLabels.CardCode(user.Id);
        var history = new List<AdminIdCardHistoryDto>();
        if (string.Equals(status, "Active", StringComparison.OrdinalIgnoreCase))
            history.Add(new AdminIdCardHistoryDto("ID Card Activated", "By Admin", Format(user.UpdatedAt ?? user.OnboardingStageAt)));
        if (accepted)
            history.Add(new AdminIdCardHistoryDto("ID Card Policy Accepted", "By User", Format(verification!.AcceptedAt)));
        if (verification?.ReviewedAt != null && string.Equals(docStatus, "Approved", StringComparison.OrdinalIgnoreCase))
            history.Add(new AdminIdCardHistoryDto("Document Verification Approved", "By Admin", Format(verification.ReviewedAt)));
        history.Add(new AdminIdCardHistoryDto("ID Card Generated", "System", Format(user.CreatedAt)));

        var site = (_app.SiteBaseUrl ?? "https://sharebizz.com").TrimEnd('/');
        var host = site.Replace("https://", "", StringComparison.OrdinalIgnoreCase)
            .Replace("http://", "", StringComparison.OrdinalIgnoreCase);
        var website = string.IsNullOrWhiteSpace(slug) ? "www.sharebizz.com" : $"{host}/n/{slug}";

        return new AdminIdCardDetailsDto(
            user.Id,
            cardCode,
            user.FullName,
            string.IsNullOrWhiteSpace(user.AssignedRole?.RoleName)
                ? prefix ?? ""
                : $"{user.AssignedRole!.RoleName} ({(prefix ?? "").Trim().ToUpperInvariant()})",
            (prefix ?? "").Trim().ToUpperInvariant(),
            roleTitle,
            roleType,
            user.Phone,
            user.Email,
            website,
            $"{site}/id-verify/{Uri.EscapeDataString(_verifyTokens.Protect(user.Id))}",
            docStatus,
            accepted ? "Accepted" : "Not Submitted",
            string.IsNullOrWhiteSpace(verification?.AgreementVersion) ? "v1.0" : verification!.AgreementVersion,
            Format(verification?.AcceptedAt),
            user.Ip,
            status,
            tone,
            PublicImageUrl(user.ProfileImage),
            history);
    }

    private IQueryable<User> EligibleUsers() =>
        _db.Users.AsNoTracking()
            .Where(u => u.AssignedRole != null
                        && u.AssignedRole.Prefix != null
                        && EligiblePrefixes.Contains(u.AssignedRole.Prefix));

    private IQueryable<User> ApplySearch(IQueryable<User> query, string? search)
    {
        var term = (search ?? "").Trim();
        if (term.Length == 0) return query;
        var compact = term.Replace(" ", "");
        if (IdCardLabels.TryParseCardCode(term, out var userId))
        {
            return query.Where(u =>
                u.Id == userId
                || u.Email.Contains(term)
                || (u.FirstName + " " + u.LastName).Contains(term)
                || u.UserCode.Contains(compact)
                || (u.Phone != null && u.Phone.Contains(term)));
        }

        return query.Where(u =>
            u.Email.Contains(term)
            || (u.FirstName + " " + u.LastName).Contains(term)
            || u.UserCode.Contains(compact)
            || (u.Phone != null && u.Phone.Contains(term)));
    }

    private static IQueryable<User> ApplyType(IQueryable<User> query, string? type)
    {
        var prefix = (type ?? "").Trim().ToUpperInvariant();
        if (prefix.Length == 0 || prefix == "ALL") return query;
        return query.Where(u => u.AssignedRole != null
                                && u.AssignedRole.Prefix != null
                                && u.AssignedRole.Prefix.ToUpper() == prefix);
    }

    private static IQueryable<User> ApplyCardStatus(IQueryable<User> query, string? status)
    {
        var key = (status ?? "").Trim();
        if (key.Length == 0 || key.Equals("all", StringComparison.OrdinalIgnoreCase)) return query;
        if (key.Equals("Active", StringComparison.OrdinalIgnoreCase))
        {
            return query.Where(u =>
                (u.Status == "ACTIVE" || u.Status == "Active")
                && (u.OnboardingStage == OnboardingStage.Approved || u.OnboardingStage == OnboardingStage.ReadyToSell));
        }

        if (key.Equals("Pending Review", StringComparison.OrdinalIgnoreCase)
            || key.Equals("Pending Approval", StringComparison.OrdinalIgnoreCase)
            || key.Equals("Pending", StringComparison.OrdinalIgnoreCase))
        {
            return query.Where(u =>
                (u.Status == "ACTIVE" || u.Status == "Active")
                && u.OnboardingStage != OnboardingStage.Approved
                && u.OnboardingStage != OnboardingStage.ReadyToSell);
        }

        if (key.Equals("InActive", StringComparison.OrdinalIgnoreCase)
            || key.Equals("Suspended", StringComparison.OrdinalIgnoreCase)
            || key.Equals("Revoked", StringComparison.OrdinalIgnoreCase))
        {
            return query.Where(u => u.Status != "ACTIVE" && u.Status != "Active");
        }

        return query;
    }

    private static bool IsEligible(string? prefix) =>
        EligiblePrefixes.Contains((prefix ?? "").Trim().ToUpperInvariant());

    private static (string Status, string Tone) CardStatus(string? userStatus, string? stage)
    {
        if (!string.Equals(userStatus, "ACTIVE", StringComparison.OrdinalIgnoreCase)
            && !string.Equals(userStatus, "Active", StringComparison.OrdinalIgnoreCase))
            return ("InActive", "danger");
        if (!IdCardLabels.IdentityVerified(stage))
            return ("Pending Review", "warn");
        return ("Active", "ok");
    }

    private static string DocumentLabel(string? verificationStatus, string? stage)
    {
        var key = (verificationStatus ?? "").Trim().ToLowerInvariant();
        if (key is "approved" or "verified" || IdCardLabels.IdentityVerified(stage)) return "Approved";
        if (key is "rejected") return "Rejected";
        if (key is "resubmission" or "resubmission required" or "correction required" or "resubmit")
            return "Resubmission Required";
        if (key is "submitted" or "pending review" or "under review" or "pending") return "Pending Review";
        return "Not Submitted";
    }

    private string? PublicImageUrl(string? stored)
    {
        if (string.IsNullOrWhiteSpace(stored)) return null;
        var path = stored.Trim().Replace('\\', '/');
        if (path.StartsWith("http://", StringComparison.OrdinalIgnoreCase)
            || path.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
            return path;
        if (_storage.IsEnabled && _storage.IsUnder(path, _storage.ProfilePrefix))
            return _storage.ProfileReadUrl(path);
        var baseUrl = (_app.SiteBaseUrl ?? "").TrimEnd('/');
        return string.IsNullOrWhiteSpace(baseUrl) ? "/" + path.TrimStart('/') : baseUrl + "/" + path.TrimStart('/');
    }

    private static string? Format(DateTime? value) =>
        value is { } d && d.Year >= 2 ? d.ToString("dd MMM yyyy, h:mm tt") : null;

    private static string ActionMessage(string action) => action switch
    {
        "suspend" => "ID card suspended.",
        "revoke" => "ID card revoked.",
        "reissue" => "ID card reissued.",
        "issue" => "ID card issued.",
        _ => "ID card activated.",
    };
}
