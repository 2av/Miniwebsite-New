using MiniWebsite.Application.Registration;
using MiniWebsite.Domain.Common;

namespace MiniWebsite.UnitTests;

public class ReferralInviteProductsTests
{
    [Theory]
    [InlineData(RolePrefixes.ShareBizzUser)]
    [InlineData(RolePrefixes.FranchisePartner)]
    [InlineData(RolePrefixes.PrintShopPartner)]
    [InlineData(RolePrefixes.DigitalMarketingPartner)]
    [InlineData(RolePrefixes.SocialMediaPartner)]
    [InlineData(RolePrefixes.FieldSalesPartner)]
    public void Partners_and_sbu_can_refer_db_profile_and_franchise(string prefix)
    {
        var products = ReferralInviteProducts.ForPrefix(prefix);
        Assert.Equal(
            [ReferralInviteProducts.DbProfile, ReferralInviteProducts.Franchise],
            products.Select(item => item.Id));
        Assert.Null(ReferralInviteProducts.Resolve(prefix, ReferralInviteProducts.PrintShop));
    }

    [Fact]
    public void Field_sales_team_can_also_refer_print_shop_partner()
    {
        var products = ReferralInviteProducts.ForPrefix(RolePrefixes.FieldSalesTeam);
        Assert.Equal(
            [ReferralInviteProducts.DbProfile, ReferralInviteProducts.Franchise, ReferralInviteProducts.PrintShop],
            products.Select(item => item.Id));
        Assert.Equal("/registration/print-shop", ReferralInviteProducts.Resolve(RolePrefixes.FieldSalesTeam, "print-shop")?.Path);
    }
}
