using MiniWebsite.Application.Portal;
using MiniWebsite.Domain.Common;
using MiniWebsite.Domain.Entities;

namespace MiniWebsite.UnitTests;

public class ReferralCustomerStoreTests
{
    [Fact]
    public void Customer_owner_invite_uses_an_allowed_customer_status()
    {
        var owner = Owner(RolePrefixes.ShareBizzUser);
        Assert.Equal("Profile Shared", ReferralCustomerStore.InviteStatus(owner));
        Assert.Equal("Deal Done", ReferralCustomerStore.RegisteredStatus(owner));
    }

    [Fact]
    public void Franchise_owner_invite_uses_an_allowed_team_status()
    {
        var owner = Owner(RolePrefixes.FranchisePartner);
        Assert.Equal("Interested", ReferralCustomerStore.InviteStatus(owner));
        Assert.Equal("Joined", ReferralCustomerStore.RegisteredStatus(owner));
    }

    private static User Owner(string prefix) => new()
    {
        Email = "owner@example.com",
        FirstName = "Owner",
        Password = "secret",
        AssignedRole = new Role { Prefix = prefix },
    };
}
