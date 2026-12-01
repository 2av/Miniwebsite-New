using MiniWebsite.Application.Portal;
using MiniWebsite.Domain.Common;

namespace MiniWebsite.UnitTests;

public class PayoutWorkflowTests
{
    [Fact]
    public void Main_sequence_has_the_thirteen_payout_steps_in_order()
    {
        Assert.Equal(
            [
                "Commission Calculated",
                "Eligibility Verified",
                "Document Preview Generated",
                "Pending Internal Approval",
                "Internal Approved",
                "Awaiting Partner Approval",
                "Partner Approved",
                "Document Issued",
                "Pending Final Admin Approval",
                "Final Approved",
                "Payout Scheduled",
                "Payment Processing",
                "Paid Successfully",
            ],
            PayoutWorkflowStatus.Main);
    }

    [Fact]
    public void Payout_date_follows_the_5th_and_21st_calendar()
    {
        var early = ReferralCommissionRules.ForSale(new DateOnly(2026, 4, 11));
        Assert.Equal(new DateOnly(2026, 5, 5), early.PayoutDate);
        Assert.Equal(ReferralCommissionRules.ForSale(new DateOnly(2026, 4, 26)).Key, ReferralCommissionRules.Next(early).Key);
        Assert.Equal("11 Apr 2026 – 25 Apr 2026", early.BillCycleDate);
        Assert.Equal("26 Apr 2026 – 10 May 2026", ReferralCommissionRules.Next(early).BillCycleDate);

        var late = ReferralCommissionRules.ForSale(new DateOnly(2026, 4, 26));
        Assert.Equal(new DateOnly(2026, 5, 21), late.PayoutDate);
        Assert.True(ReferralCommissionRules.TryFromKey(late.Key, out var parsed));
        Assert.Equal(late.PayoutDate, parsed.PayoutDate);
    }

    [Fact]
    public void Review_window_and_bank_check_do_not_expose_account_numbers()
    {
        var sent = new DateTime(2026, 11, 1, 9, 0, 0);
        Assert.False(PayoutWorkflow.ReviewExpired(sent, new DateTime(2026, 11, 4, 18, 0, 0), 3));
        Assert.True(PayoutWorkflow.ReviewExpired(sent, new DateTime(2026, 11, 5, 0, 1, 0), 3));
        Assert.True(PayoutWorkflow.AdminWindowMissed(new DateOnly(2026, 5, 5), new DateTime(2026, 5, 4), 2));
        Assert.False(PayoutWorkflow.AdminWindowMissed(new DateOnly(2026, 5, 5), new DateTime(2026, 5, 3), 2));

        Assert.False(PayoutWorkflow.GstBlocksDocument(""));
        Assert.True(PayoutWorkflow.GstBlocksDocument("not-a-gstin"));
        Assert.False(PayoutWorkflow.GstBlocksDocument("06AABCU9603R1ZM"));
        Assert.True(PayoutWorkflow.BankCanReceive(null, null, "name@okaxis"));
        Assert.False(PayoutWorkflow.BankCanReceive("12", "HDFC", null));
        Assert.True(PayoutWorkflow.BankCanReceive("12345678901", "HDFC0000279", null));
    }

    [Fact]
    public void Partner_does_not_see_a_draft_still_inside_finance()
    {
        Assert.False(PayoutWorkflowStatus.ShownToPartner(PayoutWorkflowStatus.PendingInternalApproval));
        Assert.True(PayoutWorkflowStatus.PartnerCanDecide(PayoutWorkflowStatus.AwaitingPartnerApproval));
        Assert.True(PayoutWorkflowStatus.PartnerCanDecide(PayoutWorkflowStatus.AwaitingPartnerResubmission));
        Assert.False(PayoutWorkflowStatus.PartnerCanDecide(PayoutWorkflowStatus.PaidSuccessfully));
    }
}
