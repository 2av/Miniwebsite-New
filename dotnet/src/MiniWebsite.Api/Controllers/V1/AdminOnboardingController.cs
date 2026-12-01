using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using MiniWebsite.Application.Admin.Onboarding;
using MiniWebsite.Application.Common.Models;
using MiniWebsite.Shared.Constants;

namespace MiniWebsite.Api.Controllers.V1;

[ApiController]
[Route(ApiConstants.ApiRoutePrefix + "/admin/onboarding")]
[Authorize(Roles = ApiConstants.AdminRole)]
public class AdminOnboardingController : ControllerBase
{
    private readonly IDocumentReviewService _review;
    private readonly IFieldSalesAdminService _fieldSales;

    public AdminOnboardingController(IDocumentReviewService review, IFieldSalesAdminService fieldSales)
    {
        _review = review;
        _fieldSales = fieldSales;
    }

    [HttpGet("documents")]
    public async Task<ActionResult<ApiResult<DocumentReviewPageDto>>> Documents(
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 10,
        [FromQuery] string? search = null,
        [FromQuery] string? status = null,
        [FromQuery] string? type = null,
        CancellationToken ct = default)
    {
        var result = await _review.ListAsync(new DocumentReviewQuery
        {
            Page = page,
            PageSize = pageSize,
            Search = search,
            Status = string.IsNullOrWhiteSpace(status) ? "not-approved" : status,
            Type = type,
        }, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpGet("{userId:int}/verification")]
    public async Task<ActionResult<ApiResult<VerificationReviewDetailsDto>>> Verification(int userId, CancellationToken ct)
    {
        var result = await _review.GetAsync(userId, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpPost("{userId:int}/review")]
    public async Task<ActionResult<ApiResult>> Review(
        int userId, [FromBody] ReviewDocumentsRequest request, CancellationToken ct)
    {
        var reviewer = User.FindFirstValue(ClaimTypes.Email) ?? User.Identity?.Name ?? "";
        var result = await _review.ReviewAsync(userId, reviewer, request, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpGet("field-sales/{userId:int}")]
    public async Task<ActionResult<ApiResult<FieldSalesSummaryDto>>> FieldSales(int userId, CancellationToken ct)
    {
        var result = await _fieldSales.SummaryAsync(userId, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpPost("field-sales/{userId:int}/deals")]
    public async Task<ActionResult<ApiResult>> AddDeal(
        int userId, [FromBody] AddFieldSalesDealRequest request, CancellationToken ct)
    {
        var result = await _fieldSales.AddDealAsync(userId, request, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpPost("field-sales/{userId:int}/documents")]
    public async Task<ActionResult<ApiResult>> Documents(
        int userId, [FromBody] FieldSalesDocumentsRequest request, CancellationToken ct)
    {
        var result = await _fieldSales.SaveDocumentsAsync(userId, request, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }
}
