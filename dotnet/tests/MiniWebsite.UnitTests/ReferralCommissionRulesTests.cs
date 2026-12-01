using MiniWebsite.Application.Common.Options;
using MiniWebsite.Application.Portal;
using MiniWebsite.Domain.Common;
using MiniWebsite.Domain.Entities;

namespace MiniWebsite.UnitTests;

public class ReferralCommissionRulesTests
{
    [Theory]
    [InlineData(2026, 4, 11, 2026, 4, 11, 2026, 4, 25, true, "2026\u201327")]
    [InlineData(2026, 4, 25, 2026, 4, 11, 2026, 4, 25, true, "2026\u201327")]
    [InlineData(2026, 4, 26, 2026, 4, 26, 2026, 5, 10, false, "2026\u201327")]
    [InlineData(2026, 5, 10, 2026, 4, 26, 2026, 5, 10, false, "2026\u201327")]
    [InlineData(2026, 3, 10, 2026, 2, 26, 2026, 3, 10, false, "2025\u201326")]
    [InlineData(2026, 1, 26, 2026, 1, 26, 2026, 2, 10, false, "2025\u201326")]
    public void Payout_window_follows_the_5th_and_21st_cycles(
        int year, int month, int day,
        int startYear, int startMonth, int startDay,
        int endYear, int endMonth, int endDay,
        bool early,
        string financialYear)
    {
        var window = ReferralCommissionRules.ForSale(new DateOnly(year, month, day));
        Assert.Equal(new DateOnly(startYear, startMonth, startDay), window.Start);
        Assert.Equal(new DateOnly(endYear, endMonth, endDay), window.End);
        Assert.Equal(early, window.EarlyCycle);
        Assert.Equal(financialYear, window.FinancialYearLabel);
        Assert.Equal(early ? "11th–25th → 5th (Next Month)" : "26th–10th → 21st (Current Month)", window.CycleLabel);
    }

    [Fact]
    public void Gst_uses_one_structure()
    {
        var intra = ReferralCommissionRules.GstFor(3900m, true, true);
        Assert.Equal(351m, intra.Cgst);
        Assert.Equal(351m, intra.Sgst);
        Assert.Equal(0m, intra.Igst);

        var inter = ReferralCommissionRules.GstFor(3900m, true, false);
        Assert.Equal(0m, inter.Cgst);
        Assert.Equal(0m, inter.Sgst);
        Assert.Equal(702m, inter.Igst);

        var unregistered = ReferralCommissionRules.GstFor(3900m, false, true);
        Assert.Equal(0m, unregistered.Total);
    }

    [Fact]
    public void Tds_respects_the_annual_threshold()
    {
        Assert.Equal(0m, ReferralCommissionRules.TdsFor(0m, 3900m));
        Assert.Equal(0m, ReferralCommissionRules.TdsFor(20_000m, 0m));
        Assert.Equal(20m, ReferralCommissionRules.TdsFor(20_000m, 1_000m));
        Assert.Equal(40m, ReferralCommissionRules.TdsFor(19_000m, 2_000m));
        Assert.Equal(78m, ReferralCommissionRules.TdsFor(25_000m, 3900m));
    }

    [Fact]
    public void Net_payable_is_written_in_rupees()
    {
        Assert.Equal(
            "Rupees Four Thousand Five Hundred Twenty Four Only",
            ReferralCommissionRules.InWords(4524m));
    }

    [Fact]
    public void Invoice_uses_partner_and_company_records_not_sample_figures()
    {
        var partner = new User
        {
            Email = "partner@example.com",
            FirstName = "Asha",
            LastName = "Shah",
            Password = "hash",
            UserCode = "FRP1A2B3C4D",
            AssignedRole = new Role { Prefix = "FRP" },
        };
        partner.Address.AddressLine = "12 Partner Lane";
        partner.Address.City = "Pune";
        partner.Address.State = "Maharashtra";
        partner.Address.Pincode = "411001";
        partner.Address.Gst = "27ABCDE1234F1Z5";

        var window = ReferralCommissionRules.ForSale(new DateOnly(2026, 4, 12));
        var document = ReferralCommissionInvoiceFactory.Create(
            "INVTEST0001",
            new DateTime(2026, 5, 5),
            partner,
            new FranchiseVerification { PanNumber = "ABCDE1234F", PanFullName = "Asha Shah" },
            new CompanyProfileOptions
            {
                LegalName = "Green Bug Online Services LLP",
                RegisteredAddress = "Registered office",
                Gstin = "27AABCU9603R1ZM",
                State = "Maharashtra",
                StateCode = "27",
            },
            window,
            [
                new ReferralCommissionLineInput("CUST-1 / ORD00000001", "DB Profile (1 Year)", new DateTime(2026, 4, 12), 100m, 0m, false, "ORD00000001"),
            ],
            0m,
            null);

        Assert.Equal(100m, document.Taxable);
        Assert.Equal(9m, document.Cgst);
        Assert.Equal(9m, document.Sgst);
        Assert.Equal(0m, document.Igst);
        Assert.Equal(0m, document.Tds);
        Assert.Equal(118m, document.NetPayable);
        Assert.Equal("Asha Shah", document.PartnerName);
        Assert.Equal("FRP", document.UserType);
        Assert.Equal("Green Bug Online Services LLP", document.CompanyLegalName);
        Assert.Contains("ORD00000001", document.OrderIds);

        var html = ReferralCommissionInvoiceFactory.ToHtml(document);
        Assert.Contains("TAX INVOICE", html);
        Assert.Contains("CGST @ 9%", html);
        Assert.Contains("corresponding to Section 194H", html);
        Assert.DoesNotContain("STATEMENT", html);
        Assert.Contains("Green Bug Online Services LLP", html);
        Assert.DoesNotContain("350.00", html);
        Assert.DoesNotContain("4,524.00", html);
        Assert.Contains("Rupees One Hundred Eighteen Only", html);
        Assert.Contains("Poppins", html);
    }

    [Fact]
    public void A_second_draft_keeps_the_previous_version()
    {
        var partner = new User
        {
            Email = "partner@example.com",
            FirstName = "Asha",
            Password = "hash",
            AssignedRole = new Role { Prefix = "SBU" },
        };
        var window = ReferralCommissionRules.ForSale(new DateOnly(2026, 4, 12));
        var company = new CompanyProfileOptions();
        var first = ReferralCommissionInvoiceFactory.Create(
            "INV1", new DateTime(2026, 5, 5), partner, null, company, window,
            [new ReferralCommissionLineInput("A", "DB Profile", new DateTime(2026, 4, 12), 100m, 0m, false, "ORD1")],
            0m, null);
        var second = ReferralCommissionInvoiceFactory.Create(
            "INV1", new DateTime(2026, 5, 5), partner, null, company, window,
            [
                new ReferralCommissionLineInput("A", "DB Profile", new DateTime(2026, 4, 12), 100m, 0m, false, "ORD1"),
                new ReferralCommissionLineInput("B", "Franchisee Partner Plan", new DateTime(2026, 4, 18), 50m, 0m, true, "ORD2"),
            ],
            0m, first);

        Assert.Equal(2, second.Version);
        Assert.Single(second.Revisions);
        Assert.Equal(100m, second.Revisions[0].Taxable);
        Assert.Equal(150m, second.Taxable);
        Assert.Equal(1, second.DbProfileSales);
        Assert.Equal(1, second.PartnerPlanSales);
        var statement = ReferralCommissionInvoiceFactory.ToHtml(second);
        Assert.Contains("STATEMENT", statement);
        Assert.Contains("Not registered", statement);
        Assert.DoesNotContain("CGST", statement);
        Assert.DoesNotContain("IGST", statement);
        Assert.DoesNotContain("TAX INVOICE", statement);
    }

    [Fact]
    public void Tax_invoice_menu_sits_after_document_verification()
    {
        static string AfterVerification(IReadOnlyList<string> items)
        {
            var index = 0;
            while (index < items.Count && items[index] != PortalMenu.Verification) index++;
            return items[index + 1];
        }

        Assert.Equal(PortalMenu.TaxInvoice, AfterVerification(PortalMenu.FeaturesFor(RolePrefixes.FranchisePartner)));
        Assert.Equal(PortalMenu.TaxInvoice, AfterVerification(PortalMenu.FeaturesFor(RolePrefixes.ShareBizzUser)));

        var duringVerification = OnboardingAccess.OpenFeatures(
            RolePrefixes.FranchisePartner, OnboardingStage.DocumentVerification, null, new DateTime(2026, 11, 27));
        Assert.DoesNotContain(PortalMenu.TaxInvoice, duringVerification);

        var ready = OnboardingAccess.OpenFeatures(
            RolePrefixes.FranchisePartner, OnboardingStage.ReadyToSell, null, new DateTime(2026, 11, 27));
        Assert.Equal(PortalMenu.TaxInvoice, AfterVerification(ready));
    }
}
