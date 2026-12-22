using MiniWebsite.Application.Admin.EmailTemplates;
using MiniWebsite.Application.Common.Interfaces;
using MiniWebsite.Application.Common.Models;
using MiniWebsite.Application.Portal;
using MiniWebsite.Application.Portal.Dtos;
using MiniWebsite.Domain.Common;
using MiniWebsite.Domain.Entities;

namespace MiniWebsite.Application.Admin.Onboarding;

public record ReviewDocumentsRequest(string Decision, string? Remarks);

public record VerificationReviewDetailsDto(
    int UserId,
    string Name,
    string Email,
    string Status,
    string StatusLabel,
    bool CanReview,
    string? PanNumber,
    string? PanFullName,
    string? AddressLine,
    string? Area,
    string? District,
    string? City,
    string? State,
    string? Country,
    string? Pincode,
    string? AccountHolder,
    string? AccountNumber,
    string? IfscCode,
    string? UpiId,
    string? GstNumber,
    bool ElectronicAcceptance,
    string? AgreementVersion,
    string? SubmittedAtDisplay,
    IReadOnlyList<VerificationHistoryItemDto> History);

public record DocumentReviewTypeDto(string Prefix, string Label);

public record DocumentReviewRowDto(
    int UserId,
    string UserCode,
    string Name,
    string Email,
    string? Phone,
    string Type,
    string TypePrefix,
    string DocumentStatus,
    string DocumentStatusTone,
    string? SubmittedAtDisplay,
    string? PanNumber,
    string? PanFullName,
    string? GstNumber);

public record DocumentReviewPageDto(
    IReadOnlyList<DocumentReviewRowDto> Rows,
    int TotalCount,
    int Page,
    int PageSize,
    IReadOnlyList<DocumentReviewTypeDto> Types);

public class DocumentReviewQuery
{
    public int Page { get; set; } = 1;
    public int PageSize { get; set; } = 10;
    public string? Search { get; set; }
    /// <summary><c>not-approved</c> (default), <c>all</c>, or a document status label.</summary>
    public string? Status { get; set; }
    /// <summary>Role prefix, or empty for every type.</summary>
    public string? Type { get; set; }
}

public interface IDocumentReviewService
{
    Task<ApiResult<DocumentReviewPageDto>> ListAsync(DocumentReviewQuery query, CancellationToken ct = default);
    Task<ApiResult<VerificationReviewDetailsDto>> GetAsync(int userId, CancellationToken ct = default);
    Task<ApiResult> ReviewAsync(int userId, string reviewerEmail, ReviewDocumentsRequest request, CancellationToken ct = default);
}

public class DocumentReviewService : IDocumentReviewService
{
    private static readonly string[] ApprovedStatuses = ["approved", "verified"];
    private static readonly string[] SubmittedStatuses = ["submitted", "pending review"];
    private static readonly string[] UnderReviewStatuses = ["under review"];
    private static readonly string[] CorrectionStatuses = ["resubmission", "resubmission required", "resubmit", "correction required"];
    private static readonly string[] RejectedStatuses = ["rejected"];

    private readonly IApplicationDbContext _db;
    private readonly ILibraryEmailSender _mail;
    private readonly IObjectStorage _storage;

    public DocumentReviewService(IApplicationDbContext db, ILibraryEmailSender mail, IObjectStorage storage)
    {
        _db = db;
        _mail = mail;
        _storage = storage;
    }

    public async Task<ApiResult<DocumentReviewPageDto>> ListAsync(DocumentReviewQuery query, CancellationToken ct = default)
    {
        query.Page = query.Page < 1 ? 1 : query.Page;
        query.PageSize = query.PageSize is < 1 or > 100 ? 10 : query.PageSize;

        try
        {
            var users = _db.Users.AsNoTracking()
                .Where(u => u.AssignedRole == null || u.AssignedRole.Prefix != RolePrefixes.Administrator);
            users = ApplySearch(users, query.Search);
            users = ApplyType(users, query.Type);
            users = ApplyStatus(users, query.Status);

            var total = await users.CountAsync(ct);
            var page = await users
                .OrderByDescending(u => _db.FranchiseVerifications
                    .Where(v => v.UserId == u.Id)
                    .Max(v => (DateTime?)v.SubmittedAt))
                .ThenByDescending(u => u.Id)
                .Skip((query.Page - 1) * query.PageSize)
                .Take(query.PageSize)
                .Select(u => new
                {
                    u.Id,
                    u.UserCode,
                    u.FirstName,
                    u.LastName,
                    u.Email,
                    u.Phone,
                    Type = u.AssignedRole != null ? u.AssignedRole.RoleName : "",
                    Prefix = u.AssignedRole != null ? u.AssignedRole.Prefix : "",
                    GstNumber = u.Address.Gst,
                })
                .ToListAsync(ct);

            var ids = page.Select(u => u.Id).ToList();
            var verifications = ids.Count == 0
                ? []
                : await _db.FranchiseVerifications.AsNoTracking()
                    .Where(v => ids.Contains(v.UserId))
                    .Select(v => new { v.UserId, v.Status, v.SubmittedAt, v.PanNumber, v.PanFullName })
                    .ToListAsync(ct);
            var verificationByUser = verifications
                .GroupBy(v => v.UserId)
                .ToDictionary(g => g.Key, g => g.OrderByDescending(v => v.SubmittedAt).First());

            var roles = await _db.Roles.AsNoTracking()
                .Where(r => r.Prefix != null && r.Prefix != RolePrefixes.Administrator)
                .OrderBy(r => r.RoleName)
                .Select(r => new { r.Prefix, r.RoleName })
                .ToListAsync(ct);
            var types = roles
                .GroupBy(r => (r.Prefix ?? "").Trim().ToUpperInvariant())
                .Where(g => g.Key.Length > 0)
                .Select(g => new DocumentReviewTypeDto(g.Key, g.First().RoleName))
                .ToList();

            var rows = page.Select(u =>
            {
                verificationByUser.TryGetValue(u.Id, out var verification);
                var (label, tone) = MapDocumentStatus(verification?.Status);
                var submitted = VerificationHistory.Format(verification?.SubmittedAt);
                return new DocumentReviewRowDto(
                    u.Id,
                    UserCodeGenerator.FormatDisplay(u.UserCode),
                    $"{u.FirstName} {u.LastName}".Trim(),
                    u.Email,
                    u.Phone,
                    string.IsNullOrWhiteSpace(u.Type) ? "SB User" : u.Type,
                    (u.Prefix ?? "").Trim().ToUpperInvariant(),
                    label,
                    tone,
                    string.IsNullOrWhiteSpace(submitted) ? null : submitted,
                    verification?.PanNumber,
                    verification?.PanFullName,
                    u.GstNumber);
            }).ToList();

            return ApiResult<DocumentReviewPageDto>.Ok(new DocumentReviewPageDto(
                rows, total, query.Page, query.PageSize, types));
        }
        catch (Exception ex)
        {
            return ApiResult<DocumentReviewPageDto>.Fail("Unable to load document reviews: " + ex.Message);
        }
    }

    public async Task<ApiResult<VerificationReviewDetailsDto>> GetAsync(int userId, CancellationToken ct = default)
    {
        var user = await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user == null) return ApiResult<VerificationReviewDetailsDto>.Fail("User not found.");

        var row = await _db.FranchiseVerifications.AsNoTracking()
            .Where(v => v.UserId == user.Id)
            .OrderByDescending(v => v.Id)
            .FirstOrDefaultAsync(ct);
        var bank = await _db.UserBankDetails.AsNoTracking().FirstOrDefaultAsync(b => b.UserId == user.Id, ct);
        var events = await _db.VerificationReviewEvents.AsNoTracking()
            .Where(e => e.UserId == user.Id)
            .ToListAsync(ct);

        var status = string.IsNullOrWhiteSpace(row?.Status) ? "pending" : row!.Status.Trim();
        var submitted = HasSubmission(row);
        var history = VerificationHistory.Build(
            events, row?.SubmittedAt, row?.ReviewedAt, status, row?.AdminRemarks, row?.ReviewedBy, AttachmentUrl);

        return ApiResult<VerificationReviewDetailsDto>.Ok(new VerificationReviewDetailsDto(
            user.Id,
            user.FullName,
            user.Email,
            status,
            StatusLabel(status, submitted),
            submitted,
            row?.PanNumber,
            row?.PanFullName,
            user.Address.AddressLine,
            user.Address.Address2,
            user.Address.District,
            user.Address.City,
            user.Address.State,
            string.IsNullOrWhiteSpace(user.Address.Country) ? "India" : user.Address.Country,
            user.Address.Pincode,
            bank?.AccountHolderName,
            bank?.AccountNumber,
            bank?.IfscCode,
            bank?.UpiId,
            user.Address.Gst,
            history.Any(m => m.Kind == "submitted") || row?.AcceptedAt != null,
            row?.AgreementVersion,
            VerificationHistory.Format(row?.SubmittedAt),
            history));
    }

    public async Task<ApiResult> ReviewAsync(
        int userId, string reviewerEmail, ReviewDocumentsRequest request, CancellationToken ct = default)
    {
        var decision = NormalizeDecision(request.Decision);
        if (decision.Length == 0)
            return ApiResult.Fail("Choose Approve or Resubmission.");

        var comment = (request.Remarks ?? "").Trim();
        if (comment.Length > 2000)
            return ApiResult.Fail("Comment is too long.");
        if (decision == "resubmission" && comment.Length < 3)
            return ApiResult.Fail("A comment is required for resubmission.");

        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user == null) return ApiResult.Fail("User not found.");

        var row = await _db.FranchiseVerifications.FirstOrDefaultAsync(v => v.UserId == user.Id, ct);
        if (!HasSubmission(row) || row == null)
            return ApiResult.Fail("This user has not submitted verification details yet.");

        var events = await _db.VerificationReviewEvents
            .Where(e => e.UserId == user.Id)
            .ToListAsync(ct);
        var latest = events
            .OrderBy(e => e.CreatedAt ?? DateTime.MinValue)
            .ThenBy(e => e.Id)
            .LastOrDefault();
        var latestKind = (latest?.Kind ?? "").Trim().ToLowerInvariant();
        var editing = latestKind is "approved" or "rejected" or "resubmission" or "resubmission required" or "correction required";

        var now = AppClock.Now;
        var reviewer = string.IsNullOrWhiteSpace(reviewerEmail) ? "SB team" : reviewerEmail.Trim();
        var storedComment = comment.Length == 0 ? null : comment;
        var previous = latestKind is "approved" or "verified" ? "approved" : latestKind is "resubmission" or "resubmission required" or "correction required" ? "resubmission" : "";

        if (editing)
        {
            latest!.Kind = decision;
            latest.Comment = storedComment;
            latest.ActorEmail = reviewer;
            latest.ActorName = reviewer;
        }
        else
        {
            _db.VerificationReviewEvents.Add(new VerificationReviewEvent
            {
                UserId = user.Id,
                Kind = decision,
                Comment = storedComment,
                ActorEmail = reviewer,
                ActorName = reviewer,
                CreatedAt = now,
            });
        }

        row.Status = decision;
        row.AdminRemarks = storedComment;
        row.ReviewedBy = reviewer;
        row.UpdatedAt = now;
        if (!editing || !string.Equals(previous, decision, StringComparison.Ordinal))
        {
            row.ReviewedAt = now;
            OnboardingAccess.ApplyDocumentDecision(user, DecisionLabel(decision), now);
        }

        await _db.SaveChangesAsync(ct);
        await NotifyDocumentDecisionAsync(user, row, DecisionLabel(decision), now, ct);
        return ApiResult.Ok(editing
            ? "The updated review was emailed to the user."
            : "Verification updated to " + DecisionLabel(decision) + ".");
    }

    private IQueryable<User> ApplySearch(IQueryable<User> query, string? search)
    {
        var term = (search ?? "").Trim();
        if (term.Length == 0) return query;
        var compact = term.Replace(" ", "");
        return query.Where(u =>
            u.Email.Contains(term)
            || (u.FirstName + " " + u.LastName).Contains(term)
            || u.UserCode.Contains(compact)
            || (u.Phone != null && u.Phone.Contains(term))
            || (u.Address.Gst != null && u.Address.Gst.Contains(term))
            || _db.FranchiseVerifications.Any(v => v.UserId == u.Id && v.PanNumber != null && v.PanNumber.Contains(term)));
    }

    private static IQueryable<User> ApplyType(IQueryable<User> query, string? type)
    {
        var prefix = (type ?? "").Trim().ToUpperInvariant();
        if (prefix.Length == 0 || prefix == "ALL") return query;
        return query.Where(u => u.AssignedRole != null
            && u.AssignedRole.Prefix != null
            && u.AssignedRole.Prefix.ToUpper() == prefix);
    }

    private IQueryable<User> ApplyStatus(IQueryable<User> query, string? status)
    {
        var key = (status ?? "").Trim().ToLowerInvariant();
        if (key is "all") return query;
        if (key is "" or "not-approved" or "not approved")
        {
            return query.Where(u => _db.FranchiseVerifications.Any(v =>
                v.UserId == u.Id && v.Status != null && (
                    SubmittedStatuses.Contains(v.Status.ToLower())
                    || UnderReviewStatuses.Contains(v.Status.ToLower())
                    || CorrectionStatuses.Contains(v.Status.ToLower())
                    || RejectedStatuses.Contains(v.Status.ToLower()))));
        }

        if (key is "not submitted")
        {
            return query.Where(u => !_db.FranchiseVerifications.Any(v =>
                v.UserId == u.Id && v.Status != null && (
                    SubmittedStatuses.Contains(v.Status.ToLower())
                    || UnderReviewStatuses.Contains(v.Status.ToLower())
                    || ApprovedStatuses.Contains(v.Status.ToLower())
                    || CorrectionStatuses.Contains(v.Status.ToLower())
                    || RejectedStatuses.Contains(v.Status.ToLower()))));
        }

        var stored = key switch
        {
            "submitted for verification" => SubmittedStatuses,
            "under review" => UnderReviewStatuses,
            "approved" => ApprovedStatuses,
            "correction required" => CorrectionStatuses,
            "rejected" => RejectedStatuses,
            _ => null,
        };
        if (stored == null) return query;
        return query.Where(u => _db.FranchiseVerifications.Any(v =>
            v.UserId == u.Id && v.Status != null && stored.Contains(v.Status.ToLower())));
    }

    private static (string Label, string Tone) MapDocumentStatus(string? status) 
    {
        var label = (status ?? "").Trim().ToLowerInvariant() switch
        {
            "submitted" or "pending review" => "Submitted for Verification",
            "under review" => "Under Review",
            "approved" or "verified" => "Approved",
            "resubmission" or "resubmission required" or "resubmit" or "correction required" => "Correction Required",
            "rejected" => "Rejected",
            _ => "Not Submitted",
        };
        var tone = label switch
        {
            "Approved" => "ok",
            "Rejected" => "danger",
            "Submitted for Verification" or "Under Review" or "Correction Required" => "warn",
            _ => "neutral",
        };
        return (label, tone);
    }

    private static bool HasSubmission(FranchiseVerification? row) =>
        row != null
        && (!string.Equals(row.Status, "pending", StringComparison.OrdinalIgnoreCase)
            || row.SubmittedAt != null
            || !string.IsNullOrWhiteSpace(row.PanNumber));

    private static string NormalizeDecision(string? decision)
    {
        var key = (decision ?? "").Trim().ToLowerInvariant();
        return key switch
        {
            "approved" => "approved",
            "resubmission" or "resubmission required" or "correction required" => "resubmission",
            _ => "",
        };
    }

    private static string DecisionLabel(string decision) => decision switch
    {
        "approved" => "Approved",
        "rejected" => "Rejected",
        _ => "Resubmission",
    };

    private static string StatusLabel(string status, bool submitted)
    {
        if (!submitted) return "Not Submitted";
        return status.Trim().ToLowerInvariant() switch
        {
            "submitted" or "pending review" => "Submitted for Verification",
            "under review" => "Under Review",
            "approved" or "verified" => "Approved",
            "resubmission" or "resubmission required" or "correction required" => "Correction Required",
            "rejected" => "Rejected",
            _ => "Submitted for Verification",
        };
    }

    private async Task NotifyDocumentDecisionAsync(
        User user, FranchiseVerification row, string decision, DateTime now, CancellationToken ct)
    {
        var firstName = string.IsNullOrWhiteSpace(user.FirstName) ? "there" : user.FirstName;
        var link = _mail.Page("verification");
        if (decision.Equals("Approved", StringComparison.OrdinalIgnoreCase))
        {
            await _mail.TrySendAsync(EmailLibraryCatalog.DocumentsVerified, user.Email, new Dictionary<string, string?>
            {
                ["first_name"] = firstName,
                ["approval_date"] = EmailLibraryMessages.Date(now),
                ["dashboard_link"] = link,
            }, ct: ct);
            return;
        }

        if (!decision.Equals("Resubmission", StringComparison.OrdinalIgnoreCase)
            && !decision.Equals("Resubmission Required", StringComparison.OrdinalIgnoreCase)
            && !decision.Equals("Correction Required", StringComparison.OrdinalIgnoreCase))
            return;

        var remarks = string.IsNullOrWhiteSpace(row.AdminRemarks)
            ? "The submitted information needs correction before verification can be completed."
            : row.AdminRemarks;
        await _mail.TrySendAsync(EmailLibraryCatalog.DocumentResubmission, user.Email, new Dictionary<string, string?>
        {
            ["first_name"] = firstName,
            ["document_name"] = "Submitted verification details",
            ["reason"] = remarks,
            ["required_correction"] = remarks,
            ["dashboard_link"] = link,
        }, ct: ct);
    }

    private string? AttachmentUrl(string? path)
    {
        if (string.IsNullOrWhiteSpace(path)) return null;
        var stored = path.Trim();
        return _storage.PublicUrl(stored) ?? _storage.VerificationReadUrl(stored);
    }
}
