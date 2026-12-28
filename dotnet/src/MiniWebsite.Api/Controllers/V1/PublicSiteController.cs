using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using MiniWebsite.Application.Common.Models;
using MiniWebsite.Application.Appointments;
using MiniWebsite.Application.Portal;
using MiniWebsite.Application.Portal.Dtos;
using MiniWebsite.Application.PublicSite;
using MiniWebsite.Application.PublicSite.Dtos;
using MiniWebsite.Shared.Constants;

namespace MiniWebsite.Api.Controllers.V1;

[ApiController]
[Route(ApiConstants.ApiRoutePrefix + "/public")]
[AllowAnonymous]
public class PublicSiteController : ControllerBase
{
    private readonly IPublicSiteService _public;
    private readonly IPublicCardService _cards;
    private readonly IAppointmentService _appointments;
    private readonly IPortalService _portal;

    public PublicSiteController(
        IPublicSiteService publicSite,
        IPublicCardService cards,
        IAppointmentService appointments,
        IPortalService portal)
    {
        _public = publicSite;
        _cards = cards;
        _appointments = appointments;
        _portal = portal;
    }

    /// <summary>Public digi-card viewer payload (n.php by slug or numeric id).</summary>
    [HttpGet("cards/{slug}")]
    public async Task<ActionResult<ApiResult<PublicCardViewerDto>>> Card(string slug, CancellationToken ct)
    {
        var result = await _cards.GetBySlugAsync(slug, ct);
        if (!result.Success) return BadRequest(result);
        var status = result.Data?.Status;
        if (status == "not_found") return NotFound(result);
        return Ok(result);
    }

    [HttpPost("cards/{slug}/appointments")]
    public async Task<ActionResult<ApiResult<AppointmentDto>>> CreateAppointment(
        string slug, [FromBody] CreateAppointmentRequest request, CancellationToken ct)
    {
        var result = await _appointments.CreatePublicAsync(slug, request, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    /// <summary>Live identity-card check used by the encrypted QR link on printed and downloaded cards.</summary>
    [HttpGet("id-cards/{token}")]
    public async Task<ActionResult<ApiResult<PublicIdCardDto>>> IdCard(string token, CancellationToken ct)
    {
        var result = await _portal.VerifyIdCardAsync(token, ct);
        return result.Success ? Ok(result) : NotFound(result);
    }

    [HttpGet("faqs")]
    public async Task<ActionResult<ApiResult<IReadOnlyList<PublicFaqItemDto>>>> Faqs(
        [FromQuery] string pageType, CancellationToken ct)
    {
        var result = await _public.GetFaqsAsync(pageType, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpGet("content/{contentType}")]
    public async Task<ActionResult<ApiResult<PublicContentDto>>> Content(
        string contentType, CancellationToken ct)
    {
        var result = await _public.GetContentAsync(contentType, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpGet("captcha")]
    public ActionResult<ApiResult<CaptchaChallengeDto>> Captcha()
    {
        return Ok(ApiResult<CaptchaChallengeDto>.Ok(_public.CreateCaptcha()));
    }

    [HttpPost("franchise-enquiry")]
    public async Task<ActionResult<ApiResult>> FranchiseEnquiry(
        [FromBody] FranchiseEnquiryRequest request, CancellationToken ct)
    {
        var result = await _public.SubmitFranchiseEnquiryAsync(request, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }
}
