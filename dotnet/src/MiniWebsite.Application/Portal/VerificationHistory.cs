using System.Globalization;
using MiniWebsite.Application.Portal.Dtos;
using MiniWebsite.Domain.Entities;

namespace MiniWebsite.Application.Portal;

public static class VerificationHistory
{
    public static IReadOnlyList<VerificationHistoryItemDto> Build(
        IEnumerable<VerificationReviewEvent> events,
        DateTime? submittedAt,
        DateTime? reviewedAt,
        string? status,
        string? adminRemarks,
        string? reviewedBy,
        Func<string?, string?>? attachmentUrl = null)
    {
        var messages = events
            .OrderBy(e => e.CreatedAt ?? DateTime.MinValue)
            .ThenBy(e => e.Id)
            .Select(row => Map(row, attachmentUrl))
            .ToList();

        if (messages.All(m => m.Kind != "submitted") && submittedAt is { Year: > 1 } submitted)
        {
            messages.Insert(0, new VerificationHistoryItemDto(
                "submitted",
                "Submitted for verification",
                null,
                null,
                Format(submitted),
                false));
        }

        var key = (status ?? "").Trim().ToLowerInvariant();
        var reviewed = key is "approved" or "verified" or "rejected" or "resubmission" or "resubmission required" or "correction required";
        if (reviewed && messages.All(m => !m.FromAdmin) && reviewedAt is { Year: > 1 } at)
        {
            var kind = key is "approved" or "verified" ? "approved" : key == "rejected" ? "rejected" : "resubmission";
            messages.Add(new VerificationHistoryItemDto(
                kind,
                LabelFor(kind),
                string.IsNullOrWhiteSpace(adminRemarks) ? null : adminRemarks.Trim(),
                string.IsNullOrWhiteSpace(reviewedBy) ? "ShareBizz team" : reviewedBy.Trim(),
                Format(at),
                true));
        }

        return messages;
    }

    public static VerificationHistoryItemDto Map(VerificationReviewEvent row, Func<string?, string?>? attachmentUrl = null)
    {
        var kind = (row.Kind ?? "").Trim().ToLowerInvariant();
        var actor = string.IsNullOrWhiteSpace(row.ActorName) ? row.ActorEmail : row.ActorName.Trim();
        var path = string.IsNullOrWhiteSpace(row.AttachmentPath) ? null : row.AttachmentPath.Trim();
        return new VerificationHistoryItemDto(
            kind,
            LabelFor(kind),
            string.IsNullOrWhiteSpace(row.Comment) ? null : row.Comment.Trim(),
            string.IsNullOrWhiteSpace(actor) ? null : actor,
            Format(row.CreatedAt),
            kind is "approved" or "rejected" or "resubmission",
            path == null ? null : attachmentUrl?.Invoke(path) ?? path,
            string.IsNullOrWhiteSpace(row.AttachmentName) ? null : row.AttachmentName.Trim());
    }

    public static string LabelFor(string kind) => kind switch
    {
        "approved" => "Approved",
        "rejected" => "Rejected",
        "resubmission" => "Asked for resubmission",
        "submitted" => "Submitted for verification",
        "comment" => "Comment",
        _ => "Update",
    };

    public static string Format(DateTime? value)
    {
        if (value is not { Year: > 1 } at) return "";
        return at.ToString("dd MMM yyyy HH:mm", CultureInfo.InvariantCulture);
    }
}
