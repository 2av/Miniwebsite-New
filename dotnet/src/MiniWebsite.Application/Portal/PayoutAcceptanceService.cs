using System.Globalization;
using Microsoft.Extensions.Options;
using MiniWebsite.Application.Admin.EmailTemplates;
using MiniWebsite.Application.Common.Interfaces;
using MiniWebsite.Application.Common.Models;
using MiniWebsite.Application.Common.Options;
using MiniWebsite.Domain.Common;
using MiniWebsite.Domain.Entities;

namespace MiniWebsite.Application.Portal;

public record PayoutInvoiceDto(
    int EarningId,
    int InvoiceId,
    string InvoiceNumber,
    decimal Amount,
    string Acceptance,
    string? ReferredEmail);

public record GenerateInvoicePreviewLineDto(
    int ReferralId,
    string PartnerEmail,
    string Period,
    int UserCount,
    decimal Commission,
    decimal Gst,
    decimal Tds,
    decimal Payable);

public record GenerateInvoicePreviewDto(
    int InvoiceCount,
    int PartnerCount,
    int UserCount,
    decimal TotalCommission,
    decimal TotalPayable,
    IReadOnlyList<string> DateRanges,
    IReadOnlyList<GenerateInvoicePreviewLineDto> Lines,
    string? EmptyReason);

public record CommissionInvoiceRowDto(
    int InvoiceId,
    int EarningId,
    string InvoiceNumber,
    string InvoiceDate,
    string EarningsPeriod,
    string PayoutCycle,
    string FinancialYear,
    decimal NetPayable,
    string Status);

public interface IPayoutAcceptanceService
{
    Task EnsureDueAsync(int referrerUserId, CancellationToken ct = default);
    Task<ApiResult<IReadOnlyList<PayoutInvoiceDto>>> ListAsync(string email, CancellationToken ct = default);
    Task<ApiResult<IReadOnlyList<CommissionInvoiceRowDto>>> ListCommissionInvoicesAsync(string email, CancellationToken ct = default);
    Task<ApiResult> AcceptAsync(string email, int earningId, CancellationToken ct = default);
    Task<ApiResult> RejectAsync(string email, int earningId, string? reason, CancellationToken ct = default);
    Task<ApiResult> ApproveInternallyAsync(int invoiceId, string? actorName, CancellationToken ct = default);
    Task<ApiResult> ApproveReferralPeriodAsync(int referralId, string? actorName, CancellationToken ct = default);
    Task<ApiResult> GenerateInvoicesAsync(string? actorName, IReadOnlyCollection<int>? referralIds, CancellationToken ct = default);
    Task<ApiResult<GenerateInvoicePreviewDto>> PreviewInvoicesAsync(CancellationToken ct = default);
    Task<ApiResult> ApproveFinallyAsync(int invoiceId, string? actorName, CancellationToken ct = default);
    Task<ApiResult> ApprovePostponedCycleAsync(int invoiceId, string? actorName, CancellationToken ct = default);
    Task<ApiResult> MarkCorrectionReadyAsync(int invoiceId, string? actorName, CancellationToken ct = default);
    Task<ApiResult> MarkPaymentFailedAsync(int invoiceId, string? actorName, string? reason, CancellationToken ct = default);
    Task<ApiResult> RetryPaymentAsync(int invoiceId, string? actorName, CancellationToken ct = default);
    Task<ApiResult<IReadOnlyList<NotificationDto>>> NotificationsAsync(string email, CancellationToken ct = default);
}

public record NotificationDto(int Id, string Title, string Message, bool IsRead, string CreatedAt);

public partial class PayoutAcceptanceService : IPayoutAcceptanceService
{
    private readonly IApplicationDbContext _db;
    private readonly IReferralEarningLookup _earnings;
    private readonly ILibraryEmailSender _mail;
    private readonly AppOptions _app;

    public PayoutAcceptanceService(
        IApplicationDbContext db, IReferralEarningLookup earnings, ILibraryEmailSender mail, IOptions<AppOptions> app)
    {
        _db = db;
        _earnings = earnings;
        _mail = mail;
        _app = app.Value;
    }
}
