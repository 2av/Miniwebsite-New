using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using MiniWebsite.Application.Admin.IdCards;
using MiniWebsite.Application.Common.Models;
using MiniWebsite.Shared.Constants;

namespace MiniWebsite.Api.Controllers.V1;

[ApiController]
[Route(ApiConstants.ApiRoutePrefix + "/admin/id-cards")]
[Authorize(Roles = ApiConstants.AdminRole)]
public class AdminIdCardsController : ControllerBase
{
    private readonly IAdminIdCardsService _service;

    public AdminIdCardsController(IAdminIdCardsService service)
    {
        _service = service;
    }

    [HttpGet]
    public async Task<ActionResult<ApiResult<AdminIdCardsPageDto>>> List(
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 10,
        [FromQuery] string? search = null,
        [FromQuery] string? status = null,
        [FromQuery] string? type = null,
        CancellationToken ct = default)
    {
        var result = await _service.ListAsync(new AdminIdCardsQuery
        {
            Page = page,
            PageSize = pageSize,
            Search = search,
            Status = status,
            Type = type,
        }, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpGet("{userId:int}")]
    public async Task<ActionResult<ApiResult<AdminIdCardDetailsDto>>> Get(int userId, CancellationToken ct)
    {
        var result = await _service.GetAsync(userId, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpPost("{userId:int}/action")]
    public async Task<ActionResult<ApiResult<AdminIdCardDetailsDto>>> Act(
        int userId,
        [FromBody] AdminIdCardActionRequest request,
        CancellationToken ct)
    {
        var result = await _service.ActAsync(userId, request.Action, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }
}
