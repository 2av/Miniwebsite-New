using MiniWebsite.Application.Common.Interfaces;
using MiniWebsite.Domain.Common;
using MiniWebsite.Domain.Entities;
using MiniWebsite.Domain.Enums;

namespace MiniWebsite.Application.Portal;

/// <summary>Customers created from a ShareBizz referral invitation or a completed referral registration.</summary>
public static class ReferralCustomerStore
{
    public const string Source = "ShareBizz Referral";

    public static async Task EnsureAsync(
        IApplicationDbContext db,
        User owner,
        string email,
        string? name,
        string? phone,
        CancellationToken ct)
    {
        email = (email ?? "").Trim().ToLowerInvariant();
        if (email.Length == 0 || !email.Contains('@')) return;

        var role = OwnerRole(owner);
        var row = await db.Customers.FirstOrDefaultAsync(c =>
            c.OwnerUserId == owner.Id
            && c.OwnerRole == role
            && c.Source == Source
            && c.EmailId != null
            && c.EmailId.ToLower() == email, ct);

        var digits = new string((phone ?? "").Where(char.IsDigit).ToArray());
        if (digits.Length > 12) digits = digits[..12];
        var knownName = !string.IsNullOrWhiteSpace(name);

        if (row == null)
        {
            db.Customers.Add(new Customer
            {
                OwnerUserId = owner.Id,
                OwnerRole = role,
                CustomerName = knownName ? name!.Trim() : email,
                PhoneNumber = digits,
                EmailId = email,
                Source = Source,
                Status = knownName ? RegisteredStatus(owner) : InviteStatus(owner),
                LabelTag = "Referral",
                CreatedAt = AppClock.Now,
                UpdatedAt = AppClock.Now,
            });
        }
        else if (knownName || digits.Length > 0)
        {
            if (knownName)
            {
                row.CustomerName = name!.Trim();
                row.Status = RegisteredStatus(owner);
            }
            if (digits.Length > 0) row.PhoneNumber = digits;
            row.UpdatedAt = AppClock.Now;
        }

        await db.SaveChangesAsync(ct);
    }

    /// <summary>Adds referral customers for people who already registered through this user's link.</summary>
    public static async Task SyncRegisteredAsync(IApplicationDbContext db, User owner, CancellationToken ct)
    {
        var earnings = await db.ReferralEarnings.AsNoTracking()
            .Where(e => e.ReferrerUserId == owner.Id && e.ReferredEmail != "")
            .Select(e => new { e.ReferredEmail, e.ReferredUserId })
            .ToListAsync(ct);
        if (earnings.Count == 0) return;

        var ids = earnings.Where(e => e.ReferredUserId != null).Select(e => e.ReferredUserId!.Value).Distinct().ToList();
        var people = ids.Count == 0
            ? []
            : await db.Users.AsNoTracking()
                .Where(u => ids.Contains(u.Id))
                .Select(u => new { u.Id, u.FirstName, u.LastName, u.Phone, u.Email })
                .ToListAsync(ct);

        foreach (var earning in earnings.GroupBy(e => e.ReferredEmail.Trim().ToLowerInvariant()).Select(g => g.First()))
        {
            var person = people.FirstOrDefault(p => p.Id == earning.ReferredUserId);
            var name = person == null ? null : $"{person.FirstName} {person.LastName}".Trim();
            await EnsureAsync(db, owner, person?.Email ?? earning.ReferredEmail, name, person?.Phone, ct);
        }
    }

    /// <summary>Must match <c>CK_customers_Status</c> and the Customer Manager status list for this owner.</summary>
    public static string InviteStatus(User owner) =>
        owner.LoginRole == UserRole.Customer ? "Profile Shared" : "Interested";

    public static string RegisteredStatus(User owner) =>
        owner.LoginRole == UserRole.Customer ? "Deal Done" : "Joined";

    private static string OwnerRole(User owner) => owner.LoginRole switch
    {
        UserRole.Customer => "CUSTOMER",
        UserRole.Franchisee => "FRANCHISEE",
        UserRole.Team => "TEAM",
        UserRole.Admin => "ADMIN",
        _ => "CUSTOMER",
    };
}
