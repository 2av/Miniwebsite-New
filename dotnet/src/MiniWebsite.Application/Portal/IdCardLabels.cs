using MiniWebsite.Domain.Common;

namespace MiniWebsite.Application.Portal;

/// <summary>Role title and organisation line printed on the ShareBizz identity card.</summary>
public static class IdCardLabels
{
    public static string CardCode(int userId) => $"SB-{userId.ToString("D6", System.Globalization.CultureInfo.InvariantCulture)}";

    public static bool TryParseCardCode(string? raw, out int userId)
    {
        userId = 0;
        if (string.IsNullOrWhiteSpace(raw)) return false;
        var value = raw.Trim().ToUpperInvariant().Replace(" ", "");
        if (value.StartsWith("ID:", StringComparison.Ordinal)) value = value[3..];
        if (value.StartsWith("SB-", StringComparison.Ordinal)) value = value[3..];
        else if (value.StartsWith("SB", StringComparison.Ordinal) && value.Length > 2 && char.IsDigit(value[2]))
            value = value[2..];
        return int.TryParse(value, System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out userId)
               && userId > 0;
    }

    public static (string Title, string Type) For(string? prefix, string? roleName)
    {
        var p = (prefix ?? "").Trim().ToUpperInvariant();
        return p switch
        {
            RolePrefixes.FieldSalesTeam => ("Sales Team", "ShareBizz Employee"),
            RolePrefixes.FieldSalesPartner => ("Sales Team", "ShareBizz Partner"),
            RolePrefixes.FranchisePartner => ("Franchisee Partner", "ShareBizz Partner"),
            RolePrefixes.DigitalMarketingPartner => ("Digital Marketing Partner", "ShareBizz Partner"),
            RolePrefixes.PrintShopPartner => ("Print Shop Partner", "ShareBizz Partner"),
            RolePrefixes.SocialMediaPartner => ("Social Media Partner", "ShareBizz Partner"),
            _ => (string.IsNullOrWhiteSpace(roleName) ? "ShareBizz Partner" : roleName.Trim(), "ShareBizz Partner"),
        };
    }

    public static bool IdentityVerified(string? stage) =>
        string.Equals(stage, OnboardingStage.Approved, StringComparison.OrdinalIgnoreCase)
        || string.Equals(stage, OnboardingStage.ReadyToSell, StringComparison.OrdinalIgnoreCase);

    public static string AccountStatus(string? status) =>
        string.Equals(status, "ACTIVE", StringComparison.OrdinalIgnoreCase)
        || string.Equals(status, "Active", StringComparison.OrdinalIgnoreCase)
            ? "Active"
            : "InActive";
}
