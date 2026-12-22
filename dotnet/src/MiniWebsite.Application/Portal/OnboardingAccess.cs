using MiniWebsite.Domain.Common;
using MiniWebsite.Domain.Entities;

namespace MiniWebsite.Application.Portal;

/// <summary>
/// Which portal features a role prefix may open at its current onboarding stage.
/// Profile-only users are not stage-gated.
/// </summary>
public static class OnboardingAccess
{
    /// <summary>Set from <c>App:SbDocumentVerificationDays</c> when the API starts. Default is 30.</summary>
    public static int DocumentVerificationDays { get; private set; } = 30;

    public static void UseDocumentVerificationDays(int days) => DocumentVerificationDays = days < 0 ? 0 : days;

    /// <summary>
    /// SBU Document Verification appears this many days after DB Profile payment.
    /// The day count comes from configuration, so a paid account follows the current setting.
    /// </summary>
    public static DateTime? EffectiveDocumentVerificationEligibleAt(User user)
    {
        if (Norm(user.AssignedRole?.Prefix) != RolePrefixes.ShareBizzUser) return null;
        if (user.PaidAt is DateTime paid)
            return paid.AddDays(DocumentVerificationDays);
        if (user.OnboardingStage is OnboardingStage.AccountOnly or OnboardingStage.PaymentDue)
            return null;
        return user.OnboardingStageAt.AddDays(DocumentVerificationDays);
    }

    public static bool IsStageGated(string? prefix)
    {
        var p = Norm(prefix);
        return p is RolePrefixes.ShareBizzUser
            or RolePrefixes.DigitalMarketingPartner
            or RolePrefixes.FieldSalesPartner
            or RolePrefixes.PrintShopPartner
            or RolePrefixes.FranchisePartner
            or RolePrefixes.SocialMediaPartner
            or RolePrefixes.FieldSalesTeam;
    }

    public static bool PaysMembership(string? prefix)
    {
        var p = Norm(prefix);
        return p is RolePrefixes.DigitalMarketingPartner
            or RolePrefixes.FieldSalesPartner
            or RolePrefixes.PrintShopPartner
            or RolePrefixes.FranchisePartner;
    }

    /// <summary>These roles receive one complimentary DB Profile. A later profile is charged.</summary>
    public static bool GetsComplimentaryDbProfile(string? prefix)
    {
        var p = Norm(prefix);
        return p is RolePrefixes.FranchisePartner
            or RolePrefixes.DigitalMarketingPartner
            or RolePrefixes.PrintShopPartner
            or RolePrefixes.SocialMediaPartner
            or RolePrefixes.FieldSalesTeam
            or RolePrefixes.FieldSalesPartner;
    }

    /// <summary>The complimentary first DB Profile expires one year after it is created.</summary>
    public static DateTime ComplimentaryDbProfileExpiry(DateTime now) => now.AddYears(1);

    public static string MembershipFeeLabel(string? prefix) => Norm(prefix) switch
    {
        RolePrefixes.FranchisePartner => "Franchisee Partner Plan Fees",
        RolePrefixes.DigitalMarketingPartner => "Digital Marketing Partner Plan Fees",
        RolePrefixes.FieldSalesPartner => "Field Sales Partner Plan Fees",
        RolePrefixes.PrintShopPartner => "Print Shop Partner Plan Fees",
        _ => "Membership Plan Fees",
    };

    public static bool ReferralUnlocked(string? prefix, string? stage)
    {
        if (Norm(prefix) != RolePrefixes.ShareBizzUser) return true;
        return DocumentsApproved(stage);
    }

    public static bool DocumentsApproved(string? stage)
    {
        var current = string.IsNullOrWhiteSpace(stage) ? OnboardingStage.ReadyToSell : stage.Trim();
        return current is OnboardingStage.Approved or OnboardingStage.ReadyToSell;
    }

    public static bool DocumentVerificationVisible(
        string? prefix, string? stage, DateTime? documentVerificationEligibleAt, DateTime now)
    {
        if (!PortalMenu.Allows(prefix, PortalMenu.Verification)) return false;
        if (Norm(prefix) != RolePrefixes.ShareBizzUser) return true;

        var current = string.IsNullOrWhiteSpace(stage) ? OnboardingStage.ReadyToSell : stage.Trim();
        if (current is OnboardingStage.DocumentVerification
            or OnboardingStage.WaitingForReview
            or OnboardingStage.Approved
            or OnboardingStage.ReadyToSell)
            return true;

        return documentVerificationEligibleAt is DateTime at && now >= at;
    }

    public static IReadOnlyList<string> OpenFeatures(
        string? prefix,
        string? stage,
        DateTime? referralEligibleAt,
        DateTime now,
        DateTime? documentVerificationEligibleAt = null)
    {
        var catalog = PortalMenu.FeaturesFor(prefix);
        if (!IsStageGated(prefix)) return catalog;

        var approved = DocumentsApproved(stage);
        var open = new List<string>();
        foreach (var feature in catalog)
        {
            if (feature == PortalMenu.Verification
                && !DocumentVerificationVisible(prefix, stage, documentVerificationEligibleAt, now))
                continue;

            if (IsAlwaysOpen(prefix, feature) || approved)
                open.Add(feature);
        }

        return open;
    }

    public static bool Allows(
        string? prefix,
        string? stage,
        DateTime? referralEligibleAt,
        string feature,
        DateTime now,
        DateTime? documentVerificationEligibleAt = null)
    {
        if (!PortalMenu.Allows(prefix, feature)) return false;
        if (!IsStageGated(prefix)) return true;
        return OpenFeatures(prefix, stage, referralEligibleAt, now, documentVerificationEligibleAt).Contains(feature);
    }

    /// <summary>True when the account has paid enough to submit verification documents.</summary>
    public static bool DocumentsOpen(string? prefix, string? stage, DateTime? referralEligibleAt, DateTime now)
    {
        var current = string.IsNullOrWhiteSpace(stage) ? OnboardingStage.ReadyToSell : stage.Trim();
        if (current is OnboardingStage.AccountOnly or OnboardingStage.PaymentDue)
            return false;
        return PortalMenu.Allows(prefix, PortalMenu.Verification);
    }

    private static bool IsAlwaysOpen(string? prefix, string feature)
    {
        if (feature == PortalMenu.Dashboard) return true;
        if (feature == PortalMenu.Verification) return true;
        if (feature == PortalMenu.Appointments) return true;
        return feature == PortalMenu.TaxInvoice && Norm(prefix) != RolePrefixes.FieldSalesTeam;
    }

    public static void SetStage(User user, string stage, DateTime now)
    {
        user.OnboardingStage = stage;
        user.OnboardingStageAt = now;
        user.UpdatedAt = now;
    }

    public static void MarkDbProfilePaid(User user, DateTime now)
    {
        if (!string.Equals(user.AssignedRole?.Prefix, RolePrefixes.ShareBizzUser, StringComparison.OrdinalIgnoreCase))
            return;

        if (user.PaidAt == null)
            user.PaidAt = now;

        if (user.OnboardingStage is OnboardingStage.AccountOnly or OnboardingStage.PaymentDue)
            SetStage(user, OnboardingStage.Features, now);
    }

    public static void MarkMembershipPaid(User user, DateTime now)
    {
        if (!PaysMembership(user.AssignedRole?.Prefix)) return;
        user.PaidAt ??= now;
        if (user.OnboardingStage is OnboardingStage.AccountOnly or OnboardingStage.PaymentDue or OnboardingStage.Features)
            SetStage(user, OnboardingStage.DocumentVerification, now);
    }

    public static void MarkDocumentsSubmitted(User user, DateTime now) =>
        SetStage(user, OnboardingStage.WaitingForReview, now);

    /// <param name="decision">Approved, Resubmission Required, or Rejected.</param>
    public static void ApplyDocumentDecision(User user, string decision, DateTime now)
    {
        if (string.Equals(decision, "Approved", StringComparison.OrdinalIgnoreCase))
        {
            var readyToSell = !string.Equals(
                user.AssignedRole?.Prefix, RolePrefixes.ShareBizzUser, StringComparison.OrdinalIgnoreCase);
            SetStage(user, readyToSell ? OnboardingStage.ReadyToSell : OnboardingStage.Approved, now);
            return;
        }

        SetStage(user, OnboardingStage.DocumentVerification, now);
    }

    private static string Norm(string? prefix) => (prefix ?? "").Trim().ToUpperInvariant();
}
