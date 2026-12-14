using MiniWebsite.Application.Common;
using MiniWebsite.Application.Portal;
using MiniWebsite.Domain.Common;
using MiniWebsite.Domain.Entities;

namespace MiniWebsite.UnitTests;

public class ReferralRowTests
{
    [Fact]
    public void Paid_profile_row_is_eligible_and_a_rejected_row_stays_rejected()
    {
        var referrer = new User
        {
            Id = 1,
            Email = "partner@example.com",
            FirstName = "Pat",
            Password = "secret",
            AssignedRole = new Role { Prefix = RolePrefixes.FranchisePartner },
        };
        var referred = new User
        {
            Id = 5,
            FirstName = "Asha",
            LastName = "Rao",
            Email = "asha@example.com",
            Password = "secret",
            Phone = "9999900000",
            UserCode = "U5",
            CreatedAt = new DateTime(2026, 1, 2),
            AssignedRole = new Role { Prefix = RolePrefixes.ShareBizzUser },
        };
        var card = new Card
        {
            Id = 8,
            DbCode = "DB4E5T8Y9C",
            CardStatus = "Active",
            ValidityDate = new DateTime(2027, 1, 2),
            FranchiseeEmail = "fr@example.com",
            CreatedAt = new DateTime(2026, 1, 3),
        };
        var paidEarning = new ReferralEarning
        {
            Id = 3,
            ReferredUserId = 5,
            ReferredEmail = "asha@example.com",
            Amount = 1000m,
            Status = "Pending",
            ReferralDate = new DateTime(2026, 2, 1),
            InvoiceId = 4,
            IsCollaboration = "NO",
        };
        var rejected = new ReferralEarning
        {
            Id = 1,
            ReferredEmail = "noone@example.com",
            Amount = 50m,
            Status = "Rejected",
            ReferralDate = new DateTime(2026, 1, 15),
            IsCollaboration = "NO",
        };
        var paidKey = PortalService.ReferredKey.From(5, null);
        var rejectedKey = PortalService.ReferredKey.From(null, "noone@example.com");

        var rows = PortalService.BuildRows(
            referrer,
            [paidKey, rejectedKey],
            new Dictionary<int, User> { [5] = referred },
            new Dictionary<int, Card> { [5] = card },
            new Dictionary<PortalService.ReferredKey, ReferralEarning>
            {
                [paidKey] = paidEarning,
                [rejectedKey] = rejected,
            },
            new Dictionary<int, CardSale> { [8] = new("Success", new DateTime(2026, 2, 2), 500m) },
            new Dictionary<int, (decimal Paid, DateTime? Last)>(),
            new Dictionary<int, List<(int Id, DateTime InvoiceDate)>>
            {
                [5] = [(4, new DateTime(2026, 2, 1))],
            },
            new Dictionary<int, PortalService.ReferralOrderFact>
            {
                [4] = new(4, 5, new DateTime(2026, 2, 1), "Website", "Gold", "Success"),
            },
            new HashSet<int>(),
            [paidEarning, rejected],
            [new PortalService.PartnerInvoicePick(9, "Paid")]);

        var paid = rows.Single(r => r.ReferralId == 3);
        Assert.Equal("Asha Rao", paid.UserName);
        Assert.Equal("CUSTOMER", paid.ReferredRole);
        Assert.Equal("U5", paid.ReferredUserCode);
        Assert.Equal("DB 4E5T8Y9C", paid.DbId);
        Assert.Equal("Success", paid.DPaymentStatus);
        Assert.Equal("Website (Gold)", paid.OrderDescription);
        Assert.Equal("Eligible", paid.CommissionStatus);
        Assert.True(paid.CustomerPaid);
        Assert.Equal("Pending", paid.SbPayoutStatus);
        Assert.Equal(1180m, paid.PayableAmount);
        Assert.Equal(9, paid.PartnerInvoiceId);
        Assert.Equal("Approved", paid.PartnerInvoiceApproval);

        var blocked = rows.Single(r => r.ReferralId == 1);
        Assert.Equal("noone@example.com", blocked.ReferredEmail);
        Assert.Null(blocked.UserName);
        Assert.Equal("", blocked.OrderDescription);
        Assert.Equal("Rejected", blocked.CommissionStatus);
        Assert.False(blocked.CustomerPaid);
        Assert.Equal("Rejected", blocked.SbPayoutStatus);
        Assert.Equal(59m, blocked.PayableAmount);
        Assert.Equal(9, blocked.PartnerInvoiceId);
        Assert.Equal("Approved", blocked.PartnerInvoiceApproval);
    }
}
