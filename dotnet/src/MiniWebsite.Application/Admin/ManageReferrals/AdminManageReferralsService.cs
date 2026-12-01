using System.Globalization;
using Microsoft.EntityFrameworkCore;
using MiniWebsite.Application.Admin.EmailTemplates;
using MiniWebsite.Application.Admin.InvoicePayouts;
using MiniWebsite.Application.Admin.ManageReferrals.Dtos;
using MiniWebsite.Application.Common.Interfaces;
using MiniWebsite.Application.Common.Models;
using MiniWebsite.Application.Portal;
using MiniWebsite.Domain.Common;
using MiniWebsite.Domain.Entities;
using MiniWebsite.Domain.Enums;
using MiniWebsite.Application.Common;
using MiniWebsite.Application.Common.Extensions;

namespace MiniWebsite.Application.Admin.ManageReferrals;

public class AdminManageReferralsService : IAdminManageReferralsService
{
    private const int MaxCommentLength = 1000;

    private readonly IApplicationDbContext _db;
    private readonly IReferralEarningLookup _earnings;
    private readonly ILibraryEmailSender _mail;

    public AdminManageReferralsService(IApplicationDbContext db, IReferralEarningLookup earnings, ILibraryEmailSender mail)
    {
        _db = db;
        _earnings = earnings;
        _mail = mail;
    }

    public async Task<ApiResult<ManageReferralsPageDto>> ListAsync(ManageReferralsQuery query, CancellationToken ct = default)
    {
        await _earnings.PriceOpenPaidEarningsAsync(ct);
        query.Page = query.Page < 1 ? 1 : query.Page;
        query.PageSize = query.PageSize is < 1 or > 100 ? 10 : query.PageSize;

        var q = _db.ReferralEarnings.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(query.Search))
        {
            var s = query.Search.Trim().ToLower();
            var compact = s.Replace(" ", "");
            var matchedIds = _db.Users
                .Where(u => u.UserCode.Contains(compact))
                .Select(u => u.Id);
            q = q.Where(r =>
                r.ReferrerEmail.Contains(s)
                || r.ReferredEmail.Contains(s)
                || (r.CommissionCode != null && r.CommissionCode.Contains(s))
                || (r.PayoutInvoiceId != null && _db.Invoices.Any(i => i.Id == r.PayoutInvoiceId && i.InvoiceNumber.Contains(s)))
                || (r.ReferrerUserId != null && matchedIds.Contains(r.ReferrerUserId.Value))
                || (r.ReferredUserId != null && matchedIds.Contains(r.ReferredUserId.Value)));
        }

        var totalCount = await q.CountAsync(ct);
        var earnings = await q
            .OrderByDescending(r => r.Id)
            .Skip((query.Page - 1) * query.PageSize)
            .Take(query.PageSize)
            .ToListAsync(ct);

        if (earnings.Count == 0)
        {
            return ApiResult<ManageReferralsPageDto>.Ok(new ManageReferralsPageDto(
                [], totalCount, query.Page, query.PageSize));
        }

        var referredIds = earnings.Where(e => e.ReferredUserId != null).Select(e => e.ReferredUserId!.Value).Distinct().ToList();
        var allIds = earnings.Where(e => e.ReferrerUserId != null).Select(e => e.ReferrerUserId!.Value)
            .Concat(referredIds).Distinct().ToList();

        var codeById = await _db.Users.AsNoTracking()
            .Where(u => allIds.Contains(u.Id))
            .ToDictionaryAsync(u => u.Id, u => UserCodeGenerator.FormatDisplay(u.UserCode), ct);

        var linkedInvoiceIds = earnings.Where(e => e.InvoiceId != null).Select(e => e.InvoiceId!.Value).Distinct().ToList();
        var invoices = await _db.Invoices.AsNoTracking()
                .Where(i => (i.UserId != null && referredIds.Contains(i.UserId.Value)) || linkedInvoiceIds.Contains(i.Id))
                .Select(i => new OrderFacts(
                    i.Id,
                    i.UserId,
                    i.InvoiceDate,
                    i.ServiceName,
                    i.PlanName,
                    i.PaymentType,
                    i.PaymentStatus,
                    i.OriginalAmount,
                    i.PromoDiscount,
                    i.DiscountAmount,
                    i.SubTotal,
                    i.IgstAmount + i.CgstAmount + i.SgstAmount,
                    i.CgstAmount,
                    i.SgstAmount,
                    i.IgstAmount,
                    i.TotalAmount))
                .ToListAsync(ct);
        var invoiceById = invoices.ToDictionary(i => i.Id);
        var invoicesByUser = invoices
            .Where(i => i.UserId != null)
            .GroupBy(i => i.UserId!.Value)
            .ToDictionary(g => g.Key, g => g.Select(i => (i.Id, i.InvoiceDate)).ToList());

        var paidCardUsers = await CardSales.PaidUserIdsAsync(_db, referredIds, ct);

        var earningIds = earnings.Select(e => e.Id).ToList();
        var payments = await _db.ReferralPayments.AsNoTracking()
            .Where(p => earningIds.Contains(p.ReferralEarningId))
            .Select(p => new { p.ReferralEarningId, p.Amount, p.PaymentDate })
            .ToListAsync(ct);
        var paymentsByEarning = payments
            .GroupBy(p => p.ReferralEarningId)
            .ToDictionary(g => g.Key, g => (Paid: g.Sum(x => x.Amount), Last: g.Max(x => x.PaymentDate)));

        var referrerIds = earnings.Where(e => e.ReferrerUserId != null).Select(e => e.ReferrerUserId!.Value).Distinct().ToList();
        var docRows = await _db.FranchiseVerifications.AsNoTracking()
            .Where(v => referrerIds.Contains(v.UserId))
            .OrderByDescending(v => v.Id)
            .Select(v => new { v.UserId, v.Status })
            .ToListAsync(ct);
        var docByUser = new Dictionary<int, string>();
        foreach (var doc in docRows)
            docByUser.TryAdd(doc.UserId, doc.Status);

        var payoutInvoiceIds = earnings.Where(e => e.PayoutInvoiceId != null).Select(e => e.PayoutInvoiceId!.Value).Distinct().ToList();
        var payoutInvoices = await _db.Invoices.AsNoTracking()
            .Where(i => i.PaymentType == ReferralCommissionRules.PaymentType
                && ((i.UserId != null && referrerIds.Contains(i.UserId.Value)) || payoutInvoiceIds.Contains(i.Id)))
            .Select(i => new { i.Id, i.InvoiceNumber, UserId = i.UserId, i.ReferenceNumber, i.PayoutStatus, i.PaymentDate })
            .ToListAsync(ct);
        var fyEarnings = await _db.ReferralEarnings.AsNoTracking()
            .Where(e => e.ReferrerUserId != null
                && referrerIds.Contains(e.ReferrerUserId.Value)
                && e.Amount > 0
                && e.Status != "Rejected")
            .Select(e => new { e.Id, ReferrerId = e.ReferrerUserId!.Value, e.ReferralDate, e.Amount })
            .ToListAsync(ct);

        var rows = earnings.Select(e =>
        {
            var candidates = e.ReferredUserId is { } referredId ? invoicesByUser.GetValueOrDefault(referredId) : null;
            var orderId = ReferralOrderMatching.ResolveInvoiceId(e.InvoiceId, e.ReferralDate, candidates ?? []);
            var order = orderId is int id ? invoiceById.GetValueOrDefault(id) : null;

            paymentsByEarning.TryGetValue(e.Id, out var pay);
            var pending = Math.Max(0, e.Amount - pay.Paid);
            var isRejected = string.Equals(e.Status, "Rejected", StringComparison.OrdinalIgnoreCase);
            var isPaid = string.Equals(e.Status, "Paid", StringComparison.OrdinalIgnoreCase)
                         || (e.Amount > 0 && pending <= 0);
            var customerPaid = (e.ReferredUserId is { } paidCheckId && paidCardUsers.Contains(paidCheckId))
                               || (order != null && IsPaid(order.PaymentStatus))
                               || isPaid
                               || pay.Paid > 0;

            var commission = isRejected
                ? "Rejected"
                : e.Amount <= 0 || !customerPaid
                    ? "Not Eligible"
                    : "Eligible";

            string sbStatus;
            string sbTone;
            if (isRejected)
            {
                sbStatus = "Rejected";
                sbTone = "danger";
            }
            else if (isPaid)
            {
                var paidOn = e.PaymentDate ?? (pay.Paid > 0 ? pay.Last : (DateTime?)null);
                sbStatus = paidOn.HasValue
                    ? "Paid on " + paidOn.Value.ToString("dd-MM-yyyy", CultureInfo.InvariantCulture)
                    : "Paid";
                sbTone = "ok";
            }
            else
            {
                sbStatus = "Pending";
                sbTone = "warn";
            }

            var isRenewal = order?.PaymentType?.Contains("renew", StringComparison.OrdinalIgnoreCase) == true;
            var net = order == null
                ? 0
                : order.SubTotal > 0
                    ? order.SubTotal
                    : Math.Max(0, order.OriginalAmount - order.PromoDiscount - order.DiscountAmount);

            var documentStatus = "Not Submitted";
            if (e.ReferrerUserId is { } docUserId && docByUser.TryGetValue(docUserId, out var docStatus))
                documentStatus = MapDocumentStatus(docStatus);

            var window = ReferralCommissionRules.TryFromKey(e.DeferredPayoutKey, out var deferred)
                ? deferred
                : ReferralCommissionRules.ForSale(DateOnly.FromDateTime(e.ReferralDate));
            var payoutInvoice = e.PayoutInvoiceId is int payoutId
                ? payoutInvoices.FirstOrDefault(i => i.Id == payoutId)
                : payoutInvoices.FirstOrDefault(i => i.UserId == e.ReferrerUserId && i.ReferenceNumber == window.Reference);
            var (approval, approvalTone, canApprove) = PayoutApproval(commission, payoutInvoice?.PayoutStatus, payoutInvoice?.PaymentDate);

            var commissionGst = decimal.Round(e.Amount * 0.18m, 2, MidpointRounding.AwayFromZero);
            var priorFy = e.ReferrerUserId is int referrerForTds
                ? fyEarnings
                    .Where(other => other.ReferrerId == referrerForTds && other.Id != e.Id)
                    .Where(other =>
                    {
                        var saleDay = DateOnly.FromDateTime(e.ReferralDate);
                        var (fyStart, fyEnd) = ReferralCommissionRules.FinancialYearRange(saleDay);
                        var otherDay = DateOnly.FromDateTime(other.ReferralDate);
                        if (otherDay < fyStart || otherDay > fyEnd) return false;
                        return other.ReferralDate < e.ReferralDate
                            || (other.ReferralDate == e.ReferralDate && other.Id < e.Id);
                    })
                    .Sum(other => other.Amount)
                : 0m;
            var tds = ReferralCommissionRules.TdsFor(priorFy, e.Amount);
            var payable = e.Amount + commissionGst - tds;

            return new ManageReferralRowDto(
                e.Id,
                e.CommissionCode ?? "",
                e.ReferrerUserId is { } referrerCodeId ? codeById.GetValueOrDefault(referrerCodeId, "") : "",
                e.ReferrerEmail,
                e.ReferredUserId is { } referredCodeId ? codeById.GetValueOrDefault(referredCodeId, e.ReferredEmail) : e.ReferredEmail,
                e.ReferredEmail,
                order == null ? "" : Describe(order.ServiceName, order.PlanName),
                order == null ? "" : FormatNumber(order.OriginalAmount),
                order == null ? "" : FormatNumber(order.PromoDiscount),
                order == null ? "" : FormatNumber(net),
                order == null ? "" : FormatRupees(order.Gst),
                order == null ? "" : FormatRupees(order.TotalAmount),
                e.Amount,
                FormatRupees(isRenewal ? 0 : e.Amount),
                isRenewal ? FormatRupees(e.Amount) : "Not Applicable",
                commission,
                sbStatus,
                sbTone,
                pay.Paid,
                pending,
                commission == "Eligible" && pending > 0,
                pay.Paid > 0,
                e.AdminComment ?? "",
                order == null ? "" : FormatRupees(order.Cgst),
                order == null ? "" : FormatRupees(order.Sgst),
                order == null ? "" : FormatRupees(order.Igst),
                documentStatus,
                MapDocumentTone(documentStatus),
                FormatRupees(commissionGst),
                FormatRupees(tds),
                FormatRupees(payable),
                approval,
                approvalTone,
                payoutInvoice?.Id,
                string.IsNullOrWhiteSpace(payoutInvoice?.InvoiceNumber) ? null : payoutInvoice!.InvoiceNumber,
                window.PeriodLabel,
                canApprove);
        }).ToList();

        return ApiResult<ManageReferralsPageDto>.Ok(new ManageReferralsPageDto(
            rows, totalCount, query.Page, query.PageSize));
    }

    public async Task<ApiResult> UpdateCommentAsync(int referralId, string? comment, CancellationToken ct = default)
    {
        var text = (comment ?? "").Trim();
        if (text.Length > MaxCommentLength)
            return ApiResult.Fail($"Comment must be {MaxCommentLength} characters or fewer.");

        var earning = await _db.ReferralEarnings.FirstOrDefaultAsync(r => r.Id == referralId, ct);
        if (earning == null)
            return ApiResult.Fail("Commission not found.");

        earning.AdminComment = text.Length == 0 ? null : text;
        await _db.SaveChangesAsync(ct);
        return ApiResult.Ok("Comment saved.");
    }

    public async Task<ApiResult<ReferrerPaymentDetailsDto>> GetReferrerDetailsAsync(
        string referrerEmail,
        CancellationToken ct = default)
    {
        var email = Normalize(referrerEmail);
        if (string.IsNullOrWhiteSpace(email))
            return ApiResult<ReferrerPaymentDetailsDto>.Fail("Missing referrer email");

        var referrer = await _db.Users.AsNoTracking()
            .WhereRole(UserRole.Customer)
            .FirstOrDefaultAsync(u => u.Email == email, ct);

        var referrerId = await _db.FindUserIdAsync(email, ct);
        var earnings = referrerId == null
            ? []
            : await _db.ReferralEarnings.AsNoTracking()
                .Where(r => r.ReferrerUserId == referrerId)
                .OrderByDescending(r => r.ReferralDate)
                .ToListAsync(ct);

        var paidMap = await GetPaidAmountsByReferralIdsAsync(earnings.Select(e => e.Id).ToList(), ct);
        var referredIds = earnings.Where(e => e.ReferredUserId != null).Select(e => e.ReferredUserId!.Value).Distinct().ToList();

        var nameMap = await _db.Users.AsNoTracking()
            .Where(u => referredIds.Contains(u.Id))
            .ToDictionaryAsync(u => u.Id, u => u.FullName, ct);

        var cards = await _db.Cards.AsNoTracking()
            .Where(c => c.UserId != null && referredIds.Contains(c.UserId.Value))
            .OrderByDescending(c => c.Id)
            .ToListAsync(ct);
        var cardMap = new Dictionary<int, Card>();
        foreach (var c in cards)
            cardMap.TryAdd(c.UserId!.Value, c);
        var cardSales = await CardSales.ByCardIdAsync(_db, cards.Select(c => c.Id).ToList(), ct);

        var lines = earnings.Select(e =>
        {
            paidMap.TryGetValue(e.Id, out var paid);
            var pending = Math.Max(0, e.Amount - paid);
            Card? card = null;
            string? name = null;
            if (e.ReferredUserId is { } referredId)
            {
                cardMap.TryGetValue(referredId, out card);
                nameMap.TryGetValue(referredId, out name);
            }

            var sale = card == null ? CardSale.Unpaid : CardSales.For(cardSales, card.Id);
            string userPayLabel;
            string userPayTone;
            if (sale.Paid)
            {
                userPayTone = "ok";
                userPayLabel = sale.PaidOn is { } d
                    ? "Paid on " + d.ToString("dd-MM-yyyy", CultureInfo.InvariantCulture)
                    : "Paid";
            }
            else
            {
                userPayTone = "warn";
                userPayLabel = "Not Paid";
            }

            string statusLabel;
            string statusTone;
            if (pending <= 0)
            {
                statusLabel = "Fully Paid";
                statusTone = "ok";
            }
            else if (paid > 0)
            {
                statusLabel = "Partial";
                statusTone = "warn";
            }
            else
            {
                statusLabel = "Pending";
                statusTone = "warn";
            }

            return new ReferrerPaymentLineDto(
                e.Id,
                e.ReferredEmail,
                name ?? "Unknown",
                e.ReferralDate,
                userPayLabel,
                userPayTone,
                e.Amount,
                paid,
                pending,
                statusLabel,
                statusTone,
                pending > 0,
                paid > 0);
        }).ToList();

        return ApiResult<ReferrerPaymentDetailsDto>.Ok(new ReferrerPaymentDetailsDto(
            email,
            referrer?.FullName ?? email,
            lines));
    }

    public async Task<ApiResult<ReferralPaymentHistoryDto>> GetPaymentHistoryAsync(
        int referralId,
        CancellationToken ct = default)
    {
        var earning = await _db.ReferralEarnings.AsNoTracking()
            .FirstOrDefaultAsync(r => r.Id == referralId, ct);
        if (earning == null)
            return ApiResult<ReferralPaymentHistoryDto>.Fail("Referral not found");

        var referrer = earning.ReferrerUserId == null ? null : await _db.Users.AsNoTracking()
            .WhereRole(UserRole.Customer)
            .FirstOrDefaultAsync(u => u.Id == earning.ReferrerUserId, ct);
        var referred = earning.ReferredUserId == null ? null : await _db.Users.AsNoTracking()
            .FirstOrDefaultAsync(u => u.Id == earning.ReferredUserId, ct);

        var items = await LoadPaymentHistoryItemsAsync(referralId, ct);

        return ApiResult<ReferralPaymentHistoryDto>.Ok(new ReferralPaymentHistoryDto(
            referralId,
            referrer?.FullName ?? earning.ReferrerEmail,
            referred?.FullName ?? earning.ReferredEmail,
            earning.Amount,
            items));
    }

    public async Task<ApiResult> ProcessPaymentAsync(
        ProcessReferralPaymentRequest request,
        CancellationToken ct = default)
    {
        if (request.ReferralId <= 0)
            return ApiResult.Fail("Invalid referral id");
        if (request.Amount <= 0)
            return ApiResult.Fail("Amount must be greater than zero");
        if (string.IsNullOrWhiteSpace(request.TransactionNumber))
            return ApiResult.Fail("Transaction number is required");
        if (string.IsNullOrWhiteSpace(request.PaymentMethod))
            return ApiResult.Fail("Payment method is required");

        var earning = await _db.ReferralEarnings
            .FirstOrDefaultAsync(r => r.Id == request.ReferralId, ct);
        if (earning == null)
            return ApiResult.Fail("Referral not found");
        if (earning.Status == "Paid")
            return ApiResult.Fail("This commission is already paid.");

        var paidMapBefore = await GetPaidAmountsByReferralIdsAsync([request.ReferralId], ct);
        paidMapBefore.TryGetValue(request.ReferralId, out var alreadyPaid);
        if (alreadyPaid >= earning.Amount)
            return ApiResult.Fail("This commission is already paid.");

        var processedBy = string.IsNullOrWhiteSpace(request.ProcessedBy) ? "admin" : request.ProcessedBy.Trim();
        var now = AppClock.Now;
        Invoice? payout = null;
        if (earning.PayoutInvoiceId is int payoutId)
        {
            payout = await _db.Invoices.FirstOrDefaultAsync(i => i.Id == payoutId, ct);
            if (payout?.PayoutStatus == PayoutWorkflowStatus.PaidSuccessfully)
                return ApiResult.Fail("This commission is already paid.");
            if (payout?.PayoutStatus == PayoutWorkflowStatus.PaymentFailed)
                return ApiResult.Fail("Finance must verify the failed payment before it can be retried.");
            if (payout != null && payout.PayoutStatus != null
                && payout.PayoutStatus is not (PayoutWorkflowStatus.PayoutScheduled or PayoutWorkflowStatus.PaymentProcessing))
                return ApiResult.Fail("This payout is not scheduled for payment.");
            if (payout?.PayoutStatus == PayoutWorkflowStatus.PayoutScheduled)
                PayoutWorkflow.Record(_db, payout, PayoutWorkflowStatus.PaymentProcessing, null, processedBy, "Payment started.", now);
        }

        _db.ReferralPayments.Add(new ReferralPayment
        {
            ReferralEarningId = request.ReferralId,
            Amount = request.Amount,
            TransactionNumber = request.TransactionNumber.Trim(),
            PaymentMethod = request.PaymentMethod.Trim(),
            PaymentNotes = request.PaymentNotes ?? "",
            PaymentDate = now,
            ProcessedBy = processedBy,
        });

        await _db.SaveChangesAsync(ct);

        var paidMap = await GetPaidAmountsByReferralIdsAsync([request.ReferralId], ct);
        paidMap.TryGetValue(request.ReferralId, out var totalPaid);

        if (totalPaid >= earning.Amount)
        {
            earning.Status = "Paid";
            earning.PaymentDate = now;
            earning.PayoutAcceptance = PayoutAcceptanceStatus.Processed;
        }
        else
        {
            earning.Status = "Partial";
            earning.PaymentDate = null;
        }

        await _db.SaveChangesAsync(ct);
        if (earning.Status == "Paid" && payout != null)
        {
            var siblings = await _db.ReferralEarnings.AsNoTracking()
                .Where(e => e.PayoutInvoiceId == payout.Id)
                .Select(e => e.Status)
                .ToListAsync(ct);
            if (siblings.Count > 0 && siblings.All(status => status == "Paid")
                && payout.PayoutStatus != PayoutWorkflowStatus.PaidSuccessfully)
            {
                PayoutWorkflow.Record(_db, payout, PayoutWorkflowStatus.PaidSuccessfully, null, processedBy, "UTR " + request.TransactionNumber.Trim() + " recorded.", now);
                payout.PaymentStatus = "Paid";
                payout.PaymentDate = now;
                await _db.SaveChangesAsync(ct);
            }
        }
        if (earning.Status == "Paid")
            await NotifyPayoutProcessedAsync(earning, request, totalPaid, now, ct);
        return ApiResult.Ok($"Payment of ₹{request.Amount:N0} processed successfully");
    }

    private async Task NotifyPayoutProcessedAsync(
        ReferralEarning earning,
        ProcessReferralPaymentRequest request,
        decimal totalPaid,
        DateTime paidAt,
        CancellationToken ct)
    {
        if (earning.ReferrerUserId is not int referrerId) return;
        var referrer = await _db.Users.FirstOrDefaultAsync(u => u.Id == referrerId, ct);
        if (referrer == null) return;
        var bank = await _db.UserBankDetails.AsNoTracking()
            .FirstOrDefaultAsync(b => b.UserId == referrerId, ct);
        await _mail.TrySendAsync(
            EmailLibraryCatalog.ReferralPayout,
            referrer.Email,
            new Dictionary<string, string?>
            {
                ["first_name"] = string.IsNullOrWhiteSpace(referrer.FirstName) ? "there" : referrer.FirstName,
                ["earnings_period"] = earning.ReferralDate.ToString("MMMM yyyy", CultureInfo.GetCultureInfo("en-IN")),
                ["initial_sale"] = EmailLibraryMessages.Inr(earning.Amount),
                ["renewal_benefit"] = "—",
                ["total_gross"] = EmailLibraryMessages.Inr(earning.Amount),
                ["net_amount"] = EmailLibraryMessages.Inr(totalPaid),
                ["payment_date"] = EmailLibraryMessages.Date(paidAt),
                ["utr"] = request.TransactionNumber.Trim(),
                ["destination"] = EmailLibraryMessages.MaskDestination(bank?.AccountNumber, bank?.UpiId),
            },
            EmailReplyMailbox.Billing,
            ct);
    }

    public async Task<ApiResult<ManageReferralBankDetailsDto>> GetBankDetailsAsync(
        string userEmail,
        CancellationToken ct = default)
    {
        var email = Normalize(userEmail);
        if (string.IsNullOrWhiteSpace(email))
            return ApiResult<ManageReferralBankDetailsDto>.Fail("Missing user email");

        try
        {
            var userId = await _db.FindUserIdAsync(email, ct);
            var row = userId == null ? null : await _db.UserBankDetails.AsNoTracking()
                .FirstOrDefaultAsync(b => b.UserId == userId, ct);

            return ApiResult<ManageReferralBankDetailsDto>.Ok(new ManageReferralBankDetailsDto(
                email,
                row?.AccountHolderName,
                row?.AccountNumber,
                row?.IfscCode,
                row?.BankName,
                row?.UpiId,
                row?.UpiName));
        }
        catch (Exception ex)
        {
            return ApiResult<ManageReferralBankDetailsDto>.Fail("Unable to load bank details: " + ex.Message);
        }
    }

    private async Task<Dictionary<int, decimal>> GetPaidAmountsByReferralIdsAsync(
        List<int> referralIds,
        CancellationToken ct)
    {
        var map = referralIds.ToDictionary(id => id, _ => 0m);
        if (referralIds.Count == 0) return map;

        try
        {
            var rows = await _db.ReferralPayments.AsNoTracking()
                .Where(p => referralIds.Contains(p.ReferralEarningId))
                .GroupBy(p => p.ReferralEarningId)
                .Select(g => new { ReferralId = g.Key, Paid = g.Sum(x => x.Amount) })
                .ToListAsync(ct);

            foreach (var r in rows)
                map[r.ReferralId] = r.Paid;
        }
        catch
        {
            // table may be missing in some envs
        }

        return map;
    }

    private async Task<IReadOnlyList<ReferralPaymentHistoryItemDto>> LoadPaymentHistoryItemsAsync(
        int referralId,
        CancellationToken ct)
    {
        try
        {
            var rows = await _db.ReferralPayments.AsNoTracking()
                .Where(p => p.ReferralEarningId == referralId)
                .OrderByDescending(p => p.PaymentDate)
                .ToListAsync(ct);

            return rows.Select(r => new ReferralPaymentHistoryItemDto(
                r.PaymentDate,
                r.Amount,
                r.TransactionNumber ?? "",
                r.PaymentMethod ?? "",
                r.PaymentNotes,
                r.ProcessedBy ?? "")).ToList();
        }
        catch
        {
            return [];
        }
    }

    private static bool IsPaid(string? status) =>
        string.Equals(status, "Success", StringComparison.OrdinalIgnoreCase)
        || string.Equals(status, "Paid", StringComparison.OrdinalIgnoreCase);

    private static string Describe(string? serviceName, string? planName)
    {
        var name = (serviceName ?? "").Trim();
        var plan = (planName ?? "").Trim();
        if (plan.Length == 0 || name.Contains(plan, StringComparison.OrdinalIgnoreCase))
            return name;
        return name.Length == 0 ? plan : $"{name} ({plan})";
    }

    private static string FormatNumber(decimal value)
    {
        var rounded = decimal.Round(value, 2);
        return rounded == decimal.Truncate(rounded)
            ? decimal.Truncate(rounded).ToString(CultureInfo.InvariantCulture)
            : rounded.ToString("0.00", CultureInfo.InvariantCulture);
    }

    private static string FormatRupees(decimal value) => "₹ " + FormatNumber(value);

    private static string Normalize(string? value) => (value ?? "").Trim().ToLowerInvariant();

    private sealed record OrderFacts(
        int Id,
        int? UserId,
        DateTime InvoiceDate,
        string? ServiceName,
        string? PlanName,
        string? PaymentType,
        string? PaymentStatus,
        decimal OriginalAmount,
        decimal PromoDiscount,
        decimal DiscountAmount,
        decimal SubTotal,
        decimal Gst,
        decimal Cgst,
        decimal Sgst,
        decimal Igst,
        decimal TotalAmount);

    private static string MapDocumentStatus(string? status) => (status ?? "").Trim().ToLowerInvariant() switch
    {
        "submitted" or "pending review" => "Submitted for Verification",
        "under review" => "Under Review",
        "approved" or "verified" => "Approved",
        "resubmission" or "resubmission required" or "resubmit" or "correction required" => "Correction Required",
        "rejected" => "Rejected",
        _ => "Not Submitted",
    };

    private static string MapDocumentTone(string label) => label switch
    {
        "Approved" => "ok",
        "Rejected" => "danger",
        "Submitted for Verification" or "Under Review" or "Correction Required" => "warn",
        _ => "neutral",
    };

    private static (string Label, string Tone, bool CanApprove) PayoutApproval(
        string commission, string? payoutStatus, DateTime? paidOn)
    {
        if (string.IsNullOrWhiteSpace(payoutStatus) || PayoutWorkflowStatus.IsOpenDraft(payoutStatus))
            return ("Pending", "warn", commission == "Eligible");

        var label = AdminInvoicePayoutsService.DisplayStatus(payoutStatus, paidOn);
        var tone = payoutStatus switch
        {
            PayoutWorkflowStatus.PaidSuccessfully
                or PayoutWorkflowStatus.PartnerApproved
                or PayoutWorkflowStatus.DocumentIssued
                or PayoutWorkflowStatus.PendingFinalAdminApproval
                or PayoutWorkflowStatus.FinalApproved
                or PayoutWorkflowStatus.PayoutScheduled
                or PayoutWorkflowStatus.PaymentProcessing
                => "ok",
            PayoutWorkflowStatus.CorrectionRequired
                or PayoutWorkflowStatus.Rejected
                or PayoutWorkflowStatus.Cancelled
                or PayoutWorkflowStatus.PaymentFailed
                => "danger",
            _ => "warn",
        };
        return (label, tone, false);
    }
}
