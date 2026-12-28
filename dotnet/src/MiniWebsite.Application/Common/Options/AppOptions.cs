namespace MiniWebsite.Application.Common.Options;

public class AppOptions
{
    public const string SectionName = "App";

    /// <summary>
    /// Days after an SBU DB Profile payment before Document Verification appears.
    /// Development uses <c>App:SbDocumentVerificationDays</c> in appsettings.Development.json.
    /// </summary>
    public int SbDocumentVerificationDays { get; set; } = 30;

    public string PublicHost { get; set; } = "sharebizz.com";

    /// <summary>
    /// Secret used to encrypt identity-card verify links. Empty falls back to the JWT signing key.
    /// </summary>
    public string IdCardVerifyKey { get; set; } = "";

    /// <summary>
    /// Public user-web site origin (no trailing slash). Serves the portal pages and the uploaded files under
    /// <c>/assets/upload/…</c>.
    /// </summary>
    public string SiteBaseUrl { get; set; } = "https://sharebizz.com";

    public string CustomerDashboardUrl => SitePage("dashboard");
    public string FranchiseeLoginUrl => SitePage("login");
    public string FranchiseAgreementUrl => SitePage("franchise-agreement");
    public string MembershipPaymentUrl => SitePage("payment/membership");

    /// <summary>When true, Swagger UI is available even outside Development (useful for first server test).</summary>
    public bool EnableSwagger { get; set; }

    /// <summary>When true, 500 responses include exception type, message, and stack (server debugging only).</summary>
    public bool ExposeExceptionDetails { get; set; }

    /// <summary>Folder under <see cref="SiteBaseUrl"/> for website uploads.</summary>
    public string WebsiteUploadsPath { get; set; } = "/assets/upload/websites";

    /// <summary>
    /// Absolute filesystem path for documentation image uploads (<c>uploads/documentation</c> on the site).
    /// </summary>
    public string DocumentationUploadsFsPath { get; set; } = "";

    /// <summary>Public URL prefix for docs help center (relative to <see cref="SiteBaseUrl"/> if starts with /).</summary>
    public string DocumentationPublicPrefix { get; set; } = "/docs/";

    /// <summary>Public URL prefix for Grow with MW user hub.</summary>
    public string GrowWithMwPublicPrefix { get; set; } = "/user/grow-with-mw/";

    /// <summary>
    /// Absolute filesystem path for kit uploads (user-web <c>public/assets/upload/kits</c>).
    /// </summary>
    public string KitsUploadsFsPath { get; set; } = "";

    /// <summary>Public URL path for kit files (relative to <see cref="SiteBaseUrl"/> unless absolute URL).</summary>
    public string KitsUploadsPublicPath { get; set; } = "/assets/upload/kits";

    /// <summary>
    /// Absolute filesystem path for user profile avatars (user-web <c>public/assets/upload/profile_image</c>).
    /// </summary>
    public string ProfileUploadsFsPath { get; set; } = "";

    /// <summary>Public relative path prefix for profile images, e.g. <c>assets/upload/profile_image</c>.</summary>
    public string ProfileUploadsRelativePath { get; set; } = "assets/upload/profile_image";

    /// <summary>
    /// Absolute filesystem path for franchisee KYC uploads (user-web <c>public/assets/upload/verification</c>).
    /// </summary>
    public string VerificationUploadsFsPath { get; set; } = "";

    /// <summary>Public relative path prefix, e.g. <c>assets/upload/verification</c>.</summary>
    public string VerificationUploadsRelativePath { get; set; } = "assets/upload/verification";

    /// <summary>Seller on customer tax invoices and recipient on referral commission invoices. Address, GSTIN, PAN, and LLPIN come from company records, not from sample artwork.</summary>
    public CompanyProfileOptions Company { get; set; } = new();

    /// <summary>Payout review windows. The infographic dates are the defaults and can be changed here.</summary>
    public PayoutPolicyOptions PayoutPolicy { get; set; } = new();

    private string SitePage(string path) => $"{SiteBaseUrl.TrimEnd('/')}/{path}";
}

public class CompanyProfileOptions
{
    public string LegalName { get; set; } = "Green Bug Online Services LLP";
    public string RegisteredAddress { get; set; } = "";
    public string City { get; set; } = "";
    public string Pincode { get; set; } = "";
    public string Gstin { get; set; } = "";
    public string Pan { get; set; } = "";
    public string Llpin { get; set; } = "";
    public string State { get; set; } = "";
    public string StateCode { get; set; } = "";
}

public class PayoutPolicyOptions
{
    /// <summary>Calendar days the partner has to approve, counted from the day the document was sent.</summary>
    public int PartnerReviewDays { get; set; } = 3;

    /// <summary>Final finance approval must be recorded at least this many days before the payout date.</summary>
    public int FinalAdminLeadDays { get; set; } = 2;
}
