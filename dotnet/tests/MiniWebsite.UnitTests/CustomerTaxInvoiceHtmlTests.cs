using MiniWebsite.Application.Admin.Invoices;
using MiniWebsite.Application.Common.Options;
using MiniWebsite.Domain.Common;
using MiniWebsite.Domain.Entities;

namespace MiniWebsite.UnitTests;

public class CustomerTaxInvoiceHtmlTests
{
    [Fact]
    public void Db_profile_invoice_uses_the_sale_and_company_records()
    {
        var html = CustomerTaxInvoiceHtml.Render(ProfileInvoice(), Company());

        Assert.Contains("TAX INVOICE", html);
        Assert.Contains("Original for Recipient", html);
        Assert.Contains("Green Bug Online Services LLP", html);
        Assert.Contains("Plot 12, Sector 5", html);
        Assert.Contains("Gurugram, Haryana – 122001", html);
        Assert.Contains("06AAGCG1234F1Z5", html);
        Assert.Contains("AAGCG1234F", html);
        Assert.Contains("AAB-1234", html);
        Assert.Contains("INV10000001", html);
        Assert.Contains("21-Nov-2026", html);
        Assert.Contains("Haryana (06)", html);
        Assert.Contains("Reverse Charge", html);
        Assert.Contains(">No<", html);
        Assert.Contains("Meera Shah", html);
        Assert.Contains("14 Market Road", html);
        Assert.Contains("122001", html);
        Assert.Contains("06AABCU9603R1ZM", html);
        Assert.Contains("ORD10000021", html);
        Assert.Contains("pay_abc123", html);
        Assert.Contains(": Paid", html);
        Assert.DoesNotContain("Payment Mode", html);
        Assert.Contains("ShareBizz Digital Business Profile – 1 Year Plan", html);
        Assert.Contains("998313", html);
        Assert.Contains("₹1,000.00", html);
        Assert.Contains("(-) ₹100.00", html);
        Assert.Contains("SAVE10", html);
        Assert.Contains("(-) ₹50.00", html);
        Assert.Contains("₹850.00", html);
        Assert.Contains("CGST @ 9%", html);
        Assert.Contains("SGST @ 9%", html);
        Assert.Contains("₹76.50", html);
        Assert.DoesNotContain("IGST", html);
        Assert.Contains("₹1,003.00", html);
        Assert.Contains(ReferralCommissionRules.InWords(1003m), html);
        Assert.Contains("billing@sharebizz.com", html);
        Assert.Contains("data:image/png;base64,", html);
        Assert.DoesNotContain("KIROVA", html);
        Assert.DoesNotContain("4,718.82", html);
        Assert.DoesNotContain("INV-SB-25001234", html);
        Assert.DoesNotContain("998399", html);
        Assert.DoesNotContain("Rahul Aggarwal", html);
    }

    [Fact]
    public void Inter_state_invoice_shows_igst_only()
    {
        var invoice = ProfileInvoice();
        invoice.BillingState = "Maharashtra";
        invoice.BillingGstNumber = null;
        invoice.CgstAmount = 0;
        invoice.SgstAmount = 0;
        invoice.IgstAmount = 153m;
        invoice.IgstPercentage = 18;
        invoice.TotalAmount = 1003m;

        var html = CustomerTaxInvoiceHtml.Render(invoice, Company());

        Assert.Contains("Maharashtra (27)", html);
        Assert.Contains("IGST @ 18%", html);
        Assert.Contains("₹153.00", html);
        Assert.DoesNotContain("CGST", html);
        Assert.DoesNotContain("SGST", html);
        Assert.DoesNotContain("06AABCU9603R1ZM", html);
    }

    [Fact]
    public void Membership_invoice_uses_the_partner_plan_name()
    {
        var invoice = ProfileInvoice();
        invoice.ServiceName = PlanCommissionValues.CategoryMembership;
        invoice.PaymentType = PlanCommissionValues.CategoryMembership;
        invoice.PlanName = "Franchisee Partner Plan";
        invoice.PlanValidity = null;
        invoice.ServiceDescription = "Franchisee Partner Plan";

        var html = CustomerTaxInvoiceHtml.Render(invoice, new CompanyProfileOptions());

        Assert.Contains("ShareBizz Franchisee Partner Plan", html);
        Assert.Contains("GSTIN : —", html);
        Assert.Contains("Registered Office: —", html);
        Assert.DoesNotContain("[Company GSTIN]", html);
        Assert.DoesNotContain("[Registered Office Address]", html);
    }

    [Fact]
    public void Empty_payment_reference_is_omitted()
    {
        var invoice = ProfileInvoice();
        invoice.RazorpayPaymentId = "";
        invoice.PaymentStatus = "Pending";

        var html = CustomerTaxInvoiceHtml.Render(invoice, Company());

        Assert.DoesNotContain("Payment Reference", html);
        Assert.Contains(": Pending", html);
    }

    private static Invoice ProfileInvoice() => new()
    {
        InvoiceNumber = "INV10000001",
        InvoiceDate = new DateTime(2026, 11, 21),
        OrderCode = "ORD10000021",
        BillingName = "Meera Shah",
        BillingAddress = "14 Market Road",
        BillingState = "Haryana",
        BillingPincode = "122001",
        BillingGstNumber = "06AABCU9603R1ZM",
        OriginalAmount = 1000m,
        DiscountAmount = 100m,
        PromoCode = "SAVE10",
        PromoDiscount = 50m,
        SubTotal = 850m,
        CgstAmount = 76.50m,
        SgstAmount = 76.50m,
        IgstAmount = 0,
        IgstPercentage = 0,
        TotalAmount = 1003m,
        HsnSacCode = "998313",
        Quantity = 1,
        RazorpayPaymentId = "pay_abc123",
        PaymentStatus = "Success",
        ServiceName = PlanCommissionValues.CategoryDbProfile,
        PlanName = "1 Year",
        PlanValidity = "1 Year",
        ServiceDescription = "1 Year",
    };

    private static CompanyProfileOptions Company() => new()
    {
        LegalName = "Green Bug Online Services LLP",
        RegisteredAddress = "Plot 12, Sector 5",
        City = "Gurugram",
        State = "Haryana",
        Pincode = "122001",
        Gstin = "06AAGCG1234F1Z5",
        Pan = "AAGCG1234F",
        Llpin = "AAB-1234",
    };
}
