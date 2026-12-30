using MiniWebsite.Application.Portal;
using MiniWebsite.Domain.Common;

namespace MiniWebsite.UnitTests;

public class PortalMenuTests
{
    [Fact]
    public void ShareBizzUser_matches_assigned_menu()
    {
        Assert.Equal(
            [PortalMenu.Dashboard, PortalMenu.TaxInvoice, PortalMenu.Verification, PortalMenu.Referral, PortalMenu.Customers, PortalMenu.Appointments, PortalMenu.Marketing],
            PortalMenu.FeaturesFor(RolePrefixes.ShareBizzUser));
    }

    [Fact]
    public void ProfileUser_is_dashboard_only_until_confirmed()
    {
        Assert.Equal([PortalMenu.Dashboard, PortalMenu.Appointments], PortalMenu.FeaturesFor(RolePrefixes.ShareBizzProfileUser));
        Assert.False(PortalMenu.Allows(RolePrefixes.ShareBizzProfileUser, PortalMenu.Referral));
        Assert.False(PortalMenu.Allows(RolePrefixes.ShareBizzProfileUser, PortalMenu.IdCard));
        Assert.True(PortalMenu.Allows(RolePrefixes.ShareBizzProfileUser, PortalMenu.Appointments));
    }

    [Theory]
    [InlineData(RolePrefixes.FranchisePartner)]
    [InlineData(RolePrefixes.FieldSalesPartner)]
    public void Franchise_and_field_sales_partners_see_the_id_card_menu(string prefix)
    {
        Assert.Equal(
            [PortalMenu.Dashboard, PortalMenu.TaxInvoice, PortalMenu.Verification, PortalMenu.Referral, PortalMenu.Customers, PortalMenu.Appointments, PortalMenu.IdCard, PortalMenu.Marketing],
            PortalMenu.FeaturesFor(prefix));
        Assert.True(PortalMenu.Allows(prefix, PortalMenu.IdCard));
        Assert.False(PortalMenu.IsSalesDetails(prefix));
    }

    [Theory]
    [InlineData(RolePrefixes.DigitalMarketingPartner)]
    [InlineData(RolePrefixes.PrintShopPartner)]
    [InlineData(RolePrefixes.SocialMediaPartner)]
    public void Digital_print_and_social_partners_do_not_see_the_id_card_menu(string prefix)
    {
        Assert.Equal(
            [PortalMenu.Dashboard, PortalMenu.TaxInvoice, PortalMenu.Verification, PortalMenu.Referral, PortalMenu.Customers, PortalMenu.Appointments, PortalMenu.Marketing],
            PortalMenu.FeaturesFor(prefix));
        Assert.False(PortalMenu.Allows(prefix, PortalMenu.IdCard));
        Assert.False(PortalMenu.IsSalesDetails(prefix));
    }

    [Fact]
    public void FieldSalesTeam_sees_sales_details_with_verification_and_without_referral()
    {
        Assert.Equal(
            [PortalMenu.Dashboard, PortalMenu.Verification, PortalMenu.Sales, PortalMenu.Customers, PortalMenu.Appointments, PortalMenu.IdCard, PortalMenu.Marketing],
            PortalMenu.FeaturesFor(RolePrefixes.FieldSalesTeam));
        Assert.True(PortalMenu.IsSalesDetails(RolePrefixes.FieldSalesTeam));
        Assert.True(PortalMenu.AllowsReferralArea(RolePrefixes.FieldSalesTeam));
        Assert.True(PortalMenu.Allows(RolePrefixes.FieldSalesTeam, PortalMenu.Verification));
        Assert.False(PortalMenu.Allows(RolePrefixes.FieldSalesTeam, PortalMenu.Referral));
    }

    [Fact]
    public void ShareBizzUser_cannot_open_id_card()
    {
        Assert.False(PortalMenu.Allows(RolePrefixes.ShareBizzUser, PortalMenu.IdCard));
        Assert.True(PortalMenu.AllowsReferralArea(RolePrefixes.ShareBizzUser));
    }

    [Fact]
    public void Unknown_prefix_has_no_menu()
    {
        Assert.Empty(PortalMenu.FeaturesFor("ADM"));
        Assert.False(PortalMenu.Allows((string?)null, PortalMenu.Dashboard));
    }
}
