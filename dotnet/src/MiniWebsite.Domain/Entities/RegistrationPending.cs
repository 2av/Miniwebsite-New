using MiniWebsite.Domain.Common;

namespace MiniWebsite.Domain.Entities;

/// <summary>Pending registration awaiting OTP (replaces PHP session).</summary>
public class RegistrationPending : BaseEntity
{
    public required string Role { get; set; } // CUSTOMER | FRANCHISEE
    public required string Email { get; set; }
    public required string Phone { get; set; }
    public required string FirstName { get; set; }
    public string LastName { get; set; } = "";
    public string? State { get; set; }
    public string? District { get; set; }
    public required string PasswordHash { get; set; }
    /// <summary>Plain password emailed after OTP. Cleared when the pending row is consumed.</summary>
    public string? IssuedPassword { get; set; }
    public string? ReferrerEmail { get; set; }
    public int? ReferrerUserId { get; set; }
    /// <summary>Field Sales Partner discount code from the registration link, when one was used.</summary>
    public string? OfferCode { get; set; }
    public required string Otp { get; set; }
    public DateTime ExpiresAt { get; set; }
    public bool IsConsumed { get; set; }
}
