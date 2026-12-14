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
    public async Task<ApiResult<IReadOnlyList<PayoutInvoiceDto>>> ListAsync(string email, CancellationToken ct = default)
    {
        var user = await FindAsync(email, ct);
        if (user == null) return ApiResult<IReadOnlyList<PayoutInvoiceDto>>.Fail("User not found.");
        await EnsureDueAsync(user.Id, ct);

        var rows = await _db.ReferralEarnings.AsNoTracking()
            .Where(e => e.ReferrerUserId == user.Id && e.PayoutInvoiceId != null && e.PayoutAcceptance == PayoutAcceptanceStatus.Awaiting)
            .Join(_db.Invoices.AsNoTracking(), e => e.PayoutInvoiceId, i => i.Id, (e, i) => new
            {
                e.Id,
                InvoiceId = i.Id,
                i.InvoiceNumber,
                e.Amount,
                Acceptance = e.PayoutAcceptance ?? PayoutAcceptanceStatus.Awaiting,
                e.ReferredEmail,
            })
            .ToListAsync(ct);
        IReadOnlyList<PayoutInvoiceDto> list = rows
            .GroupBy(r => r.InvoiceId)
            .Select(g => new PayoutInvoiceDto(
                g.Min(r => r.Id),
                g.Key,
                g.First().InvoiceNumber,
                g.Sum(r => r.Amount),
                g.First().Acceptance,
                g.Count() == 1 ? g.First().ReferredEmail : null))
            .ToList();
        return ApiResult<IReadOnlyList<PayoutInvoiceDto>>.Ok(list);
    }

    public async Task<ApiResult<IReadOnlyList<CommissionInvoiceRowDto>>> ListCommissionInvoicesAsync(
        string email, CancellationToken ct = default)
    {
        var user = await FindAsync(email, ct);
        if (user == null) return ApiResult<IReadOnlyList<CommissionInvoiceRowDto>>.Fail("User not found.");
        if (!PortalMenu.Allows(user, PortalMenu.TaxInvoice))
            return ApiResult<IReadOnlyList<CommissionInvoiceRowDto>>.Fail("Billing & Invoices opens after document verification.");

        await EnsureDueAsync(user.Id, ct);
        var invoices = await _db.Invoices.AsNoTracking()
            .Where(i => i.UserId == user.Id && i.PaymentType == ReferralCommissionRules.PaymentType)
            .OrderByDescending(i => i.InvoiceDate)
            .ThenByDescending(i => i.Id)
            .ToListAsync(ct);
        var links = await _db.ReferralEarnings.AsNoTracking()
            .Where(e => e.ReferrerUserId == user.Id && e.PayoutInvoiceId != null)
            .Select(e => new { e.Id, e.PayoutInvoiceId, e.PayoutAcceptance })
            .ToListAsync(ct);

        IReadOnlyList<CommissionInvoiceRowDto> rows = invoices.Select(invoice =>
        {
            var doc = ReferralCommissionInvoiceFactory.Read(invoice.CommissionSnapshot);
            var mine = links.Where(e => e.PayoutInvoiceId == invoice.Id).ToList();
            var status = string.IsNullOrWhiteSpace(invoice.PayoutStatus)
                ? invoice.PaymentStatus
                : invoice.PayoutStatus;
            if (!PayoutWorkflowStatus.ShownToPartner(status))
                return null;
            var awaiting = mine.FirstOrDefault(e => e.PayoutAcceptance == PayoutAcceptanceStatus.Awaiting);
            return new CommissionInvoiceRowDto(
                invoice.Id,
                awaiting?.Id ?? mine.FirstOrDefault()?.Id ?? 0,
                invoice.InvoiceNumber,
                doc?.InvoiceDate ?? invoice.InvoiceDate.ToString("dd MMM yyyy", CultureInfo.InvariantCulture),
                doc?.EarningsPeriod ?? invoice.ServiceDescription,
                doc?.PayoutCycle ?? "",
                doc?.FinancialYear ?? "",
                doc?.NetPayable ?? invoice.FinalAmount,
                status);
        }).Where(row => row != null).Cast<CommissionInvoiceRowDto>().ToList();
        return ApiResult<IReadOnlyList<CommissionInvoiceRowDto>>.Ok(rows);
    }

    public async Task<ApiResult> AcceptAsync(string email, int earningId, CancellationToken ct = default)
    {
        var user = await FindAsync(email, ct);
        if (user == null) return ApiResult.Fail("User not found.");
        if (!CanReceivePayout(user))
            return ApiResult.Fail("Payout opens after your documents are approved.");

        var earning = await _db.ReferralEarnings.FirstOrDefaultAsync(
            e => e.Id == earningId && e.ReferrerUserId == user.Id, ct);
        if (earning?.PayoutInvoiceId is not int invoiceId)
            return ApiResult.Fail("This invoice is not waiting for your acceptance.");

        var invoice = await _db.Invoices.FirstOrDefaultAsync(i => i.Id == invoiceId, ct);
        if (invoice == null) return ApiResult.Fail("Invoice was not found.");
        if (!PayoutWorkflowStatus.PartnerCanDecide(invoice.PayoutStatus))
            return ApiResult.Fail("This invoice is not waiting for your approval.");
        if (invoice.PayoutStatus == PayoutWorkflowStatus.PaidSuccessfully)
            return ApiResult.Fail("This commission is already paid.");

        var siblings = await _db.ReferralEarnings
            .Where(e => e.PayoutInvoiceId == invoiceId && e.ReferrerUserId == user.Id)
            .ToListAsync(ct);
        var now = AppClock.Now;
        foreach (var row in siblings)
            row.PayoutAcceptance = PayoutAcceptanceStatus.Accepted;

        var document = ReferralCommissionInvoiceFactory.Read(invoice.CommissionSnapshot);
        if (document != null && string.IsNullOrWhiteSpace(document.ApprovedAt))
        {
            document.ApprovedAt = now.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture);
            document.ApprovedBy = user.Email;
            document.ApprovedName = user.FullName;
            document.InvoiceDate = now.ToString("dd MMM yyyy", CultureInfo.InvariantCulture);
            invoice.CommissionSnapshot = ReferralCommissionInvoiceFactory.Write(document);
            invoice.InvoiceDate = now;
        }

        PayoutWorkflow.Record(_db, invoice, PayoutWorkflowStatus.PartnerApproved, user.Id, user.FullName, "Partner approved the document.", now);
        PayoutWorkflow.Record(_db, invoice, PayoutWorkflowStatus.DocumentIssued, user.Id, user.FullName, "The invoice number and issue date are locked.", now);
        PayoutWorkflow.Record(_db, invoice, PayoutWorkflowStatus.PendingFinalAdminApproval, user.Id, user.FullName, "Waiting for final finance approval.", now);
        Notify(user, "Document approved", "Your referral commission document was issued and is waiting for final finance approval.");
        NotifyFinance("Partner approved a payout document", $"{user.FullName} approved {invoice.InvoiceNumber}. Final finance approval is pending.");
        await _db.SaveChangesAsync(ct);
        return ApiResult.Ok("Invoice approved. It is issued and waiting for final finance approval.");
    }

    public async Task<ApiResult> RejectAsync(string email, int earningId, string? reason, CancellationToken ct = default)
    {
        var user = await FindAsync(email, ct);
        if (user == null) return ApiResult.Fail("User not found.");
        var earning = await _db.ReferralEarnings.FirstOrDefaultAsync(
            e => e.Id == earningId && e.ReferrerUserId == user.Id, ct);
        if (earning?.PayoutInvoiceId is not int invoiceId)
            return ApiResult.Fail("This invoice is not waiting for your approval.");
        var invoice = await _db.Invoices.FirstOrDefaultAsync(i => i.Id == invoiceId, ct);
        if (invoice == null || !PayoutWorkflowStatus.PartnerCanDecide(invoice.PayoutStatus))
            return ApiResult.Fail("This invoice is not waiting for your approval.");

        var now = AppClock.Now;
        var note = string.IsNullOrWhiteSpace(reason) ? "Partner requested a correction." : reason.Trim();
        PayoutWorkflow.Record(_db, invoice, PayoutWorkflowStatus.CorrectionRequired, user.Id, user.FullName, note, now);
        NotifyFinance("Partner rejected a payout document", $"{user.FullName} requested a correction on {invoice.InvoiceNumber}. {note}");
        await _db.SaveChangesAsync(ct);
        return ApiResult.Ok("Correction request sent to finance.");
    }

}
