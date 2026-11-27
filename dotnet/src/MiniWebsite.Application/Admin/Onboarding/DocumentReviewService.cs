using Microsoft.EntityFrameworkCore;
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

public interface IDocumentReviewService
{
    Task<ApiResult<VerificationReviewDetailsDto>> GetAsync(int userId, CancellationToken ct = default);
    Task<ApiResult> ReviewAsync(int userId, string reviewerEmail, ReviewDocumentsRequest request, CancellationToken ct = default);
}

public class DocumentReviewService : IDocumentReviewService
{
    private readonly IApplicationDbContext _db;
    private readonly ILibraryEmailSender _mail;

    public DocumentReviewService(IApplicationDbContext db, ILibraryEmailSender mail)
    {
        _db = db;
        _mail = mail;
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
        var history = VerificationHistory.Build(events, row?.SubmittedAt, row?.ReviewedAt, status, row?.AdminRemarks, row?.ReviewedBy);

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
            return ApiResult.Fail("Choose Approved, Resubmission, or Rejected.");

        var comment = (request.Remarks ?? "").Trim();
        if (comment.Length > 2000)
            return ApiResult.Fail("Comment is too long.");
        if (decision is "rejected" or "resubmission" && comment.Length < 3)
            return ApiResult.Fail("Add a comment explaining this decision.");

        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user == null) return ApiResult.Fail("User not found.");

        var row = await _db.FranchiseVerifications.FirstOrDefaultAsync(v => v.UserId == user.Id, ct);
        if (!HasSubmission(row) || row == null)
            return ApiResult.Fail("This user has not submitted verification details yet.");

        var now = AppClock.Now;
        row.Status = decision;
        row.AdminRemarks = comment.Length == 0 ? null : comment;
        row.ReviewedAt = now;
        row.ReviewedBy = string.IsNullOrWhiteSpace(reviewerEmail) ? "SB team" : reviewerEmail.Trim();
        row.UpdatedAt = now;
        _db.VerificationReviewEvents.Add(new VerificationReviewEvent
        {
            UserId = user.Id,
            Kind = decision,
            Comment = comment.Length == 0 ? null : comment,
            ActorEmail = row.ReviewedBy,
            ActorName = row.ReviewedBy,
            CreatedAt = now,
        });
        OnboardingAccess.ApplyDocumentDecision(user, DecisionLabel(decision), now);
        await _db.SaveChangesAsync(ct);
        await NotifyDocumentDecisionAsync(user, row, DecisionLabel(decision), now, ct);
        return ApiResult.Ok("Verification updated to " + DecisionLabel(decision) + ".");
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
            "rejected" => "rejected",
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
                ["reference_id"] = row.Id.ToString(System.Globalization.CultureInfo.InvariantCulture),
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
            ["reference_id"] = row.Id.ToString(System.Globalization.CultureInfo.InvariantCulture),
        }, ct: ct);
    }
}
