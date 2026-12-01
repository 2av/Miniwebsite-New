using System.Globalization;
using System.Net;
using System.Text;
using System.Text.Json;
using MiniWebsite.Application.Common.Options;
using MiniWebsite.Domain.Common;
using MiniWebsite.Domain.Entities;

namespace MiniWebsite.Application.Portal;

public sealed class ReferralCommissionLine
{
    public int Serial { get; set; }
    public string CustomerOrOrderId { get; set; } = "";
    public string Product { get; set; } = "";
    public string SaleDate { get; set; } = "";
    public decimal Commission { get; set; }
    public decimal Adjustments { get; set; }
    public decimal Taxable { get; set; }
    public bool PartnerPlan { get; set; }
    public string OrderId { get; set; } = "";
}

/// <summary>Frozen referral commission tax invoice. Issued copies are not rewritten except to record partner approval.</summary>
public sealed class ReferralCommissionDocument
{
    public int Version { get; set; } = 1;
    public string InvoiceNumber { get; set; } = "";
    public string InvoiceDate { get; set; } = "";
    public string PartnerName { get; set; } = "";
    public string UserType { get; set; } = "";
    public string Address { get; set; } = "";
    public string StateName { get; set; } = "";
    public string StateCode { get; set; } = "";
    public string Pan { get; set; } = "";
    public string Gstin { get; set; } = "";
    public string PartnerId { get; set; } = "";
    public string CompanyLegalName { get; set; } = "";
    public string CompanyAddress { get; set; } = "";
    public string CompanyGstin { get; set; } = "";
    public string CompanyState { get; set; } = "";
    public string CompanyStateCode { get; set; } = "";
    public string EarningsPeriod { get; set; } = "";
    public string PayoutCycle { get; set; } = "";
    public string FinancialYear { get; set; } = "";
    public List<ReferralCommissionLine> Lines { get; set; } = [];
    public List<string> OrderIds { get; set; } = [];
    public decimal GrossCommission { get; set; }
    public decimal Adjustments { get; set; }
    public decimal Taxable { get; set; }
    public int DbProfileSales { get; set; }
    public int PartnerPlanSales { get; set; }
    public decimal Cgst { get; set; }
    public decimal Sgst { get; set; }
    public decimal Igst { get; set; }
    public decimal TotalGst { get; set; }
    public decimal GrossPayable { get; set; }
    public decimal CumulativeFy { get; set; }
    public decimal Tds { get; set; }
    public decimal NetPayable { get; set; }
    public string AmountInWords { get; set; } = "";
    public bool GstRegistered { get; set; }
    public string? ApprovedAt { get; set; }
    public string? ApprovedBy { get; set; }
    public string? ApprovedName { get; set; }
    public List<ReferralCommissionDocument> Revisions { get; set; } = [];
}

public sealed record ReferralCommissionLineInput(
    string CustomerOrOrderId,
    string Product,
    DateTime SaleDate,
    decimal Commission,
    decimal Adjustments,
    bool PartnerPlan,
    string OrderId);

public static class ReferralCommissionInvoiceFactory
{
    private static readonly JsonSerializerOptions Json = new()
    {
        PropertyNameCaseInsensitive = true,
    };

    private static readonly CultureInfo In = CultureInfo.GetCultureInfo("en-IN");

    public static ReferralCommissionDocument Create(
        string invoiceNumber,
        DateTime invoiceDate,
        User partner,
        FranchiseVerification? verification,
        CompanyProfileOptions company,
        ReferralCommissionRules.PayoutWindow window,
        IReadOnlyList<ReferralCommissionLineInput> lines,
        decimal priorFyEarnings,
        ReferralCommissionDocument? previousDraft)
    {
        var gstin = (partner.Address.Gst ?? "").Trim().ToUpperInvariant();
        var registered = ReferralCommissionRules.IsRegisteredGstin(gstin);
        var stateName = (partner.Address.State ?? "").Trim();
        var stateCode = ReferralCommissionRules.StateCodeFor(stateName, registered ? gstin : null) ?? "";
        var companyGstin = (company.Gstin ?? "").Trim().ToUpperInvariant();
        var companyState = (company.State ?? "").Trim();
        var companyCode = ReferralCommissionRules.StateCodeFor(companyState, companyGstin) ?? (company.StateCode ?? "").Trim();
        var taxableLines = lines.Select(line =>
        {
            var taxable = ReferralCommissionRules.Round(line.Commission - line.Adjustments);
            return new ReferralCommissionLine
            {
                CustomerOrOrderId = Blank(line.CustomerOrOrderId),
                Product = Blank(line.Product, "Referral commission"),
                SaleDate = line.SaleDate.ToString("dd MMM yyyy", CultureInfo.InvariantCulture),
                Commission = ReferralCommissionRules.Round(line.Commission),
                Adjustments = ReferralCommissionRules.Round(line.Adjustments),
                Taxable = taxable,
                PartnerPlan = line.PartnerPlan,
                OrderId = (line.OrderId ?? "").Trim(),
            };
        }).ToList();

        for (var i = 0; i < taxableLines.Count; i++)
            taxableLines[i].Serial = i + 1;

        var gross = ReferralCommissionRules.Round(taxableLines.Sum(x => x.Commission));
        var adjustments = ReferralCommissionRules.Round(taxableLines.Sum(x => x.Adjustments));
        var taxable = ReferralCommissionRules.Round(taxableLines.Sum(x => x.Taxable));
        var sameState = ReferralCommissionRules.SameSupplyState(stateCode, companyCode);
        var gst = ReferralCommissionRules.GstFor(taxable, registered, sameState);
        var tds = ReferralCommissionRules.TdsFor(priorFyEarnings, taxable);
        var grossPayable = ReferralCommissionRules.Round(taxable + gst.Total);
        var net = ReferralCommissionRules.Round(grossPayable - tds);
        var legalName = First(
            verification?.PanFullName,
            $"{partner.FirstName} {partner.LastName}".Trim(),
            partner.Email);

        var next = new ReferralCommissionDocument
        {
            InvoiceNumber = invoiceNumber.Trim(),
            InvoiceDate = invoiceDate.ToString("dd MMM yyyy", CultureInfo.InvariantCulture),
            PartnerName = legalName,
            UserType = (partner.AssignedRole?.Prefix ?? "").Trim().ToUpperInvariant(),
            Address = JoinAddress(partner.Address),
            StateName = stateName,
            StateCode = stateCode,
            Pan = (verification?.PanNumber ?? "").Trim().ToUpperInvariant(),
            Gstin = registered ? gstin : "",
            PartnerId = (partner.UserCode ?? "").Trim(),
            CompanyLegalName = Blank(company.LegalName, "Green Bug Online Services LLP"),
            CompanyAddress = (company.RegisteredAddress ?? "").Trim(),
            CompanyGstin = ReferralCommissionRules.IsRegisteredGstin(companyGstin) ? companyGstin : "",
            CompanyState = companyState,
            CompanyStateCode = companyCode,
            EarningsPeriod = window.PeriodLabel,
            PayoutCycle = window.CycleLabel,
            FinancialYear = window.FinancialYearLabel,
            Lines = taxableLines,
            OrderIds = taxableLines.Select(x => x.OrderId).Where(x => x.Length > 0).Distinct(StringComparer.OrdinalIgnoreCase).ToList(),
            GrossCommission = gross,
            Adjustments = adjustments,
            Taxable = taxable,
            DbProfileSales = taxableLines.Count(x => !x.PartnerPlan),
            PartnerPlanSales = taxableLines.Count(x => x.PartnerPlan),
            Cgst = gst.Cgst,
            Sgst = gst.Sgst,
            Igst = gst.Igst,
            TotalGst = gst.Total,
            GrossPayable = grossPayable,
            CumulativeFy = ReferralCommissionRules.Round(priorFyEarnings + taxable),
            Tds = tds,
            NetPayable = net,
            AmountInWords = ReferralCommissionRules.InWords(net),
            GstRegistered = registered,
        };
        return WithRevision(previousDraft, next);
    }

    public static void ApplyMoney(Invoice invoice, ReferralCommissionDocument document)
    {
        invoice.OriginalAmount = document.GrossCommission;
        invoice.DiscountAmount = document.Adjustments;
        invoice.SubTotal = document.Taxable;
        invoice.UnitPrice = document.Taxable;
        invoice.TotalPrice = document.Taxable;
        invoice.CgstAmount = document.Cgst;
        invoice.SgstAmount = document.Sgst;
        invoice.IgstAmount = document.Igst;
        invoice.IgstPercentage = document.Igst > 0 ? 18m : 0m;
        invoice.TotalAmount = document.GrossPayable;
        invoice.FinalAmount = document.NetPayable;
        invoice.Quantity = Math.Max(1, document.Lines.Count);
        invoice.CommissionSnapshot = Write(document);
    }

    public static bool IsIssued(Invoice invoice) =>
        invoice.PaymentStatus is "Success" or "Paid"
        || !string.IsNullOrWhiteSpace(Read(invoice.CommissionSnapshot)?.ApprovedAt);

    public static ReferralCommissionDocument? Read(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return null;
        try
        {
            return JsonSerializer.Deserialize<ReferralCommissionDocument>(json, Json);
        }
        catch (JsonException)
        {
            return null;
        }
    }

    public static string Write(ReferralCommissionDocument document) =>
        JsonSerializer.Serialize(document, Json);

    public static string ToHtml(ReferralCommissionDocument doc)
    {
        string H(string? value) => WebUtility.HtmlEncode(string.IsNullOrWhiteSpace(value) ? "—" : value.Trim());
        string Money(decimal value) => value.ToString("N2", In);
        string Rupee(decimal value) => "\u20B9" + Money(value);

        var rows = new StringBuilder();
        if (doc.Lines.Count == 0)
        {
            rows.Append("<tr><td colspan=\"7\" class=\"empty\">No eligible referral transactions in this period.</td></tr>");
        }
        else
        {
            foreach (var line in doc.Lines)
            {
                rows.Append("<tr>")
                    .Append("<td class=\"center\">").Append(line.Serial).Append("</td>")
                    .Append("<td>").Append(H(line.CustomerOrOrderId)).Append("</td>")
                    .Append("<td>").Append(H(line.Product)).Append("</td>")
                    .Append("<td class=\"center\">").Append(H(line.SaleDate)).Append("</td>")
                    .Append("<td class=\"num\">").Append(Money(line.Commission)).Append("</td>")
                    .Append("<td class=\"num\">").Append(Money(line.Adjustments)).Append("</td>")
                    .Append("<td class=\"num\">").Append(Money(line.Taxable)).Append("</td>")
                    .Append("</tr>");
            }
        }

        var state = JoinState(doc.StateName, doc.StateCode);
        var companyState = JoinState(doc.CompanyState, doc.CompanyStateCode);
        var registered = doc.GstRegistered || doc.TotalGst > 0 || ReferralCommissionRules.IsRegisteredGstin(doc.Gstin);
        var title = registered ? "TAX INVOICE" : "STATEMENT";
        var partnerGstin = registered ? H(doc.Gstin) : "Not registered";
        var intra = doc.Cgst > 0 || doc.Sgst > 0 || (registered && doc.Igst <= 0);
        var cgstClass = intra ? "on" : "off";
        var igstClass = !intra && registered ? "on" : "off";
        var tdsSection = ReferralCommissionRules.TdsSection + ", " + ReferralCommissionRules.TdsSectionNote;
        var gstRows = registered
            ? $@"<tr><td class=""tax-label"">GST (18%) <span style=""font-weight:500;color:#64748b"">(if applicable)</span></td><td class=""v""></td></tr>
            <tr class=""{cgstClass}""><td class=""tax-label"">CGST @ 9%</td><td class=""v"">{Rupee(doc.Cgst)}</td></tr>
            <tr class=""{cgstClass}""><td class=""tax-label"">SGST @ 9%</td><td class=""v"">{Rupee(doc.Sgst)}</td></tr>
            <tr><td class=""or"" colspan=""2"">OR</td></tr>
            <tr class=""{igstClass}""><td class=""tax-label"">IGST @ 18%</td><td class=""v"">{Rupee(doc.Igst)}</td></tr>
            <tr class=""emph""><td>Total GST (C)</td><td class=""v"">{Rupee(doc.TotalGst)}</td></tr>
            <tr><td>Invoice Total / Gross Payable (B + C)</td><td class=""v"">{Rupee(doc.GrossPayable)}</td></tr>"
            : "";

        return $@"<!DOCTYPE html>
<html lang=""en"">
<head>
  <meta charset=""utf-8"">
  <title>{title} {H(doc.InvoiceNumber)}</title>
  <link rel=""preconnect"" href=""https://fonts.googleapis.com"">
  <link rel=""preconnect"" href=""https://fonts.gstatic.com"" crossorigin>
  <link href=""https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap"" rel=""stylesheet"">
  <style>
    * {{ box-sizing: border-box; }}
    html, body {{ margin: 0; padding: 0; background: #eef3f8; color: #1e293b; font-family: Poppins, Arial, sans-serif; font-size: 11px; }}
    @page {{ size: A4 portrait; margin: 8mm; }}
    .sheet {{ width: min(210mm, calc(100% - 16px)); min-height: 297mm; margin: 12px auto; background: #fff; padding: 10mm 9mm 8mm; }}
    h1 {{ margin: 0; color: #0c3b82; font-size: 26px; letter-spacing: 0.3px; line-height: 1; }}
    .pill {{ display: inline-block; margin-top: 6px; background: #0c3b82; color: #fff; border-radius: 8px; padding: 4px 10px; font-size: 11px; font-weight: 600; }}
    .actions {{ text-align: right; margin-bottom: 8px; }}
    .actions button {{ background: #0c3b82; color: #fff; border: 0; border-radius: 8px; padding: 8px 14px; font-family: inherit; font-weight: 600; cursor: pointer; }}
    .grid {{ display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 12px; }}
    .card {{ border: 1px solid #d5e3f5; border-radius: 10px; overflow: hidden; }}
    .card h2 {{ margin: 0; background: #0c3b82; color: #fff; font-size: 12px; font-weight: 600; padding: 7px 10px; }}
    .card table {{ width: 100%; border-collapse: collapse; }}
    .card td {{ padding: 5px 10px; border-top: 1px solid #e6eef8; vertical-align: top; }}
    .card td.k {{ width: 38%; color: #475569; font-weight: 600; white-space: nowrap; }}
    .meta {{ display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; margin: 10px 0; }}
    .meta div {{ border: 1px solid #d5e3f5; background: #f4f8fd; border-radius: 10px; padding: 7px 8px; min-height: 52px; }}
    .meta strong {{ display: block; color: #0c3b82; font-size: 10px; margin-bottom: 3px; }}
    table.lines {{ width: 100%; border-collapse: collapse; margin-top: 4px; }}
    table.lines th {{ background: #0c3b82; color: #fff; font-weight: 600; font-size: 10px; text-align: left; padding: 7px 6px; }}
    table.lines td {{ border-bottom: 1px solid #e6eef8; padding: 6px; vertical-align: top; }}
    table.lines tr.total td {{ background: #e7f1fb; font-weight: 700; }}
    td.num, th.num {{ text-align: right; white-space: nowrap; }}
    td.center, th.center {{ text-align: center; }}
    td.empty {{ text-align: center; color: #64748b; padding: 14px; }}
    .split {{ display: grid; grid-template-columns: 0.9fr 1.1fr; gap: 10px; margin-top: 10px; }}
    .box h2 {{ margin: 0; background: #0c3b82; color: #fff; font-size: 12px; padding: 7px 10px; border-radius: 10px 10px 0 0; }}
    .box .body {{ border: 1px solid #d5e3f5; border-top: 0; border-radius: 0 0 10px 10px; overflow: hidden; }}
    .kv {{ width: 100%; border-collapse: collapse; }}
    .kv td {{ padding: 6px 10px; border-top: 1px solid #e6eef8; }}
    .kv td.v {{ text-align: right; white-space: nowrap; font-weight: 600; }}
    .kv tr.emph td {{ background: #e7f1fb; font-weight: 700; }}
    .kv tr.net td {{ background: #e5f6ea; color: #157a32; font-weight: 700; font-size: 13px; }}
    .tax-label {{ color: #0c3b82; font-weight: 700; }}
    .or {{ text-align: center; color: #d97706; font-weight: 700; letter-spacing: 1px; background: #fff7ed; }}
    tr.off td {{ color: #94a3b8; }}
    .words {{ margin-top: 10px; background: #e7f1fb; border-radius: 10px; padding: 8px 12px; font-weight: 600; }}
    .notes {{ margin-top: 10px; border: 1px solid #d5e3f5; border-radius: 10px; padding: 8px 12px 4px; }}
    .notes h2 {{ margin: 0 0 4px; color: #0c3b82; font-size: 12px; }}
    .notes li {{ margin: 0 0 4px; }}
    @media screen and (max-width: 860px) {{
      .sheet {{ min-height: 0; padding: 14px; }}
      .grid, .split, .meta {{ grid-template-columns: 1fr; }}
    }}
    @media print {{
      body {{ background: #fff; }}
      .sheet {{ margin: 0; width: auto; min-height: auto; padding: 0; }}
      .actions {{ display: none; }}
      .grid {{ grid-template-columns: 1fr 1fr; }}
      .split {{ grid-template-columns: 0.9fr 1.1fr; }}
      .meta {{ grid-template-columns: repeat(5, 1fr); }}
    }}
  </style>
</head>
<body>
  <div class=""sheet"">
    <div class=""actions""><button type=""button"" onclick=""window.print()"">Download PDF</button></div>
    <h1>{title}</h1>
    <div class=""pill"">Referral Commission</div>
    <div class=""grid"">
      <section class=""card"">
        <h2>Partner (Supplier) Details</h2>
        <table>
          <tr><td class=""k"">Partner Name</td><td>{H(doc.PartnerName)}</td></tr>
          <tr><td class=""k"">User Type</td><td>{H(doc.UserType)}</td></tr>
          <tr><td class=""k"">Address</td><td>{H(doc.Address)}</td></tr>
          <tr><td class=""k"">State / Code</td><td>{H(state)}</td></tr>
          <tr><td class=""k"">PAN</td><td>{H(doc.Pan)}</td></tr>
          <tr><td class=""k"">GSTIN</td><td>{partnerGstin}</td></tr>
          <tr><td class=""k"">Partner ID</td><td>{H(doc.PartnerId)}</td></tr>
        </table>
      </section>
      <section class=""card"">
        <h2>Bill To (Recipient) Details</h2>
        <table>
          <tr><td class=""k"">Legal Name</td><td>{H(doc.CompanyLegalName)}</td></tr>
          <tr><td class=""k"">Registered Address</td><td>{H(doc.CompanyAddress)}</td></tr>
          <tr><td class=""k"">GSTIN</td><td>{H(doc.CompanyGstin)}</td></tr>
          <tr><td class=""k"">State / Code</td><td>{H(companyState)}</td></tr>
        </table>
      </section>
    </div>
    <div class=""meta"">
      <div><strong>Invoice No.</strong>{H(doc.InvoiceNumber)}</div>
      <div><strong>Invoice Date</strong>{H(doc.InvoiceDate)}</div>
      <div><strong>Earnings Period</strong>{H(doc.EarningsPeriod)}</div>
      <div><strong>Payout Cycle</strong>{H(doc.PayoutCycle)}</div>
      <div><strong>Financial Year</strong>{H(doc.FinancialYear)}</div>
    </div>
    <table class=""lines"">
      <thead>
        <tr>
          <th class=""center"">S. No.</th>
          <th>Referred Customer / Order ID</th>
          <th>Product / Plan</th>
          <th class=""center"">Sale Date</th>
          <th class=""num"">Commission (&#8377;)</th>
          <th class=""num"">Adjustments (&#8377;)</th>
          <th class=""num"">Taxable Value (&#8377;)</th>
        </tr>
      </thead>
      <tbody>
        {rows}
        <tr class=""total"">
          <td colspan=""4"">Total (A)</td>
          <td class=""num"">{Money(doc.GrossCommission)}</td>
          <td class=""num"">{Money(doc.Adjustments)}</td>
          <td class=""num"">{Money(doc.Taxable)}</td>
        </tr>
      </tbody>
    </table>
    <div class=""split"">
      <div>
        <section class=""box"">
          <h2>Referral Summary (This Period)</h2>
          <div class=""body"">
            <table class=""kv"">
              <tr><td>Eligible DB Profile Sales</td><td class=""v"">{doc.DbProfileSales}</td></tr>
              <tr><td>Eligible Partner Membership Sales</td><td class=""v"">{doc.PartnerPlanSales}</td></tr>
              <tr class=""emph""><td>Total Eligible Referrals</td><td class=""v"">{doc.Lines.Count}</td></tr>
            </table>
          </div>
        </section>
        <section class=""box"" style=""margin-top:10px"">
          <h2>TDS Details</h2>
          <div class=""body"">
            <table class=""kv"">
              <tr><td>TDS Section</td><td class=""v"">{H(tdsSection)}</td></tr>
              <tr><td>TDS Rate</td><td class=""v"">2%</td></tr>
              <tr><td>Annual Threshold</td><td class=""v"">&#8377;20,000 per recipient</td></tr>
              <tr><td>Cumulative Earnings (FY)</td><td class=""v"">{Rupee(doc.CumulativeFy)}</td></tr>
              <tr class=""emph""><td>TDS Deducted (This Invoice)</td><td class=""v"">{Rupee(doc.Tds)}</td></tr>
            </table>
          </div>
        </section>
      </div>
      <section class=""box"">
        <h2>Tax &amp; Payout Calculation</h2>
        <div class=""body"">
          <table class=""kv"">
            <tr><td>Gross Eligible Commission (A)</td><td class=""v"">{Rupee(doc.GrossCommission)}</td></tr>
            <tr><td>Less: Adjustments / Reversals</td><td class=""v"">{Rupee(doc.Adjustments)}</td></tr>
            <tr class=""emph""><td>Taxable Commission Value (B)</td><td class=""v"">{Rupee(doc.Taxable)}</td></tr>
            {gstRows}
            <tr><td>Less: TDS @ 2% u/s 393</td><td class=""v"">{Rupee(doc.Tds)}</td></tr>
            <tr class=""net""><td>Net Payable to Partner</td><td class=""v"">{Rupee(doc.NetPayable)}</td></tr>
          </table>
        </div>
      </section>
    </div>
    <div class=""words"">Amount in Words: {H(doc.AmountInWords)}</div>
    <section class=""notes"">
      <h2>Notes</h2>
      <ul>
        <li>This invoice is generated for referral commission earned on successful and eligible sales during the above period.</li>
        <li>GST is applicable at 18% where the partner is a registered supplier and liable to charge GST.</li>
        <li>TDS is deducted at 2% under the applicable commission / brokerage provision, subject to the applicable annual threshold.</li>
        <li>In case of any discrepancy, please raise a request through your ShareBizz Partner Dashboard within the applicable period.</li>
        <li>This is a computer-generated invoice and does not require a physical signature.</li>
      </ul>
    </section>
  </div>
</body>
</html>";
    }

    public static ReferralCommissionLineInput LineFrom(
        ReferralEarning earning,
        string? referredName,
        string? referredCode)
    {
        var sale = earning.Invoice;
        var orderId = First(sale?.OrderCode, referredCode, earning.ReferredEmail);
        var customer = First(referredName, earning.ReferredEmail);
        var label = customer.Length > 0 && !customer.Equals(orderId, StringComparison.OrdinalIgnoreCase)
            ? customer + " / " + orderId
            : First(orderId, customer, "Referral");
        var product = ProductLabel(sale);
        var when = sale != null && sale.InvoiceDate.Year > 1 ? sale.InvoiceDate : earning.ReferralDate;
        return new ReferralCommissionLineInput(
            label,
            product,
            when,
            earning.Amount,
            0,
            ReferralCommissionRules.IsPartnerPlan(sale?.ServiceName, sale?.PlanName, sale?.PaymentType),
            orderId);
    }

    private static ReferralCommissionDocument WithRevision(
        ReferralCommissionDocument? previous,
        ReferralCommissionDocument next)
    {
        if (previous == null || !string.IsNullOrWhiteSpace(previous.ApprovedAt))
            return next;

        var archived = Read(Write(previous));
        if (archived == null) return next;
        archived.Revisions = [];
        next.Revisions = previous.Revisions ?? [];
        next.Revisions.Add(archived);
        next.Version = Math.Max(1, previous.Version) + 1;
        return next;
    }

    private static string ProductLabel(Invoice? sale)
    {
        if (sale == null) return "Referral commission";
        var service = (sale.ServiceName ?? "").Trim();
        var plan = (sale.PlanName ?? "").Trim();
        if (plan.Length == 0) return service.Length == 0 ? "Referral commission" : service;
        if (service.Length == 0 || service.Contains(plan, StringComparison.OrdinalIgnoreCase)) return plan;
        return service + " (" + plan + ")";
    }

    private static string JoinAddress(UserAddress address)
    {
        string[] parts =
        [
            address.AddressLine ?? "",
            address.Address2 ?? "",
            address.City ?? "",
            address.District ?? "",
            address.Pincode ?? "",
            address.Country ?? "",
        ];
        return string.Join(", ", parts.Select(x => x.Trim()).Where(x => x.Length > 0));
    }

    private static string JoinState(string? name, string? code)
    {
        var left = (name ?? "").Trim();
        var right = (code ?? "").Trim();
        if (left.Length == 0) return right;
        if (right.Length == 0) return left;
        return left + ", " + right;
    }

    private static string First(params string?[] values)
    {
        foreach (var value in values)
        {
            var text = (value ?? "").Trim();
            if (text.Length > 0) return text;
        }

        return "";
    }

    private static string Blank(string? value, string fallback = "")
    {
        var text = (value ?? "").Trim();
        return text.Length > 0 ? text : fallback;
    }
}
