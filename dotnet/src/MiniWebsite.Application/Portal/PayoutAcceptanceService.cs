using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using MiniWebsite.Application.Admin.EmailTemplates;
using MiniWebsite.Application.Common.Interfaces;
using MiniWebsite.Application.Common.Models;
using MiniWebsite.Application.Common.Options;
using MiniWebsite.Domain.Common;
using MiniWebsite.Domain.Entities;

namespace MiniWebsite.Application.Portal;

public record PayoutInvoiceDto(
    int EarningId,
    int InvoiceId,
    string InvoiceNumber,
    decimal Amount,
    string Acceptance,
    string? ReferredEmail);

public record GenerateInvoicePreviewLineDto(
    int ReferralId,
    string PartnerEmail,
    string Period,
    int UserCount,
    decimal Commission,
    decimal Gst,
    decimal Tds,
    decimal Payable);

public record GenerateInvoicePreviewDto(
    int InvoiceCount,
    int PartnerCount,
    int UserCount,
    decimal TotalCommission,
    decimal TotalPayable,
    IReadOnlyList<string> DateRanges,
    IReadOnlyList<GenerateInvoicePreviewLineDto> Lines,
    string? EmptyReason);

public record CommissionInvoiceRowDto(
    int InvoiceId,
    int EarningId,
    string InvoiceNumber,
    string InvoiceDate,
    string EarningsPeriod,
    string PayoutCycle,
    string FinancialYear,
    decimal NetPayable,
    string Status);

public interface IPayoutAcceptanceService
{
    Task EnsureDueAsync(int referrerUserId, CancellationToken ct = default);
    Task<ApiResult<IReadOnlyList<PayoutInvoiceDto>>> ListAsync(string email, CancellationToken ct = default);
    Task<ApiResult<IReadOnlyList<CommissionInvoiceRowDto>>> ListCommissionInvoicesAsync(string email, CancellationToken ct = default);
    Task<ApiResult> AcceptAsync(string email, int earningId, CancellationToken ct = default);
    Task<ApiResult> RejectAsync(string email, int earningId, string? reason, CancellationToken ct = default);
    Task<ApiResult> ApproveInternallyAsync(int invoiceId, string? actorName, CancellationToken ct = default);
    Task<ApiResult> ApproveReferralPeriodAsync(int referralId, string? actorName, CancellationToken ct = default);
    Task<ApiResult> GenerateInvoicesAsync(string? actorName, IReadOnlyCollection<int>? referralIds, CancellationToken ct = default);
    Task<ApiResult<GenerateInvoicePreviewDto>> PreviewInvoicesAsync(CancellationToken ct = default);
    Task<ApiResult> ApproveFinallyAsync(int invoiceId, string? actorName, CancellationToken ct = default);
    Task<ApiResult> ApprovePostponedCycleAsync(int invoiceId, string? actorName, CancellationToken ct = default);
    Task<ApiResult> MarkCorrectionReadyAsync(int invoiceId, string? actorName, CancellationToken ct = default);
    Task<ApiResult> MarkPaymentFailedAsync(int invoiceId, string? actorName, string? reason, CancellationToken ct = default);
    Task<ApiResult> RetryPaymentAsync(int invoiceId, string? actorName, CancellationToken ct = default);
    Task<ApiResult<IReadOnlyList<NotificationDto>>> NotificationsAsync(string email, CancellationToken ct = default);
}

public record NotificationDto(int Id, string Title, string Message, bool IsRead, string CreatedAt);

public class PayoutAcceptanceService : IPayoutAcceptanceService
{
    private readonly IApplicationDbContext _db;
    private readonly IReferralEarningLookup _earnings;
    private readonly ILibraryEmailSender _mail;
    private readonly AppOptions _app;

    public PayoutAcceptanceService(
        IApplicationDbContext db, IReferralEarningLookup earnings, ILibraryEmailSender mail, IOptions<AppOptions> app)
    {
        _db = db;
        _earnings = earnings;
        _mail = mail;
        _app = app.Value;
    }

    public async Task EnsureDueAsync(int referrerUserId, CancellationToken ct = default)
    {
        var referrer = await _db.Users.FirstOrDefaultAsync(u => u.Id == referrerUserId, ct);
        if (referrer == null) return;
        if (!CanReceivePayout(referrer)) return;

        await ApplyDeadlinesAsync(referrer, ct);
        await NoteRefundsAfterPaymentAsync(referrer, ct);

        var earnings = await _db.ReferralEarnings
            .Include(e => e.Invoice)
            .Where(e => e.ReferrerUserId == referrer.Id
                && e.Status == "Pending"
                && e.Amount > 0
                && e.PayoutAcceptance == null)
            .ToListAsync(ct);
        if (earnings.Count == 0) return;

        var referredIds = earnings.Where(e => e.ReferredUserId != null).Select(e => e.ReferredUserId!.Value).Distinct().ToList();
        var referredUsers = await _db.Users.AsNoTracking()
            .Where(u => referredIds.Contains(u.Id))
            .Select(u => new { u.Id, u.UserCode, u.FirstName, u.LastName, u.Email, Prefix = u.AssignedRole == null ? null : u.AssignedRole.Prefix })
            .ToListAsync(ct);
        var referredById = referredUsers.ToDictionary(u => u.Id);
        var fst = referredUsers
            .Where(u => string.Equals(u.Prefix, RolePrefixes.FieldSalesTeam, StringComparison.OrdinalIgnoreCase))
            .Select(u => u.Id)
            .ToHashSet();
        foreach (var earning in earnings.Where(e => e.ReferredUserId is int id && fst.Contains(id)))
        {
            earning.Status = "Rejected";
            earning.AdminComment = "Field Sales Team sales are excluded from partner referral commission.";
        }

        var saleRows = await _db.Invoices.AsNoTracking()
            .Where(i => i.UserId != null && referredIds.Contains(i.UserId.Value)
                && i.PaymentType != ReferralCommissionRules.PaymentType)
            .Select(i => new { i.UserId, i.PaymentStatus })
            .ToListAsync(ct);
        var paidUserIds = saleRows
            .Where(i => i.PaymentStatus is "Success" or "Paid")
            .Select(i => i.UserId!.Value)
            .ToHashSet();
        var refundedUserIds = saleRows
            .Where(i => i.PaymentStatus == "Refunded")
            .Select(i => i.UserId!.Value)
            .ToHashSet();

        var seenReferral = new HashSet<int>();
        var ready = new List<ReferralEarning>();
        foreach (var earning in earnings.Where(e => e.Status == "Pending").OrderBy(e => e.Id))
        {
            if (earning.ReferredUserId is not int referredId) continue;
            if (!seenReferral.Add(referredId))
            {
                earning.Status = "Rejected";
                earning.AdminComment = "Duplicate referral for the same customer.";
                continue;
            }

            if (refundedUserIds.Contains(referredId) || !paidUserIds.Contains(referredId))
                continue;
            ready.Add(earning);
        }
        if (ready.Count == 0)
        {
            await _db.SaveChangesAsync(ct);
            return;
        }
        var verification = await _db.FranchiseVerifications.AsNoTracking()
            .Where(v => v.UserId == referrer.Id)
            .OrderByDescending(v => v.Id)
            .FirstOrDefaultAsync(ct);
        var history = await _db.ReferralEarnings.AsNoTracking()
            .Where(e => e.ReferrerUserId == referrer.Id && e.Amount > 0 && e.Status != "Rejected")
            .Select(e => new { e.ReferralDate, e.Amount })
            .ToListAsync(ct);

        var now = AppClock.Now;
        var gstHold = PayoutWorkflow.GstBlocksDocument(referrer.Address.Gst);
        var verificationHold = string.Equals(verification?.Status, "rejected", StringComparison.OrdinalIgnoreCase);
        foreach (var group in ready.GroupBy(e => WindowFor(e).Key))
        {
            var window = WindowFor(group.First());
            var invoice = await _db.Invoices.FirstOrDefaultAsync(i =>
                i.UserId == referrer.Id
                && i.PaymentType == ReferralCommissionRules.PaymentType
                && i.ReferenceNumber == window.Reference, ct);
            if (invoice == null)
            {
                var postponed = await _db.Invoices
                    .Where(i => i.UserId == referrer.Id
                        && i.PaymentType == ReferralCommissionRules.PaymentType
                        && i.PayoutStatus == PayoutWorkflowStatus.PostponedToNextCycle)
                    .ToListAsync(ct);
                invoice = postponed.FirstOrDefault(i => PostponedInto(i.ReferenceNumber, i.PayoutStatus, window.Reference));
                if (invoice != null)
                {
                    foreach (var earning in group)
                        earning.PayoutInvoiceId = invoice.Id;
                    continue;
                }
            }
            if (invoice != null && invoice.PayoutStatus == PayoutWorkflowStatus.OnHold)
            {
                var holdReason = await _db.PayoutStatusEvents.AsNoTracking()
                    .Where(e => e.InvoiceId == invoice.Id)
                    .OrderByDescending(e => e.Id)
                    .Select(e => e.Reason)
                    .FirstOrDefaultAsync(ct);
                var stillHeld = (gstHold && holdReason == PayoutWorkflow.GstHoldReason)
                    || (verificationHold && holdReason == PayoutWorkflow.VerificationHoldReason);
                if (stillHeld || holdReason is not (PayoutWorkflow.GstHoldReason or PayoutWorkflow.VerificationHoldReason))
                {
                    foreach (var earning in group)
                        earning.PayoutInvoiceId = invoice.Id;
                    continue;
                }
            }
            else if (invoice != null && !PayoutWorkflowStatus.IsOpenDraft(invoice.PayoutStatus))
                continue;
            if (invoice != null && ReferralCommissionInvoiceFactory.IsIssued(invoice))
                continue;

            var lines = group
                .OrderBy(e => e.ReferralDate)
                .ThenBy(e => e.Id)
                .Select(e =>
                {
                    referredById.TryGetValue(e.ReferredUserId ?? 0, out var person);
                    var name = person == null ? e.ReferredEmail : $"{person.FirstName} {person.LastName}".Trim();
                    return ReferralCommissionInvoiceFactory.LineFrom(e, name, person?.UserCode);
                })
                .ToList();
            var prior = history
                .Where(e =>
                {
                    var day = DateOnly.FromDateTime(e.ReferralDate);
                    return day >= window.FinancialYearStart && day < window.Start;
                })
                .Sum(e => e.Amount);
            var previous = invoice == null ? null : ReferralCommissionInvoiceFactory.Read(invoice.CommissionSnapshot);
            var number = invoice?.InvoiceNumber ?? await NextInvoiceNumberAsync(ct);
            var issuedOn = invoice?.InvoiceDate ?? now;
            var document = ReferralCommissionInvoiceFactory.Create(
                number, issuedOn, referrer, verification, _app.Company, window, lines, prior, previous);
            ApplyCommissionTax(document);

            var isNew = invoice == null;
            if (isNew)
            {
                invoice = new Invoice
                {
                    InvoiceNumber = number,
                    InvoiceDate = issuedOn,
                    UserId = referrer.Id,
                    UserEmail = referrer.Email,
                    UserName = document.PartnerName,
                    UserContact = referrer.Phone ?? "",
                    BillingName = document.PartnerName,
                    BillingEmail = referrer.Email,
                    BillingContact = referrer.Phone ?? "",
                    BillingAddress = document.Address,
                    BillingState = document.StateName,
                    BillingCity = referrer.Address.City ?? "",
                    BillingPincode = referrer.Address.Pincode ?? "",
                    BillingGstNumber = document.Gstin,
                    PaymentStatus = "Pending",
                    PaymentType = ReferralCommissionRules.PaymentType,
                    ServiceName = "Referral commission",
                    ServiceDescription = document.EarningsPeriod,
                    ReferenceNumber = window.Reference,
                    RazorpayOrderId = "",
                    RazorpayPaymentId = "",
                    RazorpaySignature = "",
                    CreatedAt = now,
                    UpdatedAt = now,
                };
                ReferralCommissionInvoiceFactory.ApplyMoney(invoice, document);
                _db.Invoices.Add(invoice);
                await _db.SaveChangesAsync(ct);
            }
            else if (PayoutWorkflowStatus.IsOpenDraft(invoice!.PayoutStatus) || invoice.PayoutStatus == PayoutWorkflowStatus.OnHold)
            {
                invoice.BillingName = document.PartnerName;
                invoice.BillingAddress = document.Address;
                invoice.BillingState = document.StateName;
                invoice.BillingGstNumber = document.Gstin;
                invoice.UserName = document.PartnerName;
                invoice.ServiceDescription = document.EarningsPeriod;
                invoice.UpdatedAt = now;
                ReferralCommissionInvoiceFactory.ApplyMoney(invoice, document);
            }

            foreach (var earning in group)
                earning.PayoutInvoiceId = invoice!.Id;

            if (isNew || string.IsNullOrWhiteSpace(invoice!.PayoutStatus))
            {
                PayoutWorkflow.Record(_db, invoice, PayoutWorkflowStatus.CommissionCalculated, null, "System", "Eligible referral sales were grouped for this payout cycle.", now);
                PayoutWorkflow.Record(_db, invoice, PayoutWorkflowStatus.EligibilityVerified, null, "System", "The referred sale is paid and the partner can receive a payout.", now);
            }

            if (gstHold || verificationHold)
            {
                if (invoice!.PayoutStatus != PayoutWorkflowStatus.OnHold)
                {
                    PayoutWorkflow.Record(
                        _db, invoice, PayoutWorkflowStatus.OnHold, null, "System",
                        gstHold ? PayoutWorkflow.GstHoldReason : PayoutWorkflow.VerificationHoldReason, now);
                }
                continue;
            }

            if (invoice!.PayoutStatus == PayoutWorkflowStatus.OnHold)
            {
                PayoutWorkflow.Record(_db, invoice, PayoutWorkflowStatus.PendingInternalApproval, null, "System", "The hold was cleared and the document is waiting for internal finance approval.", now);
            }
            else if (invoice.PayoutStatus is PayoutWorkflowStatus.EligibilityVerified or PayoutWorkflowStatus.CommissionCalculated or PayoutWorkflowStatus.DocumentPreviewGenerated || isNew)
            {
                if (invoice.PayoutStatus != PayoutWorkflowStatus.DocumentPreviewGenerated)
                    PayoutWorkflow.Record(_db, invoice, PayoutWorkflowStatus.DocumentPreviewGenerated, null, "System", "The referral commission document preview was generated.", now);
            }
        }

        await _db.SaveChangesAsync(ct);
    }

    private static void ApplyCommissionTax(ReferralCommissionDocument document)
    {
        var gst = ReferralCommissionRules.Round(document.Taxable * ReferralCommissionRules.GstRate);
        var sameState = document.Cgst > 0 || document.Sgst > 0;
        if (sameState)
        {
            var half = ReferralCommissionRules.Round(gst / 2m);
            document.Cgst = half;
            document.Sgst = ReferralCommissionRules.Round(gst - half);
            document.Igst = 0;
        }
        else
        {
            document.Cgst = 0;
            document.Sgst = 0;
            document.Igst = gst;
        }

        document.TotalGst = gst;
        document.GrossPayable = ReferralCommissionRules.Round(document.Taxable + gst);
        document.NetPayable = ReferralCommissionRules.Round(document.GrossPayable - document.Tds);
        document.AmountInWords = ReferralCommissionRules.InWords(document.NetPayable);
        if (gst > 0) document.GstRegistered = true;
    }

    private async Task<List<GenerateInvoicePreviewLineDto>> QuoteInvoiceLinesAsync(
        List<(int ReferralId, int ReferrerId, string Email, string Period, int UserCount, decimal Commission, DateOnly WindowStart, DateOnly FinancialYearStart)> groups,
        CancellationToken ct)
    {
        if (groups.Count == 0) return [];

        var referrerIds = groups.Select(g => g.ReferrerId).Distinct().ToList();
        var history = await _db.ReferralEarnings.AsNoTracking()
            .Where(e => e.ReferrerUserId != null
                && referrerIds.Contains(e.ReferrerUserId.Value)
                && e.Amount > 0
                && e.Status != "Rejected")
            .Select(e => new { ReferrerId = e.ReferrerUserId!.Value, e.ReferralDate, e.Amount })
            .ToListAsync(ct);

        return groups.Select(group =>
        {
            var commission = ReferralCommissionRules.Round(group.Commission);
            var prior = history
                .Where(e => e.ReferrerId == group.ReferrerId)
                .Where(e =>
                {
                    var day = DateOnly.FromDateTime(e.ReferralDate);
                    return day >= group.FinancialYearStart && day < group.WindowStart;
                })
                .Sum(e => e.Amount);
            var gst = ReferralCommissionRules.Round(commission * ReferralCommissionRules.GstRate);
            var tds = ReferralCommissionRules.TdsFor(prior, commission);
            return new GenerateInvoicePreviewLineDto(
                group.ReferralId,
                group.Email,
                group.Period,
                group.UserCount,
                commission,
                gst,
                tds,
                ReferralCommissionRules.Round(commission + gst - tds));
        }).ToList();
    }

    private async Task<List<(int ReferralId, int ReferrerId, string Email, string Period, int UserCount, decimal Commission, DateOnly WindowStart, DateOnly FinancialYearStart)>> OpenInvoiceGroupsAsync(CancellationToken ct)
    {
        var earnings = await _db.ReferralEarnings.AsNoTracking()
            .Where(e => e.ReferrerUserId != null
                && e.Amount > 0
                && e.Status != "Rejected"
                && e.PayoutAcceptance == null)
            .Select(e => new { e.Id, e.Amount, e.ReferralDate, e.DeferredPayoutKey, ReferrerId = e.ReferrerUserId!.Value, e.ReferredUserId })
            .ToListAsync(ct);
        if (earnings.Count == 0) return [];

        var referredIds = earnings.Where(e => e.ReferredUserId != null).Select(e => e.ReferredUserId!.Value).Distinct().ToList();
        var paidUserIds = (await _db.Invoices.AsNoTracking()
            .Where(i => i.UserId != null && referredIds.Contains(i.UserId.Value)
                && i.PaymentType != ReferralCommissionRules.PaymentType
                && (i.PaymentStatus == "Success" || i.PaymentStatus == "Paid"))
            .Select(i => i.UserId!.Value)
            .Distinct()
            .ToListAsync(ct)).ToHashSet();

        var referrerIds = earnings.Select(e => e.ReferrerId).Distinct().ToList();
        var emails = await _db.Users.AsNoTracking()
            .Where(u => referrerIds.Contains(u.Id))
            .Select(u => new { u.Id, u.Email })
            .ToDictionaryAsync(u => u.Id, u => u.Email, ct);
        var existing = await _db.Invoices.AsNoTracking()
            .Where(i => i.UserId != null && referrerIds.Contains(i.UserId.Value)
                && i.PaymentType == ReferralCommissionRules.PaymentType)
            .Select(i => new { i.Id, UserId = i.UserId!.Value, i.ReferenceNumber, i.PayoutStatus })
            .ToListAsync(ct);
        var openInvoiceIds = existing.Where(i => CanAcceptMoreSales(i.PayoutStatus)).Select(i => i.Id).ToList();
        var linked = await _db.ReferralEarnings.AsNoTracking()
            .Where(e => e.PayoutInvoiceId != null
                && openInvoiceIds.Contains(e.PayoutInvoiceId.Value)
                && e.Amount > 0
                && e.Status != "Rejected")
            .Select(e => new { e.Id, e.Amount, e.PayoutInvoiceId, e.ReferredUserId })
            .ToListAsync(ct);

        return earnings
            .Where(e => e.ReferredUserId is int referredId && paidUserIds.Contains(referredId))
            .GroupBy(e =>
            {
                var window = ReferralCommissionRules.TryFromKey(e.DeferredPayoutKey, out var deferred)
                    ? deferred
                    : ReferralCommissionRules.ForSale(DateOnly.FromDateTime(e.ReferralDate));
                return (e.ReferrerId, window.Key, window.Reference, window.PeriodLabel);
            })
            .Where(g =>
            {
                var current = existing.FirstOrDefault(i => i.UserId == g.Key.ReferrerId && i.ReferenceNumber == g.Key.Reference)
                    ?? existing.FirstOrDefault(i => i.UserId == g.Key.ReferrerId
                        && PostponedInto(i.ReferenceNumber, i.PayoutStatus, g.Key.Reference));
                return current == null || CanAcceptMoreSales(current.PayoutStatus);
            })
            .Select(g =>
            {
                var window = ReferralCommissionRules.TryFromKey(g.Key.Key, out var parsed)
                    ? parsed
                    : ReferralCommissionRules.ForSale(DateOnly.FromDateTime(g.Min(e => e.ReferralDate)));
                var current = existing.FirstOrDefault(i => i.UserId == g.Key.ReferrerId && i.ReferenceNumber == g.Key.Reference);
                var already = (current == null
                    ? linked.Take(0)
                    : linked.Where(e => e.PayoutInvoiceId == current.Id && !g.Any(row => row.Id == e.Id))).ToList();
                return (
                    ReferralId: g.Min(e => e.Id),
                    ReferrerId: g.Key.ReferrerId,
                    Email: emails.GetValueOrDefault(g.Key.ReferrerId) ?? "",
                    Period: g.Key.PeriodLabel,
                    UserCount: g.Select(e => e.ReferredUserId).Concat(already.Select(e => e.ReferredUserId)).Distinct().Count(),
                    Commission: g.Sum(e => e.Amount) + already.Sum(e => e.Amount),
                    WindowStart: window.Start,
                    FinancialYearStart: window.FinancialYearStart);
            })
            .OrderBy(x => x.WindowStart)
            .ThenBy(x => x.Email)
            .ToList();
    }

    private static ReferralCommissionRules.PayoutWindow WindowFor(ReferralEarning earning)
    {
        if (ReferralCommissionRules.TryFromKey(earning.DeferredPayoutKey, out var deferred))
            return deferred;
        return ReferralCommissionRules.ForSale(DateOnly.FromDateTime(earning.ReferralDate));
    }

    private Task<bool> NotifyStatementAsync(User referrer, Invoice invoice, ReferralCommissionDocument document, CancellationToken ct)
    {
        var gross = EmailLibraryMessages.Inr(document.GrossCommission);
        return _mail.TrySendAsync(
            EmailLibraryCatalog.ReferralStatement,
            referrer.Email,
            new Dictionary<string, string?>
            {
                ["first_name"] = string.IsNullOrWhiteSpace(referrer.FirstName) ? "there" : referrer.FirstName,
                ["document_type"] = "Referral Commission Statement",
                ["earnings_period"] = document.EarningsPeriod,
                ["eligible_referrals"] = document.Lines.Count.ToString(System.Globalization.CultureInfo.InvariantCulture),
                ["total_gross"] = gross,
                ["initial_sale"] = gross,
                ["renewal_benefit"] = "—",
                ["renewal_transactions"] = "—",
                ["renewal_amount"] = "—",
                ["gst_amount"] = EmailLibraryMessages.Inr(document.TotalGst),
                ["tds_amount"] = EmailLibraryMessages.Inr(document.Tds),
                ["net_amount"] = EmailLibraryMessages.Inr(document.NetPayable),
                ["document_link"] = _mail.Page("tax-invoice"),
            },
            EmailReplyMailbox.Billing,
            ct);
    }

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
            return ApiResult<IReadOnlyList<CommissionInvoiceRowDto>>.Fail("Self Invoice opens after document verification.");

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
            Notify(partner, "Commission document ready", "Your referral commission document is ready. Review and approve it under Self Invoice.");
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
            Notify(referrer, "Commission document updated", "New referral sales were added to your invoice for this date range. Review it under Self Invoice.");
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
                Notify(partner, "Commission document ready", "Your referral commission document is ready. Review and approve it under Self Invoice.");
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
            Notify(partner, "Payout moved to the next cycle", $"{number} was approved for the bill cycle {next.BillCycleDate}. Review the same invoice under Self Invoice.");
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
                && OnboardingAccess.ReferralUnlocked(prefix, user.ReferralEligibleAt, AppClock.Now);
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
