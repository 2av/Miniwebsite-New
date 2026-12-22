namespace MiniWebsite.Application.Common.Interfaces;

public interface IReferralEarningLookup
{
    /// <summary>
    /// Earning (without GST) for the referrer when someone they referred signs up, taken from the referrer's
    /// role terms in <c>plan_commissions</c> for the shortest active plan in <paramref name="planCategory"/>.
    /// Returns 0 when there is no referrer or no matching Fixed earning.
    /// </summary>
    Task<decimal> GetSignupEarningAsync(int? referrerUserId, string planCategory, CancellationToken ct = default);

    /// <summary>Fixed earning for each active plan in <paramref name="planCategory"/>, shortest validity first.</summary>
    Task<IReadOnlyList<PlanEarningDto>> GetPlanEarningsAsync(int? referrerUserId, string planCategory, CancellationToken ct = default);

    /// <summary>
    /// Sets a still-open referral earning to the referrer's commission for the plan that was paid.
    /// Leaves the row unchanged when a payout has started or that role has no earning on the plan.
    /// </summary>
    Task ApplyPaidPlanEarningAsync(int referredUserId, string? planName, string? planCategory, CancellationToken ct = default);

    /// <summary>
    /// Discount to take off the plan price before GST for a customer who registered with a partner offer.
    /// Capped at the referrer's commission for this plan and at the offered price.
    /// </summary>
    Task<decimal> CheckoutPartnerDiscountAsync(
        int referredUserId, string? planName, string? planCategory, decimal offeredPrice, CancellationToken ct = default);

    /// <summary>
    /// Fills open referral earnings from the plan the referred user actually paid.
    /// Returns an explanation when a paid sale still has no commission configured.
    /// </summary>
    Task<string?> PriceOpenPaidEarningsAsync(CancellationToken ct = default);
}

public record PlanEarningDto(int Years, string PlanName, int? ValidityMonths, decimal EarningAmount);
