using Microsoft.Extensions.Options;
using MiniWebsite.Application.Common.Options;
using MiniWebsite.Application.Portal;

namespace MiniWebsite.UnitTests;

public class IdCardVerifyTokenTests
{
    private static IdCardVerifyTokenService Service() =>
        new(
            Options.Create(new AppOptions { IdCardVerifyKey = "unit-test-id-card-key" }),
            Options.Create(new JwtOptions { Key = "unused-jwt-key-for-id-card-tests" }));

    [Fact]
    public void Token_round_trips_and_hides_the_serial()
    {
        var service = Service();
        var token = service.Protect(4);
        Assert.DoesNotContain("SB-", token, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("000004", token, StringComparison.Ordinal);
        Assert.True(service.TryUnprotect(token, out var userId));
        Assert.Equal(4, userId);
        Assert.NotEqual(service.Protect(4), service.Protect(5));
    }

    [Theory]
    [InlineData("SB-000004")]
    [InlineData("4")]
    [InlineData("not-a-token")]
    public void Plain_serials_and_tampered_values_are_rejected(string value)
    {
        Assert.False(Service().TryUnprotect(value, out _));
    }
}
