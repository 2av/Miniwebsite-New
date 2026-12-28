namespace MiniWebsite.Application.Portal.Dtos;

public record PortalMeDto(
    int UserId,
    string Email,
    string Name,
    string Role,
    string? ReferralCode,
    string CollaborationEnabled,
    string SaleskitEnabled,
    string Influencer,
    bool MwPaid,
    bool FranchiseAgreementPaid,
    bool FranchiseVerified,
    string? ProfileImageUrl = null,
    bool FranchiseInvoiceAvailable = false,
    int? FranchiseInvoiceId = null,
    string? RoleName = null,
    string? RolePrefix = null,
    string? OnboardingStage = null,
    DateTime? ReferralEligibleAt = null,
    bool ReadyToInitiateSales = false,
    string? MembershipFeeLabel = null,
    DateTime? DocumentVerificationEligibleAt = null);

public record ProfileImageUploadDto(string ImagePath, string ProfileImageUrl);

public sealed record ProfileImageContent(byte[] Content, string ContentType);

public record BankDetailsDto(
    string? BankName,
    string? AccountHolder,
    string? AccountNumber,
    string? IfscCode,
    string? UpiId,
    string? UpiName);

public record ReferralEarningRowDto(
    int Id,
    string? ReferredEmail,
    string? Status,
    decimal Amount,
    string? ReferralDateDisplay,
    string? PaymentStatus);

/// <summary>One referred-user row on the portal referral page.</summary>
public record ReferredUserRowDto(
    int? UserId,
    string ReferredUserId,
    int? CardId,
    string DbId,
    bool DbIdIsLink,
    string? Email,
    string? Name,
    string? Phone,
    string JoinedOnDisplay,
    string DateCreatedDisplay,
    string ExpiryDateDisplay,
    string DbProfileStatus,
    string DbProfileStatusClass,
    string OrderDescription,
    string CommissionStatus,
    string CommissionStatusClass,
    decimal CommissionAmount,
    decimal TotalPayableAmount,
    int? PartnerInvoiceId,
    string PartnerInvoiceApproval,
    string PartnerInvoiceApprovalClass,
    string SbPayoutStatus,
    string SbPayoutStatusClass);

public record ReferralPageDto(
    string Role,
    bool IsTeamView,
    string PageTitle,
    string ReferralCode,
    string ReferralLink,
    decimal PendingAmount,
    decimal TotalEarning,
    int ReferralCount,
    int TotalSales,
    int TotalMwCreated,
    bool BankDetailsComplete,
    BankDetailsDto Bank,
    IReadOnlyList<ReferredUserRowDto> ReferredUsers,
    /// <summary>Legacy simple earnings list (kept for older clients).</summary>
    IReadOnlyList<ReferralEarningRowDto> Earnings,
    int SuccessfulReferrals = 0,
    int PendingReferrals = 0,
    decimal EligibleCommission = 0);

public record SaveBankDetailsRequest(
    string Email,
    string BankName,
    string AccountHolder,
    string AccountNumber,
    string IfscCode,
    string UpiId,
    string UpiName);

public record InvoiceListItemDto(
    int Id,
    string? InvoiceNumber,
    string? InvoiceDateDisplay,
    decimal Amount,
    string? Status);

public record BillingInvoicesDto(
    IReadOnlyList<MembershipInvoiceRowDto> Membership,
    IReadOnlyList<SelfInvoiceRowDto> SelfInvoices);

public record MembershipInvoiceRowDto(
    int InvoiceId,
    int Year,
    string InvoiceNumber,
    string InvoiceDate,
    string PlanName,
    decimal Amount,
    string Status);

public record SelfInvoiceRowDto(
    int InvoiceId,
    string InvoiceNumber,
    string InvoiceDate,
    string EarningsPeriod,
    string FinancialYear,
    decimal Amount,
    string Status);

public record InvoiceDetailDto(
    int Id,
    string? InvoiceNumber,
    string? InvoiceDateDisplay,
    string? UserName,
    string? UserEmail,
    string? UserContact,
    string? CompanyName,
    decimal Amount,
    string? GstNumber,
    string? HtmlPreviewHint);

public record VerificationStatusDto(
    string Status,
    string? Message,
    bool CanSubmit,
    bool AgreementPaid,
    bool IsLocked = false,
    string? PanCardUrl = null,
    string? AadhaarFrontUrl = null,
    string? AadhaarBackUrl = null,
    string? AdminRemarks = null,
    string? ReviewedAtDisplay = null,
    string? ReviewedBy = null,
    string? GstCertificateUrl = null,
    string? AgreementUrl = null,
    string? GstNumber = null,
    string? BankName = null,
    string? AccountHolder = null,
    string? AccountNumber = null,
    string? IfscCode = null,
    string? UpiId = null,
    string? UpiName = null,
    bool ElectronicAcceptance = false,
    string? PanNumber = null,
    string? PanFullName = null,
    string? AddressLine = null,
    string? Area = null,
    string? District = null,
    string? City = null,
    string? State = null,
    string? Country = null,
    string? Pincode = null,
    string? AgreementTitle = null,
    string? AgreementContentType = null,
    string? AgreementVersion = null,
    string? AgreementEffectiveDate = null,
    string? AcceptedAtDisplay = null,
    IReadOnlyList<VerificationHistoryItemDto>? History = null);

public record VerificationHistoryItemDto(
    string Kind,
    string Label,
    string? Comment,
    string? Actor,
    string AtDisplay,
    bool FromAdmin,
    string? AttachmentUrl = null,
    string? AttachmentName = null);

public record SubmitVerificationRequest(
    string Email,
    string? PanCardBase64 = null,
    string? AadhaarFrontBase64 = null,
    string? AadhaarBackBase64 = null,
    string? GstCertificateBase64 = null,
    string? AgreementBase64 = null,
    string? GstNumber = null,
    string? BankName = null,
    string? AccountHolder = null,
    string? AccountNumber = null,
    string? IfscCode = null,
    string? UpiId = null,
    string? UpiName = null,
    bool ElectronicAcceptance = false,
    bool HasGst = false,
    string? PanNumber = null,
    string? PanFullName = null,
    string? AddressLine = null,
    string? Area = null,
    string? District = null,
    string? City = null,
    string? State = null,
    string? Country = null,
    string? Pincode = null,
    string? ConfirmAccountNumber = null);

public record IdCardProfileDto(
    string Name,
    string Email,
    string? Phone,
    string? Department,
    string? ProfileImageUrl,
    string Role,
    /// <summary>Padded ID shown on the card (3 digits franchisee / 6 digits team).</summary>
    string EmployeeId,
    /// <summary>e.g. "FR ID: " or "ID: ".</summary>
    string IdPrefix,
    /// <summary>e.g. "Franchise Partner" or "Sales Executive".</summary>
    string Designation,
    string Website = "www.sharebizz.com",
    string? RolePrefix = null,
    string? RoleName = null,
    /// <summary>Public card code, e.g. SB-000032.</summary>
    string? CardCode = null,
    bool IdentityVerified = false,
    string? OnboardingStage = null,
    string? AccountStatus = null,
    string? RoleTitle = null,
    string? RoleType = null,
    /// <summary>Opaque token for the public verify URL. The printed serial is not used in that link.</summary>
    string? VerifyToken = null);

public record PublicIdCardDto(
    string CardCode,
    string Name,
    string RoleTitle,
    string RoleType,
    string AccountStatus,
    bool IdentityVerified,
    string? ProfileImageUrl,
    string? Phone = null,
    string? Email = null);

public record CustomerManagerRowDto(
    int Id,
    string CustomerName,
    string PhoneNumber,
    string? EmailId,
    string? CompanyName,
    string? Website,
    string? AddressLine1,
    string? AreaCity,
    string? AddressDisplay,
    string? Comments,
    string LabelTag,
    string Source,
    string Status,
    string? BusinessType,
    string? ApproachedFor,
    string? FollowupMethod,
    string? CreatedDisplay,
    string? LastSharedDisplay,
    string? LastUpdatedDisplay);

public record CustomerFollowupRowDto(
    int Id,
    string? FollowupDatetimeDisplay,
    string FollowupMethod,
    string FollowupStatus,
    string? Comments);

public record CustomerTrackerPageDto(
    string Variant,
    bool ShowApproachedFor,
    string Role,
    int OwnerUserId,
    IReadOnlyList<string> BusinessTypeOptions,
    IReadOnlyList<CustomerManagerRowDto> Customers);

public record SaveCustomerRequest(
    string OwnerEmail,
    int? Id,
    string CustomerName,
    string PhoneNumber,
    string? LabelTag = null,
    string? EmailId = null,
    string? CompanyName = null,
    string? Website = null,
    string? AddressLine1 = null,
    string? AreaCity = null,
    string? Comments = null,
    string? Source = null,
    string? Status = null,
    string? BusinessType = null,
    string? ApproachedFor = null,
    string? FollowupMethod = null);

public record AddFollowupRequest(
    string OwnerEmail,
    int CustomerId,
    string FollowupDatetime,
    string FollowupMethod,
    string FollowupStatus,
    string? FollowupComments = null);
