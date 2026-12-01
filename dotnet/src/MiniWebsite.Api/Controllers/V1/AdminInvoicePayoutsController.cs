using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using MiniWebsite.Application.Admin.InvoicePayouts;
using MiniWebsite.Application.Admin.InvoicePayouts.Dtos;
using MiniWebsite.Application.Common.Models;
using MiniWebsite.Application.Portal;
using MiniWebsite.Shared.Constants;

namespace MiniWebsite.Api.Controllers.V1;

[ApiController]
[Route(ApiConstants.ApiRoutePrefix + "/admin/invoice-payouts")]
[Authorize(Roles = ApiConstants.AdminRole)]
public class AdminInvoicePayoutsController : ControllerBase
{
    private readonly IAdminInvoicePayoutsService _service;
    private readonly IPayoutAcceptanceService _payouts;

    public AdminInvoicePayoutsController(IAdminInvoicePayoutsService service, IPayoutAcceptanceService payouts)
    {
        _service = service;
        _payouts = payouts;
    }

    [HttpGet]
    public async Task<ActionResult<ApiResult<InvoicePayoutPageDto>>> List(
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 10,
        CancellationToken ct = default)
    {
        var result = await _service.ListAsync(page, pageSize, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpPost("{invoiceId:int}/resend")]
    public async Task<ActionResult<ApiResult>> Resend(int invoiceId, CancellationToken ct)
    {
        var result = await _payouts.MarkCorrectionReadyAsync(invoiceId, User.Identity?.Name, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpPost("{invoiceId:int}/approve-cycle")]
    public async Task<ActionResult<ApiResult>> ApproveCycle(int invoiceId, CancellationToken ct)
    {
        var result = await _payouts.ApprovePostponedCycleAsync(invoiceId, User.Identity?.Name, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpPost("{invoiceId:int}/schedule")]
    public async Task<ActionResult<ApiResult>> Schedule(int invoiceId, CancellationToken ct)
    {
        var result = await _payouts.ApproveFinallyAsync(invoiceId, User.Identity?.Name, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpPost("{invoiceId:int}/payment")]
    public async Task<ActionResult<ApiResult>> RecordPayment(
        int invoiceId,
        [FromBody] RecordInvoicePayoutRequest request,
        CancellationToken ct)
    {
        var result = await _service.RecordPaymentAsync(invoiceId, request, User.Identity?.Name, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }
}
