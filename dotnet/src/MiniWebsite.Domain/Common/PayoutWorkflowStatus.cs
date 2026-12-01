namespace MiniWebsite.Domain.Common;

/// <summary>
/// Status of one partner payout for one payout cycle. Stored on the payout invoice.
/// The main sequence is forward only. Exception statuses are separate.
/// </summary>
public static class PayoutWorkflowStatus
{
    public const string CommissionCalculated = "Commission Calculated";
    public const string EligibilityVerified = "Eligibility Verified";
    public const string DocumentPreviewGenerated = "Document Preview Generated";
    public const string PendingInternalApproval = "Pending Internal Approval";
    public const string InternalApproved = "Internal Approved";
    public const string AwaitingPartnerApproval = "Awaiting Partner Approval";
    public const string PartnerApproved = "Partner Approved";
    public const string DocumentIssued = "Document Issued";
    public const string PendingFinalAdminApproval = "Pending Final Admin Approval";
    public const string FinalApproved = "Final Approved";
    public const string PayoutScheduled = "Payout Scheduled";
    public const string PaymentProcessing = "Payment Processing";
    public const string PaidSuccessfully = "Paid Successfully";

    public const string OnHold = "On Hold";
    public const string Rejected = "Rejected";
    public const string CorrectionRequired = "Correction Required";
    public const string AwaitingPartnerResubmission = "Awaiting Partner Resubmission";
    public const string PostponedToNextCycle = "Postponed to Next Cycle";
    public const string PaymentFailed = "Payment Failed";
    public const string Cancelled = "Cancelled / Voided";

    public static readonly string[] Main =
    [
        CommissionCalculated,
        EligibilityVerified,
        DocumentPreviewGenerated,
        PendingInternalApproval,
        InternalApproved,
        AwaitingPartnerApproval,
        PartnerApproved,
        DocumentIssued,
        PendingFinalAdminApproval,
        FinalApproved,
        PayoutScheduled,
        PaymentProcessing,
        PaidSuccessfully,
    ];

    public static readonly string[] Exceptions =
    [
        OnHold,
        Rejected,
        CorrectionRequired,
        AwaitingPartnerResubmission,
        PostponedToNextCycle,
        PaymentFailed,
        Cancelled,
    ];

    public static bool PartnerCanDecide(string? status) =>
        status is AwaitingPartnerApproval or AwaitingPartnerResubmission;

    /// <summary>Drafts still inside finance are not shown on the partner Tax Invoice page.</summary>
    public static bool ShownToPartner(string? status) =>
        status is AwaitingPartnerApproval
            or AwaitingPartnerResubmission
            or CorrectionRequired
            or PartnerApproved
            or DocumentIssued
            or PendingFinalAdminApproval
            or FinalApproved
            or PayoutScheduled
            or PaymentProcessing
            or PaidSuccessfully
            or OnHold
            or PaymentFailed
            or PostponedToNextCycle
            or Rejected
            or Cancelled;

    public static bool IsOpenDraft(string? status) =>
        string.IsNullOrWhiteSpace(status)
        || status is CommissionCalculated
            or EligibilityVerified
            or DocumentPreviewGenerated
            or PendingInternalApproval;
}
