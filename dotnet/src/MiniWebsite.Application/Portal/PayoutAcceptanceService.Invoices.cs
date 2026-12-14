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
    public async Task<ApiResult<GenerateInvoicePreviewDto>> PreviewInvoicesAsync(CancellationToken ct = default)
    {
        var emptyReason = await _earnings.PriceOpenPaidEarningsAsync(ct);
        var groups = await OpenInvoiceGroupsAsync(ct);
        IReadOnlyList<GenerateInvoicePreviewLineDto> lines = await QuoteInvoiceLinesAsync(groups, ct);
        var ranges = lines.Select(l => l.Period).Distinct().ToList();
        return ApiResult<GenerateInvoicePreviewDto>.Ok(new GenerateInvoicePreviewDto(
            lines.Count,
            lines.Select(l => l.PartnerEmail).Distinct(StringComparer.OrdinalIgnoreCase).Count(),
            lines.Sum(l => l.UserCount),
            lines.Sum(l => l.Commission),
            lines.Sum(l => l.Payable),
            ranges,
            lines,
            lines.Count == 0 ? emptyReason ?? "No paid referral sale is ready for an invoice." : emptyReason));
    }

    public async Task<ApiResult> GenerateInvoicesAsync(string? actorName, IReadOnlyCollection<int>? referralIds, CancellationToken ct = default)
    {
        if (referralIds != null && referralIds.Count == 0)
            return ApiResult.Fail("Select at least one partner.");

        var emptyReason = await _earnings.PriceOpenPaidEarningsAsync(ct);
        var groups = await OpenInvoiceGroupsAsync(ct);
        var wanted = referralIds == null ? null : referralIds.ToHashSet();
        var seeds = groups
            .Select(g => g.ReferralId)
            .Where(id => wanted == null || wanted.Contains(id))
            .ToList();

        var created = new List<string>();
        foreach (var referralId in seeds)
        {
            var result = await ApproveReferralPeriodAsync(referralId, actorName, ct);
            if (result.Success && result.Message != null && result.Message.StartsWith("One invoice was generated", StringComparison.Ordinal))
                created.Add(result.Message);
        }

        if (created.Count == 0)
            return ApiResult.Fail(emptyReason ?? "No paid referral sale is ready for an invoice.");

        return ApiResult.Ok(created.Count + " invoice" + (created.Count == 1 ? "" : "s")
            + " generated. Each partner has one invoice for a date range. "
            + string.Join(" ", created));
    }

    public async Task<ApiResult> ApproveReferralPeriodAsync(int referralId, string? actorName, CancellationToken ct = default)
    {
        var earning = await _db.ReferralEarnings.FirstOrDefaultAsync(e => e.Id == referralId, ct);
        if (earning?.ReferrerUserId is not int referrerId)
            return ApiResult.Fail("This commission has no partner.");
        if (earning.Amount <= 0 || string.Equals(earning.Status, "Rejected", StringComparison.OrdinalIgnoreCase))
            return ApiResult.Fail("This commission is not eligible for an invoice.");

        var window = WindowFor(earning);
        var referrer = await _db.Users.FirstOrDefaultAsync(u => u.Id == referrerId, ct);
        if (referrer == null || !CanReceivePayout(referrer))
            return ApiResult.Fail("This partner cannot receive a payout yet.");

        await EnsureDueAsync(referrerId, ct);

        var invoice = earning.PayoutInvoiceId is int linkedId
            ? await _db.Invoices.FirstOrDefaultAsync(i => i.Id == linkedId, ct)
            : await _db.Invoices.FirstOrDefaultAsync(i =>
                i.UserId == referrerId
                && i.PaymentType == ReferralCommissionRules.PaymentType
                && i.ReferenceNumber == window.Reference, ct);
        if (invoice == null)
            return ApiResult.Fail($"No paid sale is ready for {window.PeriodLabel}.");

        if (invoice.PayoutStatus == PayoutWorkflowStatus.OnHold)
            return ApiResult.Fail($"The invoice for {window.PeriodLabel} is on hold.");

        if (PayoutWorkflowStatus.IsOpenDraft(invoice.PayoutStatus))
            return await ReleaseToPartnerAsync(invoice, window, actorName, ct);

        if (CanAcceptMoreSales(invoice.PayoutStatus))
        {
            var added = await AppendOpenEarningsAsync(invoice, referrer, window, actorName, ct);
            return added > 0
                ? ApiResult.Ok($"One invoice was generated for {window.PeriodLabel}. New sales were added to the existing invoice.")
                : ApiResult.Ok($"This partner already has one invoice for {window.PeriodLabel}.");
        }

        return ApiResult.Ok($"This partner already has one invoice for {window.PeriodLabel}.");
    }

    private async Task<ApiResult> ReleaseToPartnerAsync(
        Invoice invoice,
        ReferralCommissionRules.PayoutWindow window,
        string? actorName,
        CancellationToken ct)
    {
        if (!PayoutWorkflowStatus.IsOpenDraft(invoice.PayoutStatus))
            return ApiResult.Fail("This invoice is not ready to send.");

        var actor = string.IsNullOrWhiteSpace(actorName) ? "Admin" : actorName.Trim();
        var now = AppClock.Now;
        PayoutWorkflow.Record(
            _db, invoice, PayoutWorkflowStatus.AwaitingPartnerApproval, null, actor,
            "Invoice generated and sent to the partner for review.", now);
        var earnings = await _db.ReferralEarnings.Where(e => e.PayoutInvoiceId == invoice.Id).ToListAsync(ct);
        foreach (var earning in earnings)
            earning.PayoutAcceptance = PayoutAcceptanceStatus.Awaiting;
        var partner = await PartnerAsync(invoice, ct);
        if (partner != null)
        {
            Notify(partner, "Commission document ready", "Your referral commission document is ready. Review and approve it under Billing & Invoices.");
            var document = ReferralCommissionInvoiceFactory.Read(invoice.CommissionSnapshot);
            if (document != null)
                await NotifyStatementAsync(partner, invoice, document, ct);
        }

        await _db.SaveChangesAsync(ct);
        return ApiResult.Ok($"One invoice was generated for {window.PeriodLabel}.");
    }

    private async Task<int> AppendOpenEarningsAsync(
        Invoice invoice,
        User referrer,
        ReferralCommissionRules.PayoutWindow window,
        string? actorName,
        CancellationToken ct)
    {
        var candidates = await _db.ReferralEarnings
            .Include(e => e.Invoice)
            .Where(e => e.ReferrerUserId == referrer.Id
                && e.Status == "Pending"
                && e.Amount > 0
                && e.PayoutAcceptance == null
                && e.PayoutInvoiceId == null)
            .ToListAsync(ct);
        var inWindow = candidates.Where(e => WindowFor(e).Reference == window.Reference).ToList();
        if (inWindow.Count == 0) return 0;

        var referredIds = inWindow.Where(e => e.ReferredUserId != null).Select(e => e.ReferredUserId!.Value).Distinct().ToList();
        var paidUserIds = (await _db.Invoices.AsNoTracking()
            .Where(i => i.UserId != null && referredIds.Contains(i.UserId.Value)
                && i.PaymentType != ReferralCommissionRules.PaymentType
                && (i.PaymentStatus == "Success" || i.PaymentStatus == "Paid"))
            .Select(i => i.UserId!.Value)
            .Distinct()
            .ToListAsync(ct)).ToHashSet();

        var existing = await _db.ReferralEarnings
            .Include(e => e.Invoice)
            .Where(e => e.PayoutInvoiceId == invoice.Id && e.Amount > 0 && e.Status != "Rejected")
            .ToListAsync(ct);
        var taken = existing.Where(e => e.ReferredUserId != null).Select(e => e.ReferredUserId!.Value).ToHashSet();
        var fresh = inWindow
            .Where(e => e.ReferredUserId is int id && paidUserIds.Contains(id) && taken.Add(id))
            .ToList();
        if (fresh.Count == 0) return 0;

        var allIds = existing.Concat(fresh).Where(e => e.ReferredUserId != null).Select(e => e.ReferredUserId!.Value).Distinct().ToList();
        var people = await _db.Users.AsNoTracking()
            .Where(u => allIds.Contains(u.Id))
            .Select(u => new { u.Id, u.UserCode, u.FirstName, u.LastName })
            .ToListAsync(ct);
        var peopleById = people.ToDictionary(u => u.Id);
        var lines = existing.Concat(fresh)
            .OrderBy(e => e.ReferralDate)
            .ThenBy(e => e.Id)
            .Select(e =>
            {
                peopleById.TryGetValue(e.ReferredUserId ?? 0, out var person);
                var name = person == null ? e.ReferredEmail : $"{person.FirstName} {person.LastName}".Trim();
                return ReferralCommissionInvoiceFactory.LineFrom(e, name, person?.UserCode);
            })
            .ToList();
        var history = await _db.ReferralEarnings.AsNoTracking()
            .Where(e => e.ReferrerUserId == referrer.Id && e.Amount > 0 && e.Status != "Rejected")
            .Select(e => new { e.ReferralDate, e.Amount })
            .ToListAsync(ct);
        var prior = history
            .Where(e =>
            {
                var day = DateOnly.FromDateTime(e.ReferralDate);
                return day >= window.FinancialYearStart && day < window.Start;
            })
            .Sum(e => e.Amount);
        var verification = await _db.FranchiseVerifications.AsNoTracking()
            .Where(v => v.UserId == referrer.Id)
            .OrderByDescending(v => v.Id)
            .FirstOrDefaultAsync(ct);
        var previous = ReferralCommissionInvoiceFactory.Read(invoice.CommissionSnapshot);
        var document = ReferralCommissionInvoiceFactory.Create(
            invoice.InvoiceNumber,
            invoice.InvoiceDate,
            referrer,
            verification,
            _app.Company,
            window,
            lines,
            prior,
            previous);
        ApplyCommissionTax(document);
        invoice.ServiceDescription = document.EarningsPeriod;
        invoice.UpdatedAt = AppClock.Now;
        ReferralCommissionInvoiceFactory.ApplyMoney(invoice, document);

        foreach (var earning in fresh)
        {
            earning.PayoutInvoiceId = invoice.Id;
            earning.PayoutAcceptance = PayoutAcceptanceStatus.Awaiting;
        }

        var actor = string.IsNullOrWhiteSpace(actorName) ? "Admin" : actorName.Trim();
        PayoutWorkflow.Record(
            _db, invoice, invoice.PayoutStatus ?? PayoutWorkflowStatus.AwaitingPartnerApproval, null, actor,
            "New referral sales in this date range were added to this invoice.", AppClock.Now);
        if (invoice.PayoutStatus == PayoutWorkflowStatus.AwaitingPartnerApproval)
        {
            Notify(referrer, "Commission document updated", "New referral sales were added to your invoice for this date range. Review it under Billing & Invoices.");
            await NotifyStatementAsync(referrer, invoice, document, ct);
        }

        await _db.SaveChangesAsync(ct);
        return fresh.Count;
    }

    private static bool CanAcceptMoreSales(string? status) =>
        PayoutWorkflowStatus.IsOpenDraft(status)
        || status is PayoutWorkflowStatus.AwaitingPartnerApproval
            or PayoutWorkflowStatus.CorrectionRequired
            or PayoutWorkflowStatus.AwaitingPartnerResubmission;

    public Task<ApiResult> ApproveInternallyAsync(int invoiceId, string? actorName, CancellationToken ct = default) =>
        MoveAsync(invoiceId, actorName, ct, PayoutWorkflowStatus.PendingInternalApproval, async (invoice, actor, now) =>
        {
            PayoutWorkflow.Record(_db, invoice, PayoutWorkflowStatus.InternalApproved, null, actor, "Internal finance pre-approval.", now);
            PayoutWorkflow.Record(_db, invoice, PayoutWorkflowStatus.AwaitingPartnerApproval, null, actor, "Sent to the partner for approval.", now);
            var earnings = await _db.ReferralEarnings.Where(e => e.PayoutInvoiceId == invoice.Id).ToListAsync(ct);
            foreach (var earning in earnings)
                earning.PayoutAcceptance = PayoutAcceptanceStatus.Awaiting;
            var partner = await PartnerAsync(invoice, ct);
            if (partner != null)
            {
                Notify(partner, "Commission document ready", "Your referral commission document is ready. Review and approve it under Billing & Invoices.");
                var document = ReferralCommissionInvoiceFactory.Read(invoice.CommissionSnapshot);
                if (document != null)
                    await NotifyStatementAsync(partner, invoice, document, ct);
            }
            return "Internal approval recorded. The partner can now review the document.";
        });

    public async Task<ApiResult> ApprovePostponedCycleAsync(int invoiceId, string? actorName, CancellationToken ct = default)
    {
        var invoice = await _db.Invoices.FirstOrDefaultAsync(
            i => i.Id == invoiceId && i.PaymentType == ReferralCommissionRules.PaymentType, ct);
        if (invoice == null) return ApiResult.Fail("Payout document was not found.");
        if (invoice.PayoutStatus != PayoutWorkflowStatus.PostponedToNextCycle)
            return ApiResult.Fail("Only a postponed invoice can be approved onto the next bill cycle.");
        if (!TryInvoiceWindow(invoice, out var window))
            return ApiResult.Fail("This invoice has no bill cycle.");

        var next = ReferralCommissionRules.Next(window);
        var taken = await _db.Invoices.AnyAsync(i =>
            i.Id != invoice.Id
            && i.UserId == invoice.UserId
            && i.PaymentType == ReferralCommissionRules.PaymentType
            && i.ReferenceNumber == next.Reference, ct);
        if (taken)
            return ApiResult.Fail("The next bill cycle already has an invoice for this partner.");

        var number = invoice.InvoiceNumber;
        invoice.ReferenceNumber = next.Reference;
        invoice.ServiceDescription = next.PeriodLabel;
        var document = ReferralCommissionInvoiceFactory.Read(invoice.CommissionSnapshot);
        if (document != null)
        {
            document.InvoiceNumber = number;
            document.EarningsPeriod = next.PeriodLabel;
            document.PayoutCycle = next.CycleLabel;
            document.FinancialYear = next.FinancialYearLabel;
            ReferralCommissionInvoiceFactory.ApplyMoney(invoice, document);
        }

        var earnings = await _db.ReferralEarnings
            .Where(e => e.ReferrerUserId == invoice.UserId
                && e.Status != "Rejected"
                && (e.PayoutInvoiceId == invoice.Id
                    || (e.PayoutInvoiceId == null && e.DeferredPayoutKey == next.Key)))
            .ToListAsync(ct);
        foreach (var earning in earnings)
        {
            earning.PayoutInvoiceId = invoice.Id;
            earning.DeferredPayoutKey = next.Key;
            earning.PayoutAcceptance = PayoutAcceptanceStatus.Awaiting;
        }

        var actor = string.IsNullOrWhiteSpace(actorName) ? "Finance" : actorName.Trim();
        var now = AppClock.Now;
        PayoutWorkflow.Record(
            _db, invoice, PayoutWorkflowStatus.InternalApproved, null, actor,
            "Admin approved the postponed invoice for the next bill cycle. The invoice number stays the same.", now);
        PayoutWorkflow.Record(
            _db, invoice, PayoutWorkflowStatus.AwaitingPartnerApproval, null, actor,
            "Bill cycle updated to " + next.BillCycleDate + ".", now);
        var partner = await PartnerAsync(invoice, ct);
        if (partner != null)
        {
            Notify(partner, "Payout moved to the next cycle", $"{number} was approved for the bill cycle {next.BillCycleDate}. Review the same invoice under Billing & Invoices.");
            if (document != null)
                await NotifyStatementAsync(partner, invoice, document, ct);
        }

        await _db.SaveChangesAsync(ct);
        return ApiResult.Ok($"{number} now uses the bill cycle {next.BillCycleDate}.");
    }

    public Task<ApiResult> ApproveFinallyAsync(int invoiceId, string? actorName, CancellationToken ct = default) =>
        MoveAsync(invoiceId, actorName, ct, PayoutWorkflowStatus.PendingFinalAdminApproval, async (invoice, actor, now) =>
        {
            var partner = await PartnerAsync(invoice, ct);
            var bank = partner == null ? null : await _db.UserBankDetails.AsNoTracking().FirstOrDefaultAsync(b => b.UserId == partner.Id, ct);
            if (!PayoutWorkflow.BankCanReceive(bank?.AccountNumber, bank?.IfscCode, bank?.UpiId))
            {
                PayoutWorkflow.Record(_db, invoice, PayoutWorkflowStatus.OnHold, null, actor, PayoutWorkflow.BankHoldReason, now);
                NotifyFinance("Payout on hold", $"{invoice.InvoiceNumber} is on hold because the partner bank details failed verification.");
                return "Payout held. Bank details are missing or failed verification.";
            }

            PayoutWorkflow.Record(_db, invoice, PayoutWorkflowStatus.FinalApproved, null, actor, "Final finance approval.", now);
            PayoutWorkflow.Record(_db, invoice, PayoutWorkflowStatus.PayoutScheduled, null, actor, "Payout scheduled for the payout calendar date.", now);
            if (partner != null)
            {
                var document = ReferralCommissionInvoiceFactory.Read(invoice.CommissionSnapshot);
                Notify(partner, "Payout scheduled", "Your referral commission was approved and the payout is scheduled.");
                await _mail.TrySendAsync(
                    EmailLibraryCatalog.ReferralApproved,
                    partner.Email,
                    new Dictionary<string, string?>
                    {
                        ["first_name"] = string.IsNullOrWhiteSpace(partner.FirstName) ? "there" : partner.FirstName,
                        ["earnings_period"] = document?.EarningsPeriod ?? invoice.ServiceDescription,
                        ["initial_sale"] = document == null ? "" : EmailLibraryMessages.Inr(document.GrossCommission),
                        ["renewal_benefit"] = "—",
                        ["renewal_transactions"] = "—",
                        ["renewal_amount"] = "—",
                        ["total_gross"] = document == null ? "" : EmailLibraryMessages.Inr(document.GrossCommission),
                        ["approved_net_amount"] = EmailLibraryMessages.Inr(document?.NetPayable ?? invoice.FinalAmount),
                        ["payout_date"] = document == null ? "" : PayoutDateLabel(invoice),
                        ["payout_reference"] = invoice.InvoiceNumber,
                        ["document_link"] = _mail.Page("tax-invoice"),
                    },
                    EmailReplyMailbox.Billing,
                    ct);
            }
            return "Final approval recorded and the payout is scheduled.";
        });

    public Task<ApiResult> MarkCorrectionReadyAsync(int invoiceId, string? actorName, CancellationToken ct = default) =>
        MoveAsync(invoiceId, actorName, ct, PayoutWorkflowStatus.CorrectionRequired, async (invoice, actor, now) =>
        {
            PayoutWorkflow.Record(_db, invoice, PayoutWorkflowStatus.AwaitingPartnerResubmission, null, actor, "The corrected document is ready for the partner.", now);
            var partner = await PartnerAsync(invoice, ct);
            if (partner != null)
                Notify(partner, "Revised document ready", "The corrected referral commission document is ready for your approval.");
            return "The partner can review the revised document.";
        });

    public Task<ApiResult> MarkPaymentFailedAsync(int invoiceId, string? actorName, string? reason, CancellationToken ct = default) =>
        MoveAsync(invoiceId, actorName, ct, null, (invoice, actor, now) =>
        {
            if (invoice.PayoutStatus is not (PayoutWorkflowStatus.PayoutScheduled or PayoutWorkflowStatus.PaymentProcessing))
                return Task.FromResult<string?>(null);
            var note = string.IsNullOrWhiteSpace(reason) ? "Payment failed. Finance must verify it before a retry." : reason.Trim();
            PayoutWorkflow.Record(_db, invoice, PayoutWorkflowStatus.PaymentFailed, null, actor, note, now);
            NotifyFinance("Payout payment failed", $"{invoice.InvoiceNumber} failed. {note}");
            return Task.FromResult<string?>("Payment failed. The paid record was not deleted.");
        });

    public Task<ApiResult> RetryPaymentAsync(int invoiceId, string? actorName, CancellationToken ct = default) =>
        MoveAsync(invoiceId, actorName, ct, PayoutWorkflowStatus.PaymentFailed, (invoice, actor, now) =>
        {
            PayoutWorkflow.Record(_db, invoice, PayoutWorkflowStatus.PaymentProcessing, null, actor, "Finance verified the payment and released a retry.", now);
            return Task.FromResult<string?>("Payment can be retried.");
        });

    private async Task<ApiResult> MoveAsync(
        int invoiceId,
        string? actorName,
        CancellationToken ct,
        string? requiredStatus,
        Func<Invoice, string, DateTime, Task<string?>> action)
    {
        if (invoiceId <= 0) return ApiResult.Fail("Invalid payout.");
        var invoice = await _db.Invoices.FirstOrDefaultAsync(
            i => i.Id == invoiceId && i.PaymentType == ReferralCommissionRules.PaymentType, ct);
        if (invoice == null) return ApiResult.Fail("Payout document was not found.");
        if (invoice.PayoutStatus == PayoutWorkflowStatus.PaidSuccessfully)
            return ApiResult.Fail("This commission is already paid.");
        if (requiredStatus != null && invoice.PayoutStatus != requiredStatus)
            return ApiResult.Fail("This payout is not at the required step.");
        var actor = string.IsNullOrWhiteSpace(actorName) ? "Finance" : actorName.Trim();
        var message = await action(invoice, actor, AppClock.Now);
        if (message == null) return ApiResult.Fail("This payout cannot take that step.");
        await _db.SaveChangesAsync(ct);
        return ApiResult.Ok(message);
    }

}
