using MiniWebsite.Domain.Common;

namespace MiniWebsite.UnitTests;

public class CouponValuesTests
{
    [Fact]
    public void DisplayStatus_becomes_Expired_after_the_validity_date()
    {
        var yesterday = AppClock.Today.AddDays(-1);
        Assert.Equal(CouponValues.StatusExpired, CouponValues.DisplayStatus(CouponValues.StatusActive, yesterday));
        Assert.Equal(CouponValues.StatusExpired, CouponValues.DisplayStatus(CouponValues.StatusInActive, yesterday));
    }

    [Fact]
    public void DisplayStatus_keeps_the_stored_status_until_the_validity_date_passes()
    {
        var tomorrow = AppClock.Today.AddDays(1);
        Assert.Equal(CouponValues.StatusActive, CouponValues.DisplayStatus("active", tomorrow));
        Assert.Equal(CouponValues.StatusActive, CouponValues.DisplayStatus(CouponValues.StatusActive, null));
        Assert.Equal(CouponValues.StatusInActive, CouponValues.DisplayStatus("paused", tomorrow));
        Assert.Equal(CouponValues.StatusInActive, CouponValues.DisplayStatus(null, null));
    }
}
