using System.Globalization;
using System.Net;
using System.Text;
using MiniWebsite.Application.Common.Options;
using MiniWebsite.Domain.Common;
using MiniWebsite.Domain.Entities;

namespace MiniWebsite.Application.Admin.Invoices;

/// <summary>
/// ShareBizz customer tax invoice for a DB Profile or partner membership purchase.
/// Amounts and names come from the saved sale. Sample figures from the design are not used.
/// </summary>
public static class CustomerTaxInvoiceHtml
{
    private const string Purple = "#6C2EFF";

    public static string Render(Invoice invoice, CompanyProfileOptions? company)
    {
        company ??= new CompanyProfileOptions();
        var taxable = Taxable(invoice);
        var gst = Tax(invoice);
        var total = invoice.TotalAmount > 0
            ? invoice.TotalAmount
            : ReferralCommissionRules.Round(taxable + gst.Total);
        var qty = invoice.Quantity <= 0 ? 1 : invoice.Quantity;
        var sac = string.IsNullOrWhiteSpace(invoice.HsnSacCode) ? "998313" : invoice.HsnSacCode.Trim();
        var description = Describe(invoice);
        var invoiceDate = (invoice.InvoiceDate.Year > 1 ? invoice.InvoiceDate : AppClock.Now)
            .ToString("dd-MMM-yyyy", CultureInfo.InvariantCulture);
        var place = PlaceOfSupply(invoice.BillingState, invoice.BillingGstNumber);
        var paymentReference = Clean(invoice.RazorpayPaymentId);
        var orderId = First(invoice.OrderCode, invoice.ReferenceNumber, invoice.RazorpayOrderId);

        string H(string? value) => WebUtility.HtmlEncode(value ?? "");
        string Money(decimal value) => "₹" + value.ToString("N2", CultureInfo.CreateSpecificCulture("en-IN"));
        string Signed(decimal value) => value > 0 ? "(-) " + Money(value) : Money(0);

        var taxRows = new StringBuilder();
        if (gst.Intra)
        {
            taxRows.Append(PriceRow($"CGST @ {Rate(gst.Cgst, taxable, 9)}%", Money(gst.Cgst)));
            taxRows.Append(PriceRow($"SGST @ {Rate(gst.Sgst, taxable, 9)}%", Money(gst.Sgst)));
        }
        else
        {
            taxRows.Append(PriceRow($"IGST @ {Rate(gst.Igst, taxable, 18)}%", Money(gst.Igst)));
        }

        var customerGst = ReferralCommissionRules.IsRegisteredGstin(invoice.BillingGstNumber)
            ? Field("GSTIN", invoice.BillingGstNumber)
            : "";
        var paymentRows = new StringBuilder();
        paymentRows.Append(Field("Order ID", orderId));
        if (paymentReference.Length > 0)
            paymentRows.Append(Field("Payment Reference", paymentReference));
        paymentRows.Append(Field("Payment Status", StatusLabel(invoice.PaymentStatus)));

        var promoCode = Clean(invoice.PromoCode);
        var location = Location(company);

        return $@"<!DOCTYPE html>
<html>
<head>
  <meta charset=""UTF-8"">
  <title>Tax Invoice {H(invoice.InvoiceNumber)}</title>
  <link rel=""preconnect"" href=""https://fonts.googleapis.com"">
  <link href=""https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&amp;display=swap"" rel=""stylesheet"">
  <style>
    * {{ box-sizing: border-box; }}
    html, body {{ margin: 0; padding: 0; background: #eef0f4; color: #1f2937; font-family: Poppins, Arial, sans-serif; font-size: 11px; }}
    @page {{ size: A4 portrait; margin: 8mm; }}
    .actions {{ text-align: center; margin: 12px 0; }}
    .actions button {{ background: {Purple}; color: #fff; border: 0; border-radius: 8px; padding: 8px 16px; font-family: inherit; font-weight: 600; cursor: pointer; }}
    .sheet {{ width: min(210mm, calc(100% - 16px)); min-height: 297mm; margin: 0 auto 16px; background: #fff; padding: 10mm 9mm 8mm; }}
    .brand {{ display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }}
    .brand img {{ height: 58px; width: auto; }}
    .brand-fallback {{ font-size: 22px; font-weight: 700; color: #1e1b4b; }}
    .brand-fallback span {{ color: #ff7a18; }}
    .title {{ text-align: right; }}
    .title h1 {{ margin: 0; color: {Purple}; font-size: 26px; letter-spacing: 0.4px; line-height: 1; }}
    .pill {{ display: inline-block; margin-top: 8px; background: #f3e8ff; color: {Purple}; border-radius: 999px; padding: 4px 12px; font-size: 11px; font-weight: 600; }}
    .rule {{ height: 3px; margin: 10px 0 12px; background: linear-gradient(90deg, {Purple}, #b794f6); border-radius: 2px; }}
    .bar {{ background: #f4f5f7; border-radius: 6px; padding: 6px 10px 6px 12px; font-weight: 700; color: #111827; position: relative; }}
    .bar::before {{ content: """"; position: absolute; left: 0; top: 6px; bottom: 6px; width: 4px; background: {Purple}; border-radius: 2px; }}
    .seller {{ margin-top: 8px; }}
    .seller .name {{ font-size: 15px; font-weight: 700; margin: 8px 0 2px; }}
    .seller p {{ margin: 2px 0; color: #374151; }}
    .ids {{ margin-top: 8px; font-weight: 600; }}
    .meta {{ width: 100%; border-collapse: collapse; margin: 12px 0; }}
    .meta td {{ border: 1px solid #e5e7eb; padding: 8px 10px; width: 25%; vertical-align: top; }}
    .meta .k {{ display: block; color: #6b7280; font-size: 10px; margin-bottom: 2px; }}
    .meta .v {{ font-weight: 700; }}
    .split {{ display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 10px; }}
    .box {{ border: 1px solid #e5e7eb; border-radius: 8px; padding: 8px 10px 10px; }}
    .box .bar {{ margin: -2px -4px 8px; }}
    .field {{ display: grid; grid-template-columns: 72px 1fr; gap: 6px; margin: 3px 0; }}
    .field b {{ color: #4b5563; font-weight: 600; }}
    .lines {{ width: 100%; border-collapse: collapse; margin: 8px 0 12px; }}
    .lines th {{ background: #f3f4f6; color: #111827; font-weight: 700; text-align: center; padding: 7px 6px; border-bottom: 1px solid #e5e7eb; }}
    .lines td {{ padding: 7px 6px; border-bottom: 1px solid #eef0f3; text-align: center; }}
    .lines td.left {{ text-align: left; }}
    .lines tr.total td {{ font-weight: 700; background: #fafafa; }}
    .prices {{ width: 100%; border-collapse: collapse; margin-top: 8px; }}
    .prices td {{ padding: 5px 8px; }}
    .prices td:first-child {{ width: 46%; color: #374151; }}
    .prices td:nth-child(2) {{ width: 16px; color: #9ca3af; }}
    .prices td:last-child {{ font-weight: 600; }}
    .net td {{ background: #f5f0ff; font-weight: 700; }}
    .grand td {{ background: {Purple}; color: #fff; font-weight: 700; font-size: 13px; padding: 8px; }}
    .grand td:nth-child(2) {{ color: #fff; }}
    .words {{ margin-top: 10px; }}
    .words span {{ font-weight: 500; }}
    .terms {{ margin-top: 10px; }}
    .terms ol {{ margin: 8px 0 0 18px; padding: 0; }}
    .terms li {{ margin: 3px 0; }}
    @media screen and (max-width: 860px) {{
      .sheet {{ min-height: 0; padding: 14px; }}
      .split, .brand {{ grid-template-columns: 1fr; display: grid; }}
      .title {{ text-align: left; }}
      .meta td {{ display: block; width: auto; }}
    }}
    @media print {{
      body {{ background: #fff; }}
      .actions {{ display: none; }}
      .sheet {{ margin: 0; width: auto; min-height: auto; padding: 0; }}
      .split {{ display: grid; grid-template-columns: 1fr 1fr; }}
      .meta td {{ display: table-cell; width: 25%; }}
    }}
  </style>
</head>
<body>
  {DownloadActions()}
  <div class=""sheet"">
    <header class=""brand"">
      {Logo()}
      <div class=""title"">
        <h1>TAX INVOICE</h1>
        <div class=""pill"">Original for Recipient</div>
      </div>
    </header>
    <div class=""rule""></div>

    <div class=""bar"">Sold By / Seller</div>
    <div class=""seller"">
      <div class=""name"">{H(First(company.LegalName, "Green Bug Online Services LLP"))}</div>
      <p>Registered Office: {H(Dash(company.RegisteredAddress))}</p>
      <p>{H(location)}</p>
      <p class=""ids"">GSTIN : {H(Dash(company.Gstin))} &nbsp;|&nbsp; PAN : {H(Dash(company.Pan))} &nbsp;|&nbsp; LLPIN : {H(Dash(company.Llpin))}</p>
    </div>

    <table class=""meta"">
      <tr>
        <td><span class=""k"">Invoice Number</span><span class=""v"">{H(Dash(invoice.InvoiceNumber))}</span></td>
        <td><span class=""k"">Invoice Date</span><span class=""v"">{H(invoiceDate)}</span></td>
        <td><span class=""k"">Place of Supply</span><span class=""v"">{H(place)}</span></td>
        <td><span class=""k"">Reverse Charge</span><span class=""v"">No</span></td>
      </tr>
    </table>

    <div class=""split"">
      <section class=""box"">
        <div class=""bar"">Invoice To (Customer)</div>
        {Field("Name", First(invoice.BillingName, invoice.UserName))}
        {Field("Address", invoice.BillingAddress)}
        {Field("Pin code", invoice.BillingPincode)}
        {Field("State", invoice.BillingState)}
        {customerGst}
      </section>
      <section class=""box"">
        <div class=""bar"">Order &amp; Payment Details</div>
        {paymentRows}
      </section>
    </div>

    <table class=""lines"">
      <thead>
        <tr>
          <th style=""width:10%;"">Sr. No.</th>
          <th>Description of Service</th>
          <th style=""width:14%;"">SAC</th>
          <th style=""width:10%;"">Qty.</th>
          <th style=""width:20%;"">Taxable Value (₹)</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>1</td>
          <td class=""left"">{H(description)}</td>
          <td>{H(sac)}</td>
          <td>{qty.ToString(CultureInfo.InvariantCulture)}</td>
          <td>{H(Money(taxable))}</td>
        </tr>
        <tr class=""total"">
          <td colspan=""3"">Total</td>
          <td>{qty.ToString(CultureInfo.InvariantCulture)}</td>
          <td>{H(Money(taxable))}</td>
        </tr>
      </tbody>
    </table>

    <div class=""bar"">Product Pricing Details</div>
    <table class=""prices"">
      {PriceRow("Plan / Product", DescribePlan(invoice))}
      {PriceRow("Plan Price (MRP)", Money(invoice.OriginalAmount > 0 ? invoice.OriginalAmount : taxable))}
      {PriceRow("Discount", Signed(invoice.DiscountAmount))}
      {PriceRow("Promo Code", promoCode.Length == 0 ? "—" : promoCode)}
      {PriceRow("Promo Discount", Signed(invoice.PromoDiscount))}
      <tr class=""net"">{PriceCells("Net Price (Before Tax)", Money(taxable))}</tr>
      {taxRows}
      {PriceRow("Total GST (" + Rate(gst.Total, taxable, gst.Intra ? 18 : 18) + "%)", Money(gst.Total))}
      <tr class=""grand"">{PriceCells("Invoice Total", Money(total))}</tr>
    </table>

    <div class=""bar words"">Amount in Words: <span>{H(ReferralCommissionRules.InWords(total))}</span></div>

    <div class=""terms"">
      <div class=""bar"">Terms &amp; Conditions:</div>
      <ol>
        <li>This is a computer-generated tax invoice and does not require a physical signature.</li>
        <li>The tax amount is charged as per applicable GST laws in India.</li>
        <li>This invoice is issued for the purchase of ShareBizz services as mentioned above.</li>
        <li>For any queries, please contact us at billing@sharebizz.com.</li>
      </ol>
    </div>
  </div>
</body>
</html>";
    }

    public static string DownloadActions() => """
  <div class="actions"><button type="button" onclick="downloadBill()">Download Bill</button></div>
  <script>
  function downloadBill() {
    var name = (document.title || "invoice").replace(/[^\w.-]+/g, "-").replace(/^-+|-+$/g, "") || "invoice";
    var root = document.documentElement.cloneNode(true);
    root.querySelectorAll("script, .actions").forEach(function (node) { node.remove(); });
    var blob = new Blob(["<!DOCTYPE html>" + root.outerHTML], { type: "text/html;charset=utf-8" });
    var link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = name + ".html";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(link.href); }, 1500);
  }
  </script>
""";

    internal static string Describe(Invoice invoice)
    {
        var plan = First(invoice.PlanName, invoice.ServiceDescription, invoice.ServiceName);
        var validity = Clean(invoice.PlanValidity);
        var partner = ReferralCommissionRules.IsPartnerPlan(invoice.ServiceName, invoice.PlanName, invoice.PaymentType);
        if (plan.Length == 0)
            plan = partner ? "Partner Membership" : "Digital Business Profile";

        if (partner)
            return plan.Contains("ShareBizz", StringComparison.OrdinalIgnoreCase) ? plan : "ShareBizz " + plan;

        var detail = plan;
        if (validity.Length > 0 && !detail.Contains(validity, StringComparison.OrdinalIgnoreCase))
            detail = detail + " " + validity;
        if (validity.Length > 0 && !detail.Contains("Plan", StringComparison.OrdinalIgnoreCase))
            detail += " Plan";
        if (detail.Contains("Digital Business Profile", StringComparison.OrdinalIgnoreCase))
            return detail.StartsWith("ShareBizz", StringComparison.OrdinalIgnoreCase) ? detail : "ShareBizz " + detail;
        return "ShareBizz Digital Business Profile – " + detail;
    }

    private static decimal Taxable(Invoice invoice)
    {
        if (invoice.SubTotal > 0) return invoice.SubTotal;
        var net = invoice.OriginalAmount - invoice.DiscountAmount - invoice.PromoDiscount;
        return net > 0 ? ReferralCommissionRules.Round(net) : 0;
    }

    private readonly record struct TaxLines(decimal Cgst, decimal Sgst, decimal Igst)
    {
        public decimal Total => Cgst + Sgst + Igst;
        public bool Intra { get; init; }
    }

    private static TaxLines Tax(Invoice invoice)
    {
        var intra = invoice.CgstAmount > 0 || invoice.SgstAmount > 0
            || (invoice.IgstAmount <= 0 && invoice.IgstPercentage <= 0);
        if (intra)
            return new TaxLines(invoice.CgstAmount, invoice.SgstAmount, 0) { Intra = true };
        return new TaxLines(0, 0, invoice.IgstAmount) { Intra = false };
    }

    private static string Rate(decimal tax, decimal taxable, int fallback)
    {
        if (tax <= 0 || taxable <= 0) return fallback.ToString(CultureInfo.InvariantCulture);
        var percent = ReferralCommissionRules.Round(tax / taxable * 100m);
        return percent.ToString("0.##", CultureInfo.InvariantCulture);
    }

    private static string PlaceOfSupply(string? state, string? gstin)
    {
        var name = Clean(state);
        var code = ReferralCommissionRules.StateCodeFor(name, gstin);
        if (name.Length == 0 && string.IsNullOrWhiteSpace(code)) return "—";
        if (string.IsNullOrWhiteSpace(code)) return name;
        if (name.Length == 0) return code;
        return name + " (" + code + ")";
    }

    private static string Location(CompanyProfileOptions company)
    {
        var parts = new List<string>();
        var city = Clean(company.City);
        var state = Clean(company.State);
        if (city.Length > 0) parts.Add(city);
        if (state.Length > 0) parts.Add(state);
        var left = string.Join(", ", parts);
        var pin = Clean(company.Pincode);
        if (left.Length == 0 && pin.Length == 0) return "—";
        if (pin.Length == 0) return left;
        if (left.Length == 0) return pin;
        return left + " – " + pin;
    }

    private static string StatusLabel(string? status)
    {
        return Clean(status).ToLowerInvariant() switch
        {
            "success" or "paid" => "Paid",
            "failed" => "Failed",
            "refunded" or "refund" => "Refunded",
            _ => "Pending",
        };
    }

    private static string DescribePlan(Invoice invoice)
    {
        var plan = First(invoice.PlanName, invoice.ServiceDescription, invoice.ServiceName);
        var validity = Clean(invoice.PlanValidity);
        if (plan.Length == 0) return Describe(invoice);
        if (validity.Length == 0 || plan.Contains(validity, StringComparison.OrdinalIgnoreCase)) return plan;
        return plan + " – " + validity;
    }

    private static string Field(string label, string? value) =>
        $@"<div class=""field""><b>{WebUtility.HtmlEncode(label)}</b><span>: {WebUtility.HtmlEncode(Dash(value))}</span></div>";

    private static string PriceRow(string label, string value) =>
        "<tr>" + PriceCells(label, value) + "</tr>";

    private static string PriceCells(string label, string value) =>
        $"<td>{WebUtility.HtmlEncode(label)}</td><td>:</td><td>{WebUtility.HtmlEncode(value)}</td>";

    private static string Logo()
    {
        var uri = LogoUri.Value;
        if (uri.Length == 0)
            return @"<div class=""brand-fallback"">Share<span>Bizz</span></div>";
        return $@"<img src=""{uri}"" alt=""ShareBizz"">";
    }

    private static readonly Lazy<string> LogoUri = new(LoadLogo);

    private static string LoadLogo()
    {
        var assembly = typeof(CustomerTaxInvoiceHtml).Assembly;
        var name = assembly.GetManifestResourceNames().FirstOrDefault(n => n.EndsWith("sharebizz-logo.jpg", StringComparison.Ordinal));
        if (name == null) return "";
        using var stream = assembly.GetManifestResourceStream(name);
        if (stream == null) return "";
        using var memory = new MemoryStream();
        stream.CopyTo(memory);
        return "data:image/jpeg;base64," + Convert.ToBase64String(memory.ToArray());
    }

    private static string Dash(string? value)
    {
        var text = Clean(value);
        return text.Length == 0 ? "—" : text;
    }

    private static string Clean(string? value) => (value ?? "").Trim();

    private static string First(params string?[] values)
    {
        foreach (var value in values)
        {
            var text = Clean(value);
            if (text.Length > 0) return text;
        }
        return "";
    }
}
