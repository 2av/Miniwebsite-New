namespace MiniWebsite.Domain.Entities;

/// <summary>One message in a user's verification thread: a submission or an admin decision.</summary>
public class VerificationReviewEvent
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public User User { get; set; } = null!;
    /// <summary>submitted, approved, rejected, or resubmission.</summary>
    public string Kind { get; set; } = "";
    public string? Comment { get; set; }
    public string? ActorEmail { get; set; }
    public string? ActorName { get; set; }
    /// <summary>Optional file sent with a user comment. Stores the object key, not a public URL.</summary>
    public string? AttachmentPath { get; set; }
    public string? AttachmentName { get; set; }
    public DateTime? CreatedAt { get; set; }
}
