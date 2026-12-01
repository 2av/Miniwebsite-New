namespace MiniWebsite.Application.Admin.InvoicePayouts.Dtos;

public record InvoicePayoutPageDto(
    IReadOnlyList<InvoicePayoutRowDto> Items,
    int TotalCount,
    int Page,
    int PageSize);

public record InvoicePayoutRowDto(
    int InvoiceId,
    string InvoiceNumber,
    string BillCycleDate,
    string UserId,
    string UserEmail,
    decimal TotalOrderAmount,
    decimal NetPayable,
    decimal Gst,
    decimal Tds,
    string Status,
    bool CanResend,
    bool CanSchedule,
    bool CanRecordPayment,
    bool CanApprovePostponed,
    IReadOnlyList<InvoicePayoutHistoryDto> History,
    InvoicePayoutPaymentDto Payment);

public record InvoicePayoutHistoryDto(
    string Status,
    string ActorName,
    string? Reason,
    string CreatedAt);

public record InvoicePayoutPaymentDto(
    string? AccountHolderName,
    string? AccountNumber,
    string? IfscCode,
    string? BankName,
    string? UpiId,
    string? UpiName,
    string PayoutStatus,
    string? PayoutDetails,
    string? Comment);

public record RecordInvoicePayoutRequest(
    string TransactionNumber,
    string PaymentMethod,
    string? Comment);
