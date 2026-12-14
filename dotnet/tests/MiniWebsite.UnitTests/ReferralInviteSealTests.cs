using MiniWebsite.Application.Registration;

namespace MiniWebsite.UnitTests;

public class ReferralInviteSealTests
{
    [Fact]
    public void Sealed_link_hides_the_email_and_rejects_a_changed_token()
    {
        const string key = "test-signing-key";
        var token = ReferralInviteSeal.Protect("akhileshuser2@yopmail.com", "DB666CF9", key);

        Assert.DoesNotContain("akhileshuser2", token, StringComparison.OrdinalIgnoreCase);
        Assert.True(ReferralInviteSeal.TryOpen(token, key, out var email, out var code));
        Assert.Equal("akhileshuser2@yopmail.com", email);
        Assert.Equal("DB666CF9", code);

        var flipped = token[..^1] + (token[^1] == 'a' ? 'b' : 'a');
        Assert.False(ReferralInviteSeal.TryOpen(flipped, key, out _, out _));
        Assert.False(ReferralInviteSeal.TryOpen(token, "other-key", out _, out _));
    }
}
