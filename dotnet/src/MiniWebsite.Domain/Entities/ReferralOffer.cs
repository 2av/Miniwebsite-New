namespace MiniWebsite.Domain.Entities;

/// <summary>
/// A discount a partner attaches to a registration link.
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
    /// <summary>DB Profile discount for the 1-year plan. Zero on legacy rows falls back to <see cref="DiscountAmount"/>.</summary>
    public decimal DiscountYear1 { get; set; }
    /// <summary>DB Profile discount for the 2-year plan.</summary>
    public decimal DiscountYear2 { get; set; }
    /// <summary>DB Profile discount for the 3-year plan.</summary>
    public decimal DiscountYear3 { get; set; }
    /// <summary>When set, only this email address can register with the offer.</summary>
    public string? RecipientEmail { get; set; }
    /// <summary>DB Profile or Franchise. Empty legacy rows are treated as DB Profile.</summary>
    public string PlanCategory { get; set; } = "DB Profile";
    public DateTime CreatedAt { get; set; }
}
