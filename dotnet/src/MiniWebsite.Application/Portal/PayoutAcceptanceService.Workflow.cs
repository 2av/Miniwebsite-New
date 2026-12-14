using System.Globalization;
using Microsoft.Extensions.Options;
using MiniWebsite.Application.Admin.EmailTemplates;
using MiniWebsite.Application.Common.Interfaces;
using MiniWebsite.Application.Common.Models;
using MiniWebsite.Application.Common.Options;
using MiniWebsite.Domain.Common;
using MiniWebsite.Domain.Entities;

namespace MiniWebsite.Application.Portal;

public partial class PayoutAcceptanceService
{
    public async Task<ApiResult<IReadOnlyList<NotificationDto>>> NotificationsAsync(string email, CancellationToken ct = default)
    {
        var user = await FindAsync(email, ct);
        if (user == null) return ApiResult<IReadOnlyList<NotificationDto>>.Fail("User not found.");
        var rows = await _db.Notifications.AsNoTracking()
            .Where(n => n.UserId == user.Id)
            .OrderByDescending(n => n.Id)
            .Take(20)
            .Select(n => new NotificationDto(
                n.Id, n.Title, n.Message, n.IsRead, n.CreatedAt.ToString("o", CultureInfo.InvariantCulture)))
            .ToListAsync(ct);
        return ApiResult<IReadOnlyList<NotificationDto>>.Ok(rows);
    }

    private async Task ApplyDeadlinesAsync(User referrer, CancellationToken ct)
    {
        var now = AppClock.Now;
        var open = await _db.Invoices
            .Where(i => i.UserId == referrer.Id
                && i.PaymentType == ReferralCommissionRules.PaymentType
                && (i.PayoutStatus == PayoutWorkflowStatus.AwaitingPartnerApproval
                    || i.PayoutStatus == PayoutWorkflowStatus.AwaitingPartnerResubmission
                    || i.PayoutStatus == PayoutWorkflowStatus.PendingFinalAdminApproval))
            .ToListAsync(ct);
        if (open.Count == 0) return;

        var ids = open.Select(i => i.Id).ToList();
        var events = await _db.PayoutStatusEvents.AsNoTracking()
            .Where(e => ids.Contains(e.InvoiceId))
            .ToListAsync(ct);
        var reviewDays = _app.PayoutPolicy.PartnerReviewDays;
        var leadDays = _app.PayoutPolicy.FinalAdminLeadDays;

        foreach (var invoice in open)
        {
            var latest = events
                .Where(e => e.InvoiceId == invoice.Id && e.Status == invoice.PayoutStatus)
                .OrderByDescending(e => e.CreatedAt)
                .FirstOrDefault();
            var sentAt = latest?.CreatedAt ?? invoice.UpdatedAt ?? invoice.CreatedAt ?? now;
            if (invoice.PayoutStatus is PayoutWorkflowStatus.AwaitingPartnerApproval or PayoutWorkflowStatus.AwaitingPartnerResubmission)
            {
                if (!PayoutWorkflow.ReviewExpired(sentAt, now, reviewDays))
                {
                    var lastDay = DateOnly.FromDateTime(sentAt).AddDays(reviewDays < 0 ? 0 : reviewDays);
                    if (DateOnly.FromDateTime(now) == lastDay.AddDays(-1))
                    {
                        var marker = "Approve " + invoice.InvoiceNumber;
                        var reminded = await _db.Notifications.AsNoTracking().AnyAsync(
                            n => n.UserId == referrer.Id && n.Message.StartsWith(marker), ct);
                        if (!reminded)
                            Notify(referrer, "Approval deadline approaching", marker + " before the review window closes, or it moves to the next payout cycle.");
                    }
                    continue;
                }

                await PostponeAsync(invoice, referrer, now, "The partner did not approve within the review window.", ct);
                continue;
            }

            var key = (invoice.ReferenceNumber ?? "").StartsWith("REF-", StringComparison.Ordinal)
                ? invoice.ReferenceNumber![4..]
                : invoice.ReferenceNumber;
            if (!ReferralCommissionRules.TryFromKey(key, out var window)) continue;
            if (!PayoutWorkflow.AdminWindowMissed(window.PayoutDate, now, leadDays)) continue;
            await PostponeAsync(invoice, referrer, now, "Final finance approval was not recorded before the payout deadline.", ct);
            NotifyFinance("Payout moved to the next cycle", $"{invoice.InvoiceNumber} missed the final approval deadline.");
        }

        await _db.SaveChangesAsync(ct);
    }

    private async Task PostponeAsync(Invoice invoice, User partner, DateTime now, string reason, CancellationToken ct)
    {
        var key = (invoice.ReferenceNumber ?? "").StartsWith("REF-", StringComparison.Ordinal)
            ? invoice.ReferenceNumber![4..]
            : invoice.ReferenceNumber;
        if (!ReferralCommissionRules.TryFromKey(key, out var window)) return;
        var next = ReferralCommissionRules.Next(window);
        PayoutWorkflow.Record(_db, invoice, PayoutWorkflowStatus.PostponedToNextCycle, null, "System", reason, now);
        var earnings = await _db.ReferralEarnings.Where(e => e.PayoutInvoiceId == invoice.Id && e.Status == "Pending").ToListAsync(ct);
        foreach (var earning in earnings)
            earning.DeferredPayoutKey = next.Key;
        Notify(partner, "Payout moved to the next cycle", $"{invoice.InvoiceNumber} was not approved in time. An admin can approve it onto the next bill cycle. The invoice number stays the same.");
    }

    private async Task NoteRefundsAfterPaymentAsync(User referrer, CancellationToken ct)
    {
        var paid = await _db.ReferralEarnings.AsNoTracking()
            .Where(e => e.ReferrerUserId == referrer.Id && e.Status == "Paid" && e.PayoutInvoiceId != null && e.ReferredUserId != null)
            .Select(e => new { e.ReferredUserId, e.PayoutInvoiceId })
            .ToListAsync(ct);
        if (paid.Count == 0) return;
        var referredIds = paid.Select(e => e.ReferredUserId!.Value).Distinct().ToList();
        var refunded = await _db.Invoices.AsNoTracking()
            .Where(i => i.UserId != null && referredIds.Contains(i.UserId.Value)
                && i.PaymentStatus == "Refunded"
                && i.PaymentType != ReferralCommissionRules.PaymentType)
            .Select(i => i.UserId!.Value)
            .Distinct()
            .ToListAsync(ct);
        if (refunded.Count == 0) return;
        var invoiceIds = paid.Where(e => refunded.Contains(e.ReferredUserId!.Value)).Select(e => e.PayoutInvoiceId!.Value).Distinct().ToList();
        var noted = await _db.PayoutStatusEvents.AsNoTracking()
            .Where(e => invoiceIds.Contains(e.InvoiceId) && e.Reason == PayoutWorkflow.RefundAfterPaymentReason)
            .Select(e => e.InvoiceId)
            .ToListAsync(ct);
        var now = AppClock.Now;
        foreach (var invoiceId in invoiceIds.Except(noted))
        {
            var invoice = await _db.Invoices.FirstOrDefaultAsync(i => i.Id == invoiceId, ct);
            if (invoice == null || invoice.PayoutStatus != PayoutWorkflowStatus.PaidSuccessfully) continue;
            PayoutWorkflow.Record(_db, invoice, invoice.PayoutStatus, null, "System", PayoutWorkflow.RefundAfterPaymentReason, now);
        }
    }

    private void Notify(User user, string title, string message)
    {
        _db.Notifications.Add(new Notification
        {
            Audience = "customer",
            Type = "payout",
            Title = title,
            Message = message,
            UserEmail = user.Email,
            UserId = user.Id,
            IsRead = false,
            CreatedAt = AppClock.Now,
        });
    }

    private void NotifyFinance(string title, string message)
    {
        _db.Notifications.Add(new Notification
        {
            Audience = "admin",
            Type = "payout",
            Title = title,
            Message = message,
            UserEmail = "billing@sharebizz.com",
            IsRead = false,
            CreatedAt = AppClock.Now,
        });
    }

    private Task<User?> PartnerAsync(Invoice invoice, CancellationToken ct) =>
        invoice.UserId == null
            ? Task.FromResult<User?>(null)
            : _db.Users.FirstOrDefaultAsync(u => u.Id == invoice.UserId, ct);

    private static bool TryInvoiceWindow(Invoice invoice, out ReferralCommissionRules.PayoutWindow window)
    {
        var key = (invoice.ReferenceNumber ?? "").StartsWith("REF-", StringComparison.Ordinal)
            ? invoice.ReferenceNumber![4..]
            : invoice.ReferenceNumber;
        return ReferralCommissionRules.TryFromKey(key, out window);
    }

    private static bool PostponedInto(string? referenceNumber, string? status, string targetReference)
    {
        if (status != PayoutWorkflowStatus.PostponedToNextCycle) return false;
        var key = (referenceNumber ?? "").StartsWith("REF-", StringComparison.Ordinal)
            ? referenceNumber![4..]
            : referenceNumber;
        return ReferralCommissionRules.TryFromKey(key, out var window)
            && ReferralCommissionRules.Next(window).Reference == targetReference;
    }

    internal static string BillCycleDate(string? referenceNumber)
    {
        var key = (referenceNumber ?? "").StartsWith("REF-", StringComparison.Ordinal)
            ? referenceNumber![4..]
            : referenceNumber;
        return ReferralCommissionRules.TryFromKey(key, out var window) ? window.BillCycleDate : "—";
    }

    private static string PayoutDateLabel(Invoice invoice)
    {
        var key = (invoice.ReferenceNumber ?? "").StartsWith("REF-", StringComparison.Ordinal)
            ? invoice.ReferenceNumber![4..]
            : invoice.ReferenceNumber;
        return ReferralCommissionRules.TryFromKey(key, out var window)
            ? window.PayoutDate.ToString("dd MMM yyyy", CultureInfo.InvariantCulture)
            : "";
    }

    private static bool CanReceivePayout(User user)
    {
        var prefix = user.AssignedRole?.Prefix;
        if (string.Equals(prefix, RolePrefixes.ShareBizzUser, StringComparison.OrdinalIgnoreCase))
        {
            return user.OnboardingStage == OnboardingStage.Approved
                && OnboardingAccess.ReferralUnlocked(prefix, OnboardingAccess.EffectiveReferralEligibleAt(user), AppClock.Now);
        }

        return OnboardingAccess.PaysMembership(prefix) && user.OnboardingStage == OnboardingStage.ReadyToSell;
    }

    private Task<User?> FindAsync(string email, CancellationToken ct)
    {
        var key = (email ?? "").Trim().ToLowerInvariant();
        return _db.Users.FirstOrDefaultAsync(u => u.Email.ToLower() == key, ct);
    }

    private async Task<string> NextInvoiceNumberAsync(CancellationToken ct)
    {
        string number;
        do number = UserCodeGenerator.Generate("INV");
        while (await _db.Invoices.AnyAsync(i => i.InvoiceNumber == number, ct));
        return number;
    }
}
