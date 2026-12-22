using Microsoft.EntityFrameworkCore;
using MiniWebsite.Application.Common.Interfaces;
using MiniWebsite.Application.Portal;
using MiniWebsite.Domain.Common;
using MiniWebsite.Domain.Entities;

namespace MiniWebsite.Infrastructure.Persistence;

public class ReferralEarningLookup : IReferralEarningLookup
{
    private sealed record PlanRef(int Id, string PlanName, string PlanCategory);

    private readonly ApplicationDbContext _db;

    public ReferralEarningLookup(ApplicationDbContext db)
    {
        _db = db;
    }

    public async Task<decimal> GetSignupEarningAsync(int? referrerUserId, string planCategory, CancellationToken ct = default)
    {
        if (referrerUserId is null) return 0m;

        var roleId = await _db.Users.AsNoTracking()
            .Where(u => u.Id == referrerUserId)
            .Select(u => (int?)u.RoleId)
            .FirstOrDefaultAsync(ct);
        if (roleId is null) return 0m;

        var earning = await _db.PlanCommissions.AsNoTracking()
            .Where(c => c.RoleId == roleId
                        && c.Status == PlanCommissionValues.StatusActive
                        && c.EarningType == PlanCommissionValues.EarningFixed
                        && c.PricingPlan.PlanCategory == planCategory
                        && c.PricingPlan.Status == "Active")
            .OrderBy(c => c.PricingPlan.ValidityMonths == null)
            .ThenBy(c => c.PricingPlan.ValidityMonths)
            .ThenBy(c => c.PricingPlan.OfferedPrice)
            .Select(c => (decimal?)c.EarningAmount)
            .FirstOrDefaultAsync(ct);

        return earning ?? 0m;
    }

    public async Task<IReadOnlyList<PlanEarningDto>> GetPlanEarningsAsync(
        int? referrerUserId, string planCategory, CancellationToken ct = default)
    {
        if (referrerUserId is null) return [];

        var roleId = await _db.Users.AsNoTracking()
            .Where(u => u.Id == referrerUserId)
            .Select(u => (int?)u.RoleId)
            .FirstOrDefaultAsync(ct);
        if (roleId is null) return [];

        var rows = await _db.PlanCommissions.AsNoTracking()
            .Where(c => c.RoleId == roleId
                        && c.Status == PlanCommissionValues.StatusActive
                        && c.EarningType == PlanCommissionValues.EarningFixed
                        && c.PricingPlan.PlanCategory == planCategory
                        && c.PricingPlan.Status == "Active")
            .OrderBy(c => c.PricingPlan.ValidityMonths == null)
            .ThenBy(c => c.PricingPlan.ValidityMonths)
            .ThenBy(c => c.PricingPlan.OfferedPrice)
            .Select(c => new { c.PricingPlan.PlanName, c.PricingPlan.ValidityMonths, c.EarningAmount })
            .ToListAsync(ct);

        return rows
            .Select(r => new PlanEarningDto(PlanYears(r.ValidityMonths), r.PlanName, r.ValidityMonths, r.EarningAmount))
            .ToList();
    }

    public async Task ApplyPaidPlanEarningAsync(
        int referredUserId, string? planName, string? planCategory, CancellationToken ct = default)
    {
        if (referredUserId <= 0 || string.IsNullOrWhiteSpace(planName)) return;

        var earning = await _db.ReferralEarnings.FirstOrDefaultAsync(e =>
            e.ReferredUserId == referredUserId
            && e.Status != "Rejected"
            && e.PayoutAcceptance == null
            && e.PayoutInvoiceId == null, ct);
        if (earning?.ReferrerUserId is not int referrerId) return;

        var amount = await EarningForPlanAsync(referrerId, planName, planCategory, ct);
        var discount = await DiscountForPaidPlanAsync(earning, planName, planCategory, amount, ct);
        earning.PartnerDiscount = discount;
        var net = NetAfterPartnerDiscount(amount, discount);
        if (amount <= 0 || earning.Amount == net) return;
        earning.Amount = net;
    }

    public async Task<decimal> CheckoutPartnerDiscountAsync(
        int referredUserId, string? planName, string? planCategory, decimal offeredPrice, CancellationToken ct = default)
    {
        if (referredUserId <= 0 || offeredPrice <= 0) return 0m;
        var earning = await _db.ReferralEarnings.AsNoTracking().FirstOrDefaultAsync(e =>
            e.ReferredUserId == referredUserId
            && e.Status != "Rejected"
            && (e.PartnerDiscount > 0 || e.OfferCode != null), ct);
        if (earning?.ReferrerUserId is not int referrerId) return 0m;

        var planEarning = await EarningForPlanAsync(referrerId, planName ?? "", planCategory, ct);
        if (planEarning <= 0) return 0m;
        var discount = await DiscountForPaidPlanAsync(earning, planName, planCategory, planEarning, ct);
        if (discount > offeredPrice) discount = offeredPrice;
        return decimal.Round(discount, 2, MidpointRounding.AwayFromZero);
    }

    private async Task<decimal> DiscountForPaidPlanAsync(
        ReferralEarning earning, string? planName, string? planCategory, decimal planEarning, CancellationToken ct)
    {
        var discount = earning.PartnerDiscount;
        if (!string.IsNullOrWhiteSpace(earning.OfferCode))
        {
            var offer = await _db.ReferralOffers.AsNoTracking()
                .FirstOrDefaultAsync(o => o.Code == earning.OfferCode, ct);
            if (offer != null)
            {
                var months = await _db.PricingPlans.AsNoTracking()
                    .Where(p => p.PlanName == planName && (planCategory == null || p.PlanCategory == planCategory))
                    .Select(p => p.ValidityMonths)
                    .FirstOrDefaultAsync(ct);
                discount = ReferralOfferService.DiscountForPlan(offer, months);
            }
        }

        if (discount < 0) discount = 0;
        if (discount > planEarning) discount = planEarning;
        return discount;
    }

    internal static int PlanYears(int? months) =>
        months is int m && m > 0 ? Math.Max(1, m / 12) : 1;

    private static decimal NetAfterPartnerDiscount(decimal commission, decimal partnerDiscount)
    {
        var net = commission - partnerDiscount;
        return net < 0 ? 0 : net;
    }

    public async Task<string?> PriceOpenPaidEarningsAsync(CancellationToken ct = default)
    {
        var earnings = await _db.ReferralEarnings
            .Where(e => e.ReferrerUserId != null
                && e.ReferredUserId != null
                && e.Status != "Rejected"
                && e.PayoutAcceptance == null
                && e.PayoutInvoiceId == null)
            .ToListAsync(ct);
        if (earnings.Count == 0) return null;

        var referredIds = earnings.Select(e => e.ReferredUserId!.Value).Distinct().ToList();
        var sales = await _db.Invoices.AsNoTracking()
            .Where(i => i.UserId != null
                && referredIds.Contains(i.UserId.Value)
                && i.PaymentType != ReferralCommissionRules.PaymentType
                && (i.PaymentStatus == "Success" || i.PaymentStatus == "Paid"))
            .Select(i => new { UserId = i.UserId!.Value, i.Id, i.PlanName, i.PaymentType })
            .ToListAsync(ct);
        var latestSale = sales
            .GroupBy(s => s.UserId)
            .ToDictionary(g => g.Key, g => g.OrderByDescending(x => x.Id).First());
        var paidEarnings = earnings.Where(e => latestSale.ContainsKey(e.ReferredUserId!.Value)).ToList();
        if (paidEarnings.Count == 0) return null;

        var referrerIds = paidEarnings.Select(e => e.ReferrerUserId!.Value).Distinct().ToList();
        var referrers = await (
            from u in _db.Users.AsNoTracking()
            join r in _db.Roles.AsNoTracking() on u.RoleId equals r.RoleId
            where referrerIds.Contains(u.Id)
            select new { u.Id, u.RoleId, r.RoleName }
        ).ToListAsync(ct);
        var referrerById = referrers.ToDictionary(u => u.Id);

        var roleIds = referrers.Select(u => u.RoleId).Distinct().ToList();
        var commissions = await _db.PlanCommissions.AsNoTracking()
            .Where(c => roleIds.Contains(c.RoleId)
                && c.Status == PlanCommissionValues.StatusActive
                && c.EarningType == PlanCommissionValues.EarningFixed
                && c.PricingPlan.Status == PlanCommissionValues.StatusActive)
            .Select(c => new { c.RoleId, c.PricingPlanId, c.EarningAmount })
            .ToListAsync(ct);
        var plans = await _db.PricingPlans.AsNoTracking()
            .Where(p => p.Status == PlanCommissionValues.StatusActive)
            .Select(p => new PlanRef(p.Id, p.PlanName, p.PlanCategory))
            .ToListAsync(ct);

        var changed = false;
        var missing = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var earning in paidEarnings)
        {
            if (!referrerById.TryGetValue(earning.ReferrerUserId!.Value, out var referrer)) continue;
            var sale = latestSale[earning.ReferredUserId!.Value];
            var plan = MatchPlan(plans, sale.PlanName, sale.PaymentType);
            var rate = plan == null
                ? null
                : commissions.FirstOrDefault(c => c.RoleId == referrer.RoleId && c.PricingPlanId == plan.Id);
            if (rate is { EarningAmount: > 0 })
            {
                var net = rate.EarningAmount - earning.PartnerDiscount;
                if (net < 0) net = 0;
                if (earning.Amount != net)
                {
                    earning.Amount = net;
                    changed = true;
                }
            }
            else if (earning.Amount <= 0)
            {
                var planLabel = plan?.PlanName ?? (string.IsNullOrWhiteSpace(sale.PlanName) ? sale.PaymentType : sale.PlanName);
                missing.Add(referrer.RoleName + " on " + planLabel);
            }
        }

        if (changed) await _db.SaveChangesAsync(ct);
        if (missing.Count == 0) return null;

        var unpaid = paidEarnings.Count(e => e.Amount <= 0);
        return unpaid + (unpaid == 1 ? " referred user has" : " referred users have")
            + " paid, but the commission is ₹0. No active earning is set for "
            + string.Join("; ", missing.OrderBy(x => x, StringComparer.OrdinalIgnoreCase))
            + ". Add that earning under Plan Commissions, then generate the invoice.";
    }

    private async Task<decimal> EarningForPlanAsync(
        int referrerUserId, string planName, string? planCategory, CancellationToken ct)
    {
        var roleId = await _db.Users.AsNoTracking()
            .Where(u => u.Id == referrerUserId)
            .Select(u => (int?)u.RoleId)
            .FirstOrDefaultAsync(ct);
        if (roleId is null) return 0m;

        var plans = await _db.PricingPlans.AsNoTracking()
            .Where(p => p.Status == PlanCommissionValues.StatusActive && p.PlanName == planName)
            .Select(p => new PlanRef(p.Id, p.PlanName, p.PlanCategory))
            .ToListAsync(ct);
        var plan = MatchPlan(plans, planName, planCategory);
        if (plan == null) return 0m;

        var earning = await _db.PlanCommissions.AsNoTracking()
            .Where(c => c.RoleId == roleId
                && c.PricingPlanId == plan.Id
                && c.Status == PlanCommissionValues.StatusActive
                && c.EarningType == PlanCommissionValues.EarningFixed)
            .Select(c => (decimal?)c.EarningAmount)
            .FirstOrDefaultAsync(ct);
        return earning ?? 0m;
    }

    private static PlanRef? MatchPlan(IReadOnlyList<PlanRef> plans, string? planName, string? planCategory) =>
        plans.FirstOrDefault(p => p.PlanName == planName && p.PlanCategory == planCategory)
        ?? plans.FirstOrDefault(p => p.PlanName == planName);
}
