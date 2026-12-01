using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using MiniWebsite.Application.Common.Interfaces;
using MiniWebsite.Application.Common.Models;
using MiniWebsite.Application.Common.Options;
using MiniWebsite.Application.Portal;
using MiniWebsite.Domain.Entities;
using MiniWebsite.Domain.Common;

namespace MiniWebsite.Application.Admin.Invoices;

public class AdminInvoiceAccessService : IAdminInvoiceAccessService
{
    private readonly IApplicationDbContext _db;
    private readonly AppOptions _app;

    public AdminInvoiceAccessService(IApplicationDbContext db, IOptions<AppOptions> app)
    {
        _db = db;
        _app = app.Value;
    }

    public async Task<ApiResult<InvoiceHtmlResult>> GetInvoiceHtmlByIdAsync(int invoiceId, CancellationToken ct = default)
    {
        if (invoiceId <= 0)
            return ApiResult<InvoiceHtmlResult>.Fail("Invalid invoice id.");

        var row = await LoadInvoiceAsync(invoiceId, ct);
        if (row == null)
            return ApiResult<InvoiceHtmlResult>.Fail("Invoice not found.");

        var html = string.Equals(row.PaymentType, ReferralCommissionRules.PaymentType, StringComparison.Ordinal)
            ? ReferralCommissionInvoiceFactory.ToHtml(await CommissionDocumentAsync(row, ct))
            : BuildHtml(row);
        return ApiResult<InvoiceHtmlResult>.Ok(new InvoiceHtmlResult(
            html,
            SanitizeFileName(row.InvoiceNumber) + ".html"));
    }

    private async Task<ReferralCommissionDocument> CommissionDocumentAsync(Invoice row, CancellationToken ct)
    {
        var saved = ReferralCommissionInvoiceFactory.Read(row.CommissionSnapshot);
        if (saved != null) return saved;

        var earnings = await _db.ReferralEarnings.AsNoTracking()
            .Include(e => e.Invoice)
            .Where(e => e.PayoutInvoiceId == row.Id)
            .ToListAsync(ct);
        User? partner = null;
        if (row.UserId is int userId)
            partner = await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (partner == null || earnings.Count == 0)
            return LegacyCommissionDocument(row, earnings);

        var verification = await _db.FranchiseVerifications.AsNoTracking()
            .Where(v => v.UserId == partner.Id)
            .OrderByDescending(v => v.Id)
            .FirstOrDefaultAsync(ct);
        var referredIds = earnings.Where(e => e.ReferredUserId != null).Select(e => e.ReferredUserId!.Value).Distinct().ToList();
        var people = await _db.Users.AsNoTracking()
            .Where(u => referredIds.Contains(u.Id))
            .Select(u => new { u.Id, u.UserCode, u.FirstName, u.LastName })
            .ToListAsync(ct);
        var byId = people.ToDictionary(u => u.Id);
        var lines = earnings
            .OrderBy(e => e.ReferralDate)
            .ThenBy(e => e.Id)
            .Select(e =>
            {
                byId.TryGetValue(e.ReferredUserId ?? 0, out var person);
                var name = person == null ? e.ReferredEmail : $"{person.FirstName} {person.LastName}".Trim();
                return ReferralCommissionInvoiceFactory.LineFrom(e, name, person?.UserCode);
            })
            .ToList();
        var window = ReferralCommissionRules.ForSale(DateOnly.FromDateTime(earnings.Min(e => e.ReferralDate)));
        var prior = await _db.ReferralEarnings.AsNoTracking()
            .Where(e => e.ReferrerUserId == partner.Id && e.Amount > 0 && e.Status != "Rejected")
            .Select(e => new { e.ReferralDate, e.Amount })
            .ToListAsync(ct);
        var priorSum = prior
            .Where(e =>
            {
                var day = DateOnly.FromDateTime(e.ReferralDate);
                return day >= window.FinancialYearStart && day < window.Start;
            })
            .Sum(e => e.Amount);
        return ReferralCommissionInvoiceFactory.Create(
            row.InvoiceNumber,
            row.InvoiceDate.Year > 1 ? row.InvoiceDate : AppClock.Now,
            partner,
            verification,
            _app.Company,
            window,
            lines,
            priorSum,
            null);
    }

    private static ReferralCommissionDocument LegacyCommissionDocument(Invoice row, IReadOnlyList<ReferralEarning> earnings)
    {
        var amount = row.OriginalAmount > 0 ? row.OriginalAmount : row.TotalAmount;
        var lines = earnings.Count == 0
            ? [new ReferralCommissionLine
            {
                Serial = 1,
                CustomerOrOrderId = string.IsNullOrWhiteSpace(row.ReferenceNumber) ? row.InvoiceNumber : row.ReferenceNumber,
                Product = string.IsNullOrWhiteSpace(row.ServiceName) ? "Referral commission" : row.ServiceName,
                SaleDate = row.InvoiceDate.ToString("dd MMM yyyy", CultureInfo.InvariantCulture),
                Commission = amount,
                Taxable = amount,
            }]
            : earnings.OrderBy(e => e.ReferralDate).Select((e, index) => new ReferralCommissionLine
            {
                Serial = index + 1,
                CustomerOrOrderId = string.IsNullOrWhiteSpace(e.ReferredEmail) ? e.CommissionCode ?? e.Id.ToString(CultureInfo.InvariantCulture) : e.ReferredEmail,
                Product = "Referral commission",
                SaleDate = e.ReferralDate.ToString("dd MMM yyyy", CultureInfo.InvariantCulture),
                Commission = e.Amount,
                Taxable = e.Amount,
            }).ToList();
        var taxable = lines.Sum(x => x.Taxable);
        var net = row.FinalAmount > 0 ? row.FinalAmount : taxable;
        return new ReferralCommissionDocument
        {
            InvoiceNumber = row.InvoiceNumber,
            InvoiceDate = row.InvoiceDate.ToString("dd MMM yyyy", CultureInfo.InvariantCulture),
            PartnerName = row.BillingName,
            Address = row.BillingAddress,
            StateName = row.BillingState,
            Gstin = row.BillingGstNumber ?? "",
            CompanyLegalName = "Green Bug Online Services LLP",
            EarningsPeriod = row.ServiceDescription,
            Lines = lines,
            GrossCommission = taxable,
            Taxable = taxable,
            DbProfileSales = lines.Count,
            GrossPayable = row.TotalAmount > 0 ? row.TotalAmount : taxable,
            NetPayable = net,
            AmountInWords = ReferralCommissionRules.InWords(net),
        };
    }

    public async Task<ApiResult<InvoiceHtmlResult>> GetInvoiceHtmlByCardIdAsync(int cardId, CancellationToken ct = default)
    {
        if (cardId <= 0)
            return ApiResult<InvoiceHtmlResult>.Fail("Invalid card id.");

        var invoiceId = await FindLatestInvoiceIdForCardAsync(cardId, ct);
        if (invoiceId is null)
            return ApiResult<InvoiceHtmlResult>.Fail("Invoice not found for this miniwebsite.");

        return await GetInvoiceHtmlByIdAsync(invoiceId.Value, ct);
    }

    private async Task<Invoice?> LoadInvoiceAsync(int invoiceId, CancellationToken ct)
    {
        try
        {
            return await _db.Invoices.AsNoTracking()
                .FirstOrDefaultAsync(i => i.Id == invoiceId, ct);
        }
        catch
        {
            return null;
        }
    }

    private async Task<int?> FindLatestInvoiceIdForCardAsync(int cardId, CancellationToken ct)
    {
        try
        {
            return await _db.Invoices.AsNoTracking()
                .Where(i => i.CardId == cardId)
                .OrderByDescending(i => i.Id)
                .Select(i => (int?)i.Id)
                .FirstOrDefaultAsync(ct);
        }
        catch
        {
            return null;
        }
    }

    private string BuildHtml(Invoice inv) => CustomerTaxInvoiceHtml.Render(inv, _app.Company);

    private static string SanitizeFileName(string? invoiceNumber)
    {
        var raw = string.IsNullOrWhiteSpace(invoiceNumber) ? "invoice" : invoiceNumber.Trim();
        foreach (var c in Path.GetInvalidFileNameChars())
            raw = raw.Replace(c, '-');
        return raw.Replace('/', '-');
    }
}
