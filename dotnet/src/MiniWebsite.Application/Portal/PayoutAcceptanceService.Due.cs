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

}
