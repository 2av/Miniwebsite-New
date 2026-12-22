using MiniWebsite.Domain.Common;

namespace MiniWebsite.Application.Registration;

public sealed record ReferralInviteProduct(string Id, string UserType, string Path, string InviteText);

/// <summary>Products each user type can sell or refer from ShareBizz Referral.</summary>
public static class ReferralInviteProducts
{
    public const string DbProfile = "db-profile";
    public const string Franchise = "franchise";
    public const string PrintShop = "print-shop";

    private static readonly ReferralInviteProduct DbProfileProduct = new(
        DbProfile,
        "ShareBizz DB Profile",
        "/registration/customer",
        "A ShareBizz user invited you to create a Digital Business Profile. Open the link above to register.");

    private static readonly ReferralInviteProduct FranchiseProduct = new(
        Franchise,
        "SB Franchise sales",
        "/registration/franchisee",
        "A ShareBizz user invited you to register as a Franchise Partner. Open the link above to register.");

    private static readonly ReferralInviteProduct PrintShopProduct = new(
        PrintShop,
        "Print Shop Partner",
        "/registration/print-shop",
        "A ShareBizz user invited you to register as a Print Shop Partner. Open the link above to register.");

    public static IReadOnlyList<ReferralInviteProduct> ForPrefix(string? prefix)
    {
        var key = (prefix ?? "").Trim().ToUpperInvariant();
        if (key == RolePrefixes.FieldSalesTeam)
            return [DbProfileProduct, FranchiseProduct, PrintShopProduct];
        return [DbProfileProduct, FranchiseProduct];
    }

    public static ReferralInviteProduct? Resolve(string? prefix, string? registrationType)
    {
        var options = ForPrefix(prefix);
        var id = string.IsNullOrWhiteSpace(registrationType) ? DbProfile : registrationType.Trim().ToLowerInvariant();
        return options.FirstOrDefault(item => item.Id == id);
    }
}
