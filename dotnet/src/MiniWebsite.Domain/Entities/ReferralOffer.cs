namespace MiniWebsite.Domain.Entities;

/// <summary>
/// A discount a Field Sales Partner attaches to a registration link.
/// The amount is taken from that partner's commission on the sale.
/// </summary>
public class ReferralOffer
{
    public int Id { get; set; }
    public string Code { get; set; } = "";
    public int ReferrerUserId { get; set; }
    public User? ReferrerUser { get; set; }
    /// <summary>Rupees off the plan price before GST. Cannot exceed the partner's eligible commission.</summary>
    public decimal DiscountAmount { get; set; }
    /// <summary>When set, only this email address can register with the offer.</summary>
    public string? RecipientEmail { get; set; }
    public DateTime CreatedAt { get; set; }
}
