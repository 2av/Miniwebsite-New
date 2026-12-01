using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using MiniWebsite.Application.Admin.ManageReferrals;
using MiniWebsite.Application.Admin.ManageReferrals.Dtos;
using MiniWebsite.Application.Common.Models;
using MiniWebsite.Application.Portal;
using MiniWebsite.Shared.Constants;

namespace MiniWebsite.Api.Controllers.V1;

[ApiController]
[Route(ApiConstants.ApiRoutePrefix + "/admin/manage-referrals")]
[Authorize(Roles = ApiConstants.AdminRole)]
public class AdminManageReferralsController : ControllerBase
{
    private readonly IAdminManageReferralsService _service;
    private readonly IPayoutAcceptanceService _payouts;

    public AdminManageReferralsController(IAdminManageReferralsService service, IPayoutAcceptanceService payouts)
    {
        _service = service;
        _payouts = payouts;
    }

    [HttpGet]
    public async Task<ActionResult<ApiResult<ManageReferralsPageDto>>> List(
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 10,
        [FromQuery] string? search = null,
        CancellationToken ct = default)
    {
        var result = await _service.ListAsync(new ManageReferralsQuery
        {
            Page = page,
            PageSize = pageSize,
            Search = search
        }, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpPatch("{referralId:int}/comment")]
    public async Task<ActionResult<ApiResult>> UpdateComment(
        int referralId,
        [FromBody] UpdateReferralCommentRequest request,
        CancellationToken ct = default)
    {
        var result = await _service.UpdateCommentAsync(referralId, request.Comment, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpGet("referrer-details")]
    public async Task<ActionResult<ApiResult<ReferrerPaymentDetailsDto>>> ReferrerDetails(
        [FromQuery] string referrerEmail,
        CancellationToken ct = default)
    {
        var result = await _service.GetReferrerDetailsAsync(referrerEmail, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpGet("{referralId:int}/payment-history")]
    public async Task<ActionResult<ApiResult<ReferralPaymentHistoryDto>>> PaymentHistory(
        int referralId,
        CancellationToken ct = default)
    {
        var result = await _service.GetPaymentHistoryAsync(referralId, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpPost("payments")]
    public async Task<ActionResult<ApiResult>> ProcessPayment(
        [FromBody] ProcessReferralPaymentRequest request,
        CancellationToken ct = default)
    {
        var result = await _service.ProcessPaymentAsync(request, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpGet("bank-details")]
    public async Task<ActionResult<ApiResult<ManageReferralBankDetailsDto>>> BankDetails(
        [FromQuery] string userEmail,
        CancellationToken ct = default)
    {
        var result = await _service.GetBankDetailsAsync(userEmail, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    public record PayoutStepRequest(string? ActorName, string? Reason);

    [HttpGet("generate-invoices/preview")]
    public async Task<ActionResult<ApiResult<GenerateInvoicePreviewDto>>> PreviewInvoices(CancellationToken ct)
    {
        var result = await _payouts.PreviewInvoicesAsync(ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    public record GenerateInvoicesRequest(IReadOnlyList<int>? ReferralIds);

    [HttpPost("generate-invoices")]
    public Task<ActionResult<ApiResult>> GenerateInvoices([FromBody] GenerateInvoicesRequest? request, CancellationToken ct) =>
        Step(_payouts.GenerateInvoicesAsync(User.Identity?.Name, request?.ReferralIds, ct));

    [HttpPost("{referralId:int}/approve-invoice")]
    public Task<ActionResult<ApiResult>> ApproveInvoice(int referralId, CancellationToken ct) =>
        Step(_payouts.ApproveReferralPeriodAsync(referralId, User.Identity?.Name, ct));

    [HttpPost("payouts/{invoiceId:int}/internal-approval")]
    public Task<ActionResult<ApiResult>> InternalApproval(int invoiceId, [FromBody] PayoutStepRequest? request, CancellationToken ct) =>
        Step(_payouts.ApproveInternallyAsync(invoiceId, request?.ActorName, ct));

    [HttpPost("payouts/{invoiceId:int}/final-approval")]
    public Task<ActionResult<ApiResult>> FinalApproval(int invoiceId, [FromBody] PayoutStepRequest? request, CancellationToken ct) =>
        Step(_payouts.ApproveFinallyAsync(invoiceId, request?.ActorName, ct));

    [HttpPost("payouts/{invoiceId:int}/correction-ready")]
    public Task<ActionResult<ApiResult>> CorrectionReady(int invoiceId, [FromBody] PayoutStepRequest? request, CancellationToken ct) =>
        Step(_payouts.MarkCorrectionReadyAsync(invoiceId, request?.ActorName, ct));

    [HttpPost("payouts/{invoiceId:int}/payment-failed")]
    public Task<ActionResult<ApiResult>> PaymentFailed(int invoiceId, [FromBody] PayoutStepRequest? request, CancellationToken ct) =>
        Step(_payouts.MarkPaymentFailedAsync(invoiceId, request?.ActorName, request?.Reason, ct));

    [HttpPost("payouts/{invoiceId:int}/retry")]
    public Task<ActionResult<ApiResult>> RetryPayment(int invoiceId, [FromBody] PayoutStepRequest? request, CancellationToken ct) =>
        Step(_payouts.RetryPaymentAsync(invoiceId, request?.ActorName, ct));

    private async Task<ActionResult<ApiResult>> Step(Task<ApiResult> call)
    {
        var result = await call;
        return result.Success ? Ok(result) : BadRequest(result);
    }
}
