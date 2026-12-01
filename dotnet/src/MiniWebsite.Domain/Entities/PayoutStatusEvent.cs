namespace MiniWebsite.Domain.Entities;

/// <summary>
/// One status change on a partner payout. Stores when it happened, who did it, and why.
/// Bank account numbers are not stored here.
/// </summary>
public class PayoutStatusEvent
{
    public int Id { get; set; }
    public int InvoiceId { get; set; }
    public Invoice Invoice { get; set; } = null!;
    public string Status { get; set; } = "";
    public string? Reason { get; set; }
    public int? ActorUserId { get; set; }
    public User? Actor { get; set; }
    public string ActorName { get; set; } = "System";
    public DateTime CreatedAt { get; set; }
}
