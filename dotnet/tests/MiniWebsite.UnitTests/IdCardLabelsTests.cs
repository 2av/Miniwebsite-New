using MiniWebsite.Application.Portal;
using MiniWebsite.Domain.Common;

namespace MiniWebsite.UnitTests;

public class IdCardLabelsTests
{
    [Theory]
    [InlineData(RolePrefixes.FieldSalesTeam, "Sales Team", "ShareBizz Employee")]
    [InlineData(RolePrefixes.FieldSalesPartner, "Sales Team", "ShareBizz Partner")]
    [InlineData(RolePrefixes.FranchisePartner, "Franchisee Partner", "ShareBizz Partner")]
    public void Role_titles_match_the_identity_card(string prefix, string title, string type)
    {
        var labels = IdCardLabels.For(prefix, "ignored");
        Assert.Equal(title, labels.Title);
        Assert.Equal(type, labels.Type);
    }

    [Theory]
    [InlineData("SB-000032", 32)]
    [InlineData("sb-32", 32)]
    [InlineData("ID: SB-000032", 32)]
    public void Card_codes_parse_to_the_user_id(string code, int userId)
    {
        Assert.True(IdCardLabels.TryParseCardCode(code, out var parsed));
        Assert.Equal(userId, parsed);
        Assert.Equal("SB-000032", IdCardLabels.CardCode(32));
    }
}
