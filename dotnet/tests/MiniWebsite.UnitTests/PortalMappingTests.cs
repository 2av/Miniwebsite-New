using MiniWebsite.Application.Portal;
using MiniWebsite.Domain.Common;

namespace MiniWebsite.UnitTests;

public class PortalMappingTests
{
    [Theory]
    [InlineData(RolePrefixes.FranchisePartner, "Franchisee Partner Plan Fees")]
    [InlineData(RolePrefixes.DigitalMarketingPartner, "Digital Marketing Partner Plan Fees")]
    [InlineData(RolePrefixes.FieldSalesPartner, "Field Sales Partner Plan Fees")]
    [InlineData(RolePrefixes.PrintShopPartner, "Print Shop Partner Plan Fees")]
    [InlineData(RolePrefixes.ShareBizzUser, "Membership Plan Fees")]
    [InlineData(null, "Membership Plan Fees")]
    public void MembershipFeeLabel_maps_role_prefix(string? prefix, string label)
    {
        Assert.Equal(label, OnboardingAccess.MembershipFeeLabel(prefix));
    }

    [Fact]
    public void Onboarding_and_payout_acceptance_labels_stay_on_the_documented_words()
    {
        Assert.Equal(
            [
                "Account only",
                "Payment due",
                "Features",
                "Document verification",
                "Waiting for review",
                "Approved",
                "Ready to sell",
            ],
            OnboardingStage.All);
        Assert.Equal(["Awaiting acceptance", "Accepted", "Processed"], PayoutAcceptanceStatus.All);
    }

    [Fact]
    public void OpenFeatures_keeps_a_partner_on_dashboard_and_verification_while_documents_are_in_review()
    {
        var open = OnboardingAccess.OpenFeatures(
            RolePrefixes.FranchisePartner,
            OnboardingStage.WaitingForReview,
            referralEligibleAt: null,
            now: new DateTime(2026, 12, 8));

        Assert.Equal([PortalMenu.Dashboard, PortalMenu.TaxInvoice, PortalMenu.Verification, PortalMenu.Appointments], open);
    }
}
