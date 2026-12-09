using MiniWebsite.Application.Portal;
using MiniWebsite.Domain.Common;

namespace MiniWebsite.UnitTests;

public class ReferralRowLabelsTests
{
    [Fact]
    public void Missing_card_has_no_profile_status()
    {
        Assert.Equal(("-", ""), ReferralRowLabels.DbProfileStatus(null, "Active", null));
        Assert.Equal(("-", ""), ReferralRowLabels.DbProfileStatus(0, "Active", null));
    }

    [Theory]
    [InlineData("Suspended")]
    [InlineData("inactive")]
    [InlineData("InActive")]
    public void Suspended_profiles_share_one_label(string status)
    {
        var (text, css) = ReferralRowLabels.DbProfileStatus(5, status, null);
        Assert.Equal("Suspended", text);
        Assert.Equal("bg-unpaid", css);
    }

    [Fact]
    public void Past_expiry_uses_the_documented_expired_on_label()
    {
        var expiry = AppClock.Today.AddDays(-1);
        var (text, css) = ReferralRowLabels.DbProfileStatus(5, "Active", expiry);
        Assert.Equal("Expired on " + expiry.ToString("dd-MM-yyyy"), text);
        Assert.Equal("bg-secondary", css);
        Assert.Equal("bg-secondary", ReferralRowLabels.StatusClass(text));
    }

    [Fact]
    public void Current_card_stays_active()
    {
        var (text, css) = ReferralRowLabels.DbProfileStatus(5, "Active", AppClock.Today);
        Assert.Equal("Active", text);
        Assert.Equal("bg-success", css);
    }

    [Theory]
    [InlineData("Eligible", "bg-success")]
    [InlineData("Paid on 01-12-2026", "bg-success")]
    [InlineData("Pending", "bg-pending")]
    [InlineData("Not Eligible", "not-eligible")]
    [InlineData("Rejected", "bg-unpaid")]
    [InlineData("Unknown", "")]
    public void Status_class_matches_the_label(string label, string css) =>
        Assert.Equal(css, ReferralRowLabels.StatusClass(label));

    [Fact]
    public void Order_description_adds_the_plan_only_when_the_name_does_not_already_contain_it()
    {
        Assert.Equal("Website (Gold)", ReferralRowLabels.DescribeOrder("Website", "Gold"));
        Assert.Equal("Website Gold", ReferralRowLabels.DescribeOrder("Website Gold", "Gold"));
        Assert.Equal("Gold", ReferralRowLabels.DescribeOrder("  ", "Gold"));
        Assert.Equal("Website", ReferralRowLabels.DescribeOrder("Website", null));
    }

    [Fact]
    public void Partner_invoice_approval_follows_whether_an_invoice_exists_and_its_payment_status()
    {
        Assert.Equal(("Pending", "warn"), ReferralRowLabels.PartnerInvoiceApproval(null, false));
        Assert.Equal(("Rejected", "danger"), ReferralRowLabels.PartnerInvoiceApproval("Rejected", true));
        Assert.Equal(("Approved", "ok"), ReferralRowLabels.PartnerInvoiceApproval("Paid", true));
        Assert.Equal(("Approved", "ok"), ReferralRowLabels.PartnerInvoiceApproval("success", true));
        Assert.Equal(("Pending", "warn"), ReferralRowLabels.PartnerInvoiceApproval("Created", true));
    }
}
