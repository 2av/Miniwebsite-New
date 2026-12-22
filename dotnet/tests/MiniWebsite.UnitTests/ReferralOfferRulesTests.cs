using MiniWebsite.Application.Portal;
using MiniWebsite.Application.Registration;
using MiniWebsite.Domain.Common;
using MiniWebsite.Domain.Entities;

namespace MiniWebsite.UnitTests;

public class ReferralOfferRulesTests
{
    [Theory]
    [InlineData(null, PlanCommissionValues.CategoryDbProfile)]
    [InlineData(ReferralInviteProducts.DbProfile, PlanCommissionValues.CategoryDbProfile)]
    [InlineData(ReferralInviteProducts.Franchise, PlanCommissionValues.CategoryFranchise)]
    public void Discount_limit_uses_the_plan_category_for_the_registration_type(string? registrationType, string category)
    {
        Assert.Equal(category, ReferralOfferService.CategoryFor(registrationType));
    }

    [Theory]
    [InlineData(null, PlanCommissionValues.CategoryDbProfile)]
    [InlineData("", PlanCommissionValues.CategoryDbProfile)]
    [InlineData("DB Profile", PlanCommissionValues.CategoryDbProfile)]
    [InlineData("Franchise", PlanCommissionValues.CategoryFranchise)]
    public void Legacy_offers_without_a_category_stay_on_db_profile(string? stored, string category)
    {
        Assert.Equal(category, ReferralOfferService.NormalizeCategory(stored));
    }

    [Theory]
    [InlineData(12, 1)]
    [InlineData(24, 2)]
    [InlineData(36, 3)]
    public void Db_profile_plan_years_follow_validity_months(int months, int years)
    {
        Assert.Equal(years, ReferralOfferService.PlanYears(months));
    }

    [Fact]
    public void Paid_db_profile_plan_uses_the_discount_set_for_that_year()
    {
        var offer = new ReferralOffer
        {
            PlanCategory = PlanCommissionValues.CategoryDbProfile,
            DiscountAmount = 100,
            DiscountYear1 = 100,
            DiscountYear2 = 200,
            DiscountYear3 = 300,
        };
        Assert.Equal(100, ReferralOfferService.DiscountForPlan(offer, 12));
        Assert.Equal(200, ReferralOfferService.DiscountForPlan(offer, 24));
        Assert.Equal(300, ReferralOfferService.DiscountForPlan(offer, 36));
    }

    [Fact]
    public void Encrypted_offer_token_cannot_be_edited()
    {
        const string key = "unit-test-key";
        var token = ReferralOfferSeal.Protect("ABC1234567", key);
        Assert.True(ReferralOfferSeal.TryOpen(token, key, out var code));
        Assert.Equal("ABC1234567", code);
        Assert.False(ReferralOfferSeal.TryOpen(token[..^1] + (token[^1] == 'A' ? 'B' : 'A'), key, out _));
        Assert.DoesNotContain("100", token, StringComparison.Ordinal);
    }
}
