using System.Globalization;
using Microsoft.EntityFrameworkCore;
using MiniWebsite.Application.Admin.InvoicePayouts.Dtos;
using MiniWebsite.Application.Common.Extensions;
using MiniWebsite.Application.Common.Interfaces;
using MiniWebsite.Application.Common.Models;
using MiniWebsite.Application.Portal;
using MiniWebsite.Domain.Common;
using MiniWebsite.Domain.Entities;

namespace MiniWebsite.Application.Admin.InvoicePayouts;

public interface IAdminInvoicePayoutsService
{
    Task<ApiResult<InvoicePayoutPageDto>> ListAsync(int page, int pageSize, CancellationToken ct = default);
    Task<ApiResult> RecordPaymentAsync(int invoiceId, RecordInvoicePayoutRequest request, string? actorName, CancellationToken ct = default);
}

public class AdminInvoicePayoutsService : IAdminInvoicePayoutsService
{
    private static readonly string[] HiddenDrafts =
    [
        PayoutWorkflowStatus.CommissionCalculated,
        PayoutWorkflowStatus.EligibilityVerified,
        PayoutWorkflowStatus.DocumentPreviewGenerated,
        PayoutWorkflowStatus.PendingInternalApproval,
    ];

    private readonly IApplicationDbContext _db;

    public AdminInvoicePayoutsService(IApplicationDbContext db)
    {
        _db = db;
    }

    public async Task<ApiResult<InvoicePayoutPageDto>> ListAsync(int page, int pageSize, CancellationToken ct = default)
    {
        page = page < 1 ? 1 : page;
        pageSize = pageSize is < 1 or > 100 ? 10 : pageSize;

        var query = _db.Invoices.AsNoTracking()
            .Where(i => i.PaymentType == ReferralCommissionRules.PaymentType
                && i.PayoutStatus != null
                && i.PayoutStatus != ""
                && !HiddenDrafts.Contains(i.PayoutStatus));

        var total = await query.CountAsync(ct);
        var invoices = await query
            .OrderByDescending(i => i.InvoiceDate)
            .ThenByDescending(i => i.Id)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(ct);

        if (invoices.Count == 0)
            return ApiResult<InvoicePayoutPageDto>.Ok(new InvoicePayoutPageDto([], total, page, pageSize));

        var invoiceIds = invoices.Select(i => i.Id).ToList();
        var userIds = invoices.Where(i => i.UserId != null).Select(i => i.UserId!.Value).Distinct().ToList();
        var users = await _db.Users.AsNoTracking()
            .Where(u => userIds.Contains(u.Id))
            .Select(u => new { u.Id, u.UserCode, u.Email })
            .ToListAsync(ct);
        var userById = users.ToDictionary(u => u.Id);
        var banks = await _db.UserBankDetails.AsNoTracking()
            .Where(b => userIds.Contains(b.UserId))
            .ToListAsync(ct);
        var bankByUser = banks.GroupBy(b => b.UserId).ToDictionary(g => g.Key, g => g.OrderByDescending(b => b.Id).First());
        var earnings = await _db.ReferralEarnings.AsNoTracking()
            .Where(e => e.PayoutInvoiceId != null && invoiceIds.Contains(e.PayoutInvoiceId.Value) && e.Status != "Rejected")
            .Select(e => new { e.Id, PayoutId = e.PayoutInvoiceId!.Value, e.InvoiceId, e.ReferredUserId, e.ReferralDate })
            .ToListAsync(ct);
        var referredIds = earnings.Where(e => e.ReferredUserId != null).Select(e => e.ReferredUserId!.Value).Distinct().ToList();
        var linkedSaleIds = earnings.Where(e => e.InvoiceId != null).Select(e => e.InvoiceId!.Value).Distinct().ToList();
        var sales = await _db.Invoices.AsNoTracking()
            .Where(i => i.PaymentType != ReferralCommissionRules.PaymentType
                && ((i.UserId != null && referredIds.Contains(i.UserId.Value)) || linkedSaleIds.Contains(i.Id)))
            .Select(i => new { i.Id, i.UserId, i.InvoiceDate, i.TotalAmount })
            .ToListAsync(ct);
        var saleById = sales.ToDictionary(i => i.Id);
        var salesByUser = sales
            .Where(i => i.UserId != null)
            .GroupBy(i => i.UserId!.Value)
            .ToDictionary(g => g.Key, g => g.Select(i => (i.Id, i.InvoiceDate)).ToList());
        var earningIds = earnings.Select(e => e.Id).ToList();
        var payments = earningIds.Count == 0
            ? []
            : await _db.ReferralPayments.AsNoTracking()
                .Where(p => earningIds.Contains(p.ReferralEarningId))
                .ToListAsync(ct);
        var paymentsByInvoice = earnings
            .GroupBy(e => e.PayoutId)
            .ToDictionary(
                g => g.Key,
                g => payments.Where(p => g.Any(e => e.Id == p.ReferralEarningId)).OrderByDescending(p => p.PaymentDate).ToList());
        var events = await _db.PayoutStatusEvents.AsNoTracking()
            .Where(e => invoiceIds.Contains(e.InvoiceId))
            .OrderByDescending(e => e.CreatedAt)
            .ThenByDescending(e => e.Id)
            .ToListAsync(ct);
        var eventsByInvoice = events.GroupBy(e => e.InvoiceId).ToDictionary(g => g.Key, g => g.ToList());

        var rows = invoices.Select(invoice =>
        {
            var document = ReferralCommissionInvoiceFactory.Read(invoice.CommissionSnapshot);
            userById.TryGetValue(invoice.UserId ?? 0, out var user);
            bankByUser.TryGetValue(invoice.UserId ?? 0, out var bank);
            eventsByInvoice.TryGetValue(invoice.Id, out var history);
            paymentsByInvoice.TryGetValue(invoice.Id, out var paid);
            var paidOn = invoice.PaymentDate ?? history?.FirstOrDefault(e => e.Status == PayoutWorkflowStatus.PaidSuccessfully)?.CreatedAt;
            var status = DisplayStatus(invoice.PayoutStatus, paidOn);
            var latestPayment = paid?.FirstOrDefault();
            var seenOrders = new HashSet<int>();
            decimal orderTotal = 0;
            foreach (var earning in earnings.Where(e => e.PayoutId == invoice.Id))
            {
                var candidates = earning.ReferredUserId is int referredId && salesByUser.TryGetValue(referredId, out var userSales)
                    ? userSales
                    : [];
                var saleId = ReferralOrderMatching.ResolveInvoiceId(earning.InvoiceId, earning.ReferralDate, candidates);
                if (saleId is int id && seenOrders.Add(id) && saleById.TryGetValue(id, out var sale))
                    orderTotal += sale.TotalAmount;
            }
            var payoutDetails = latestPayment == null
                ? null
                : string.Join(" · ", new[]
                {
                    latestPayment.PaymentDate.ToString("dd MMM yyyy", CultureInfo.InvariantCulture),
                    latestPayment.PaymentMethod,
                    string.IsNullOrWhiteSpace(latestPayment.TransactionNumber) ? null : "UTR " + latestPayment.TransactionNumber.Trim(),
                    "₹" + (document?.NetPayable ?? invoice.FinalAmount).ToString("N2", CultureInfo.GetCultureInfo("en-IN")),
                }.Where(part => !string.IsNullOrWhiteSpace(part)));
            var comment = FirstText(latestPayment?.PaymentNotes, history?.FirstOrDefault()?.Reason);

            return new InvoicePayoutRowDto(
                invoice.Id,
                string.IsNullOrWhiteSpace(invoice.InvoiceNumber) ? invoice.Id.ToString(CultureInfo.InvariantCulture) : invoice.InvoiceNumber,
                PayoutAcceptanceService.BillCycleDate(invoice.ReferenceNumber),
                string.IsNullOrWhiteSpace(user?.UserCode) ? (invoice.UserId?.ToString(CultureInfo.InvariantCulture) ?? "—") : user!.UserCode,
                string.IsNullOrWhiteSpace(user?.Email) ? invoice.UserEmail ?? "—" : user!.Email,
                orderTotal,
                document?.NetPayable ?? invoice.FinalAmount,
                document?.TotalGst ?? invoice.CgstAmount + invoice.SgstAmount + invoice.IgstAmount,
                document?.Tds ?? 0,
                status,
                invoice.PayoutStatus == PayoutWorkflowStatus.CorrectionRequired,
                invoice.PayoutStatus == PayoutWorkflowStatus.PendingFinalAdminApproval,
                invoice.PayoutStatus is PayoutWorkflowStatus.PayoutScheduled or PayoutWorkflowStatus.PaymentProcessing,
                invoice.PayoutStatus == PayoutWorkflowStatus.PostponedToNextCycle,
                (history ?? []).Select(e => new InvoicePayoutHistoryDto(
                    DisplayStatus(e.Status, e.Status == PayoutWorkflowStatus.PaidSuccessfully ? e.CreatedAt : null),
                    e.ActorName,
                    e.Reason,
                    e.CreatedAt.ToString("dd MMM yyyy HH:mm", CultureInfo.InvariantCulture))).ToList(),
                new InvoicePayoutPaymentDto(
                    bank?.AccountHolderName,
                    bank?.AccountNumber,
                    bank?.IfscCode,
                    bank?.BankName,
                    bank?.UpiId,
                    bank?.UpiName,
                    status,
                    payoutDetails,
                    comment));
        }).ToList();

        return ApiResult<InvoicePayoutPageDto>.Ok(new InvoicePayoutPageDto(rows, total, page, pageSize));
    }

    public async Task<ApiResult> RecordPaymentAsync(
        int invoiceId, RecordInvoicePayoutRequest request, string? actorName, CancellationToken ct = default)
    {
        if (invoiceId <= 0) return ApiResult.Fail("Invalid invoice.");
        if (string.IsNullOrWhiteSpace(request.TransactionNumber))
            return ApiResult.Fail("Transaction number is required.");
        if (string.IsNullOrWhiteSpace(request.PaymentMethod))
            return ApiResult.Fail("Payment method is required.");

        var invoice = await _db.Invoices.FirstOrDefaultAsync(
            i => i.Id == invoiceId && i.PaymentType == ReferralCommissionRules.PaymentType, ct);
        if (invoice == null) return ApiResult.Fail("Invoice was not found.");
        if (invoice.PayoutStatus == PayoutWorkflowStatus.PaidSuccessfully)
            return ApiResult.Fail("This payout is already paid.");
        if (invoice.PayoutStatus is not (PayoutWorkflowStatus.PayoutScheduled or PayoutWorkflowStatus.PaymentProcessing))
            return ApiResult.Fail("Schedule the payout before recording the payment.");

        var earnings = await _db.ReferralEarnings.Where(e => e.PayoutInvoiceId == invoice.Id).ToListAsync(ct);
        var actor = string.IsNullOrWhiteSpace(actorName) ? "Finance" : actorName.Trim();
        var now = AppClock.Now;
        var note = string.IsNullOrWhiteSpace(request.Comment) ? "" : request.Comment.Trim();
        foreach (var earning in earnings.Where(e => e.Status != "Paid"))
        {
            _db.ReferralPayments.Add(new ReferralPayment
            {
                ReferralEarningId = earning.Id,
                Amount = earning.Amount,
                TransactionNumber = request.TransactionNumber.Trim(),
                PaymentMethod = request.PaymentMethod.Trim(),
                PaymentNotes = note,
                PaymentDate = now,
                ProcessedBy = actor,
            });
            earning.Status = "Paid";
            earning.PaymentDate = now;
            earning.PayoutAcceptance = PayoutAcceptanceStatus.Processed;
        }

        var reason = "UTR " + request.TransactionNumber.Trim()
            + (note.Length == 0 ? "" : ". " + note);
        PayoutWorkflow.Record(_db, invoice, PayoutWorkflowStatus.PaidSuccessfully, null, actor, reason, now);
        invoice.PaymentStatus = "Paid";
        invoice.PaymentDate = now;
        invoice.UpdatedAt = now;
        await _db.SaveChangesAsync(ct);
        return ApiResult.Ok("Payment recorded.");
    }

    public static string DisplayStatus(string? status, DateTime? paidOn)
    {
        return status switch
        {
            PayoutWorkflowStatus.AwaitingPartnerApproval or PayoutWorkflowStatus.InternalApproved
                => "Ready for Review(User)",
            PayoutWorkflowStatus.PartnerApproved
                or PayoutWorkflowStatus.DocumentIssued
                or PayoutWorkflowStatus.PendingFinalAdminApproval
                or PayoutWorkflowStatus.FinalApproved
                => "Inv. Approved(User)",
            PayoutWorkflowStatus.CorrectionRequired => "Inv. Rejected(User)",
            PayoutWorkflowStatus.AwaitingPartnerResubmission => "Ready For Reviews(Issue Resolved)",
            PayoutWorkflowStatus.PayoutScheduled or PayoutWorkflowStatus.PaymentProcessing
                => "Payout Scheduled(Admin)",
            PayoutWorkflowStatus.PaidSuccessfully
                => "Amt Paid - " + (paidOn ?? AppClock.Now).ToString("dd MMM yyyy", CultureInfo.InvariantCulture),
            PayoutWorkflowStatus.OnHold => "On Hold",
            PayoutWorkflowStatus.PaymentFailed => "Payment Failed",
            _ => string.IsNullOrWhiteSpace(status) ? "—" : status,
        };
    }

    private static string? FirstText(params string?[] values)
    {
        foreach (var value in values)
        {
            if (!string.IsNullOrWhiteSpace(value)) return value.Trim();
        }
        return null;
    }
}
