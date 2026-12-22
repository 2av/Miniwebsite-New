using MiniWebsite.Application.Portal;
using MiniWebsite.Domain.Common;
using MiniWebsite.Domain.Entities;

namespace MiniWebsite.UnitTests;

public class OnboardingAccessTests
{
    private static readonly DateTime Now = new(2026, 11, 4, 12, 0, 0);

    private static User User(string prefix, string stage, DateTime? referralEligibleAt = null) => new()
    {
        Email = "user@example.com",
        FirstName = "User",
        Password = "hash",
        OnboardingStage = stage,
        ReferralEligibleAt = referralEligibleAt,
        AssignedRole = new Role { Prefix = prefix },
    };

    [Fact]
    public void SbUser_keeps_dashboard_and_billing_open_until_documents_are_approved()
    {
        var open = OnboardingAccess.OpenFeatures(RolePrefixes.ShareBizzUser, OnboardingStage.PaymentDue, Now, Now);
        Assert.Equal([PortalMenu.Dashboard, PortalMenu.TaxInvoice, PortalMenu.Appointments], open);
        Assert.DoesNotContain(
            PortalMenu.Referral,
            OnboardingAccess.OpenFeatures(RolePrefixes.ShareBizzUser, OnboardingStage.Features, Now, Now));
    }

    [Fact]
    public void SbUser_document_verification_stays_hidden_until_the_eligible_date()
    {
        var later = Now.AddDays(10);
        Assert.DoesNotContain(
            PortalMenu.Verification,
            OnboardingAccess.OpenFeatures(RolePrefixes.ShareBizzUser, OnboardingStage.Features, Now, Now, later));
        Assert.Contains(
            PortalMenu.Verification,
            OnboardingAccess.OpenFeatures(RolePrefixes.ShareBizzUser, OnboardingStage.Features, Now, Now, Now));
    }

    [Fact]
    public void SbUser_referral_opens_after_documents_are_approved()
    {
        Assert.Contains(
            PortalMenu.Referral,
            OnboardingAccess.OpenFeatures(RolePrefixes.ShareBizzUser, OnboardingStage.Approved, Now, Now));
    }

    [Fact]
    public void Db_profile_payment_uses_the_configured_document_verification_wait()
    {
        OnboardingAccess.UseDocumentVerificationDays(30);
        var user = User(RolePrefixes.ShareBizzUser, OnboardingStage.PaymentDue);
        OnboardingAccess.MarkDbProfilePaid(user, Now);
        Assert.Equal(OnboardingStage.Features, user.OnboardingStage);
        Assert.Equal(Now, user.PaidAt);
        Assert.Equal(Now.AddDays(30), OnboardingAccess.EffectiveDocumentVerificationEligibleAt(user));
        Assert.False(OnboardingAccess.ReferralUnlocked(RolePrefixes.ShareBizzUser, user.OnboardingStage));
        Assert.True(OnboardingAccess.ReferralUnlocked(RolePrefixes.ShareBizzUser, OnboardingStage.Approved));
    }

    [Fact]
    public void Membership_payment_opens_document_verification()
    {
        var user = User(RolePrefixes.DigitalMarketingPartner, OnboardingStage.PaymentDue);
        OnboardingAccess.MarkMembershipPaid(user, Now);
        Assert.Equal(OnboardingStage.DocumentVerification, user.OnboardingStage);
        Assert.Equal(
            [PortalMenu.Dashboard, PortalMenu.TaxInvoice, PortalMenu.Verification, PortalMenu.Appointments],
            OnboardingAccess.OpenFeatures(user.AssignedRole!.Prefix, user.OnboardingStage, null, Now));
    }

    [Fact]
    public void Partner_approval_is_ready_to_sell_and_sb_approval_stays_approved()
    {
        var partner = User(RolePrefixes.FieldSalesPartner, OnboardingStage.WaitingForReview);
        OnboardingAccess.ApplyDocumentDecision(partner, "Approved", Now);
        Assert.Equal(OnboardingStage.ReadyToSell, partner.OnboardingStage);

        var sb = User(RolePrefixes.ShareBizzUser, OnboardingStage.WaitingForReview);
        OnboardingAccess.ApplyDocumentDecision(sb, "Approved", Now);
        Assert.Equal(OnboardingStage.Approved, sb.OnboardingStage);
    }

    [Fact]
    public void Print_shop_fee_label_differs_from_dm_membership()
    {
        Assert.Equal("Print Shop Partner Plan Fees", OnboardingAccess.MembershipFeeLabel(RolePrefixes.PrintShopPartner));
        Assert.Equal("Franchisee Partner Plan Fees", OnboardingAccess.MembershipFeeLabel(RolePrefixes.FranchisePartner));
        Assert.Equal("Digital Marketing Partner Plan Fees", OnboardingAccess.MembershipFeeLabel(RolePrefixes.DigitalMarketingPartner));
        Assert.Equal("Field Sales Partner Plan Fees", OnboardingAccess.MembershipFeeLabel(RolePrefixes.FieldSalesPartner));
    }
}
