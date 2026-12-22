using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using MiniWebsite.Application.Admin.Invoices;
using MiniWebsite.Application.Admin.KitManagement.Dtos;
using MiniWebsite.Application.Common.Models;
using MiniWebsite.Application.Admin.Onboarding;
using MiniWebsite.Application.Appointments;
using MiniWebsite.Application.Portal;
using MiniWebsite.Application.Portal.Dtos;
using MiniWebsite.Application.Registration;
using MiniWebsite.Shared.Constants;

namespace MiniWebsite.Api.Controllers.V1;

/// <summary>Logged-in user portal APIs (email-scoped for now; JWT hardening later).</summary>
[ApiController]
[Route(ApiConstants.ApiRoutePrefix + "/portal")]
[AllowAnonymous]
public class PortalController : ControllerBase
{
    private readonly IPortalService _portal;
    private readonly IPayoutAcceptanceService _payouts;
    private readonly IAccountInviteService _invites;
    private readonly IFieldSalesAdminService _fieldSales;
    private readonly IReferralOfferService _offers;
    private readonly IAppointmentService _appointments;

    public PortalController(
        IPortalService portal,
        IPayoutAcceptanceService payouts,
        IAccountInviteService invites,
        IFieldSalesAdminService fieldSales,
        IReferralOfferService offers,
        IAppointmentService appointments)
    {
        _portal = portal;
        _payouts = payouts;
        _invites = invites;
        _fieldSales = fieldSales;
        _offers = offers;
        _appointments = appointments;
    }

    [HttpGet("referral-discount")]
    public async Task<ActionResult<ApiResult<ReferralDiscountTermsDto>>> ReferralDiscount(
        [FromQuery] string email, [FromQuery] string? registrationType, CancellationToken ct)
    {
        var result = await _offers.TermsAsync(email, registrationType, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpPost("referral-discount")]
    public async Task<ActionResult<ApiResult<ReferralDiscountLinkDto>>> CreateReferralDiscount(
        [FromBody] CreateReferralDiscountRequest request, CancellationToken ct)
    {
        var result = await _offers.CreateAsync(
            request.Email, request.DiscountAmount, request.RecipientEmail, ct, request.RegistrationType, request.NotifyRecipient,
            request.DiscountYear1, request.DiscountYear2, request.DiscountYear3);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpGet("appointments")]
    public async Task<ActionResult<ApiResult<IReadOnlyList<AppointmentDto>>>> Appointments(
        [FromQuery] string email, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(email))
            return BadRequest(ApiResult<IReadOnlyList<AppointmentDto>>.Fail("email is required."));
        var result = await _appointments.ListForOwnerAsync(email, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpGet("me")]
    public async Task<ActionResult<ApiResult<PortalMeDto>>> Me([FromQuery] string email, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(email)) return BadRequest(ApiResult<PortalMeDto>.Fail("email is required."));
        var result = await _portal.GetMeAsync(email, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    public record SendReferralInviteRequest(
        string Email,
        string ProspectEmail,
        string? RegistrationType = null,
        decimal DiscountAmount = 0,
        decimal DiscountYear1 = 0,
        decimal DiscountYear2 = 0,
        decimal DiscountYear3 = 0);

    [HttpPost("referral-invite")]
    public async Task<ActionResult<ApiResult>> ReferralInvite(
        [FromBody] SendReferralInviteRequest request, CancellationToken ct)
    {
        var result = await _invites.SendCustomerReferralInviteAsync(
            request.Email, request.ProspectEmail, request.RegistrationType, ct, request.DiscountAmount,
            request.DiscountYear1, request.DiscountYear2, request.DiscountYear3);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpGet("referral")]
    public async Task<ActionResult<ApiResult<ReferralPageDto>>> Referral([FromQuery] string email, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(email)) return BadRequest(ApiResult<ReferralPageDto>.Fail("email is required."));
        var result = await _portal.GetReferralAsync(email, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpPost("bank-details")]
    public async Task<ActionResult<ApiResult>> SaveBank([FromBody] SaveBankDetailsRequest request, CancellationToken ct)
    {
        var result = await _portal.SaveBankDetailsAsync(request, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpGet("invoices")]
    public async Task<ActionResult<ApiResult<IReadOnlyList<InvoiceListItemDto>>>> Invoices(
        [FromQuery] string email, [FromQuery] int cardId, CancellationToken ct)
    {
        var result = await _portal.ListInvoicesForCardAsync(email, cardId, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpGet("billing-invoices")]
    public async Task<ActionResult<ApiResult<BillingInvoicesDto>>> BillingInvoices(
        [FromQuery] string email, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(email))
            return BadRequest(ApiResult<BillingInvoicesDto>.Fail("email is required."));
        var result = await _portal.GetBillingInvoicesAsync(email, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpGet("invoices/{id:int}")]
    public async Task<ActionResult<ApiResult<InvoiceDetailDto>>> Invoice(
        int id, [FromQuery] string email, CancellationToken ct)
    {
        var result = await _portal.GetInvoiceAsync(email, id, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpGet("invoices/{id:int}/html")]
    public async Task<ActionResult> InvoiceHtml(int id, [FromQuery] string email, [FromQuery] bool download, CancellationToken ct)
    {
        var result = await _portal.GetInvoiceHtmlAsync(email, id, ct);
        if (!result.Success || result.Data == null) return BadRequest(result);
        SetInvoiceDisposition(result.Data.FileName, download);
        return Content(result.Data.Html, "text/html; charset=utf-8");
    }

    [HttpGet("franchise-invoice/html")]
    public async Task<ActionResult> FranchiseInvoiceHtml([FromQuery] string email, [FromQuery] bool download, CancellationToken ct)
    {
        var result = await _portal.GetFranchiseInvoiceHtmlAsync(email, ct);
        if (!result.Success || result.Data == null) return BadRequest(result);
        SetInvoiceDisposition(result.Data.FileName, download);
        return Content(result.Data.Html, "text/html; charset=utf-8");
    }

    private void SetInvoiceDisposition(string fileName, bool download)
    {
        var safe = string.IsNullOrWhiteSpace(fileName) ? "invoice.html" : fileName.Replace("\"", "");
        Response.Headers.ContentDisposition = $"{(download ? "attachment" : "inline")}; filename=\"{safe}\"";
    }

    [HttpGet("kit")]
    public async Task<ActionResult<ApiResult<KitExplorerDto>>> Kit(
        [FromQuery] string email,
        [FromQuery] string category = "marketing",
        [FromQuery] int folderId = 0,
        CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(email))
            return BadRequest(ApiResult<KitExplorerDto>.Fail("email is required."));
        var result = await _portal.GetKitExplorerAsync(email, category, folderId, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpGet("verification")]
    public async Task<ActionResult<ApiResult<VerificationStatusDto>>> Verification(
        [FromQuery] string email, CancellationToken ct)
    {
        var result = await _portal.GetVerificationAsync(email, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpPost("verification-document")]
    [RequestSizeLimit(3_000_000)]
    [RequestFormLimits(MultipartBodyLengthLimit = 3_000_000)]
    public async Task<ActionResult<ApiResult<VerificationStatusDto>>> UploadVerificationDocument(
        [FromForm] string email,
        [FromForm] string kind,
        IFormFile? file,
        CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(email))
            return BadRequest(ApiResult<VerificationStatusDto>.Fail("email is required."));
        if (file == null || file.Length <= 0)
            return BadRequest(ApiResult<VerificationStatusDto>.Fail("No document selected."));
        await using var stream = file.OpenReadStream();
        var result = await _portal.UploadVerificationDocumentAsync(
            email, kind, stream, file.FileName, file.ContentType, file.Length, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpDelete("verification-document")]
    public async Task<ActionResult<ApiResult<VerificationStatusDto>>> DeleteVerificationDocument(
        [FromQuery] string email,
        [FromQuery] string kind,
        CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(email))
            return BadRequest(ApiResult<VerificationStatusDto>.Fail("email is required."));
        var result = await _portal.DeleteVerificationDocumentAsync(email, kind, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpPost("verification-comment")]
    [RequestSizeLimit(3_000_000)]
    [RequestFormLimits(MultipartBodyLengthLimit = 3_000_000)]
    public async Task<ActionResult<ApiResult<VerificationStatusDto>>> SendVerificationComment(
        [FromForm] string email,
        [FromForm] string? comment,
        IFormFile? file,
        CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(email))
            return BadRequest(ApiResult<VerificationStatusDto>.Fail("email is required."));
        await using var stream = file?.OpenReadStream();
        var result = await _portal.SendVerificationCommentAsync(
            email,
            comment,
            stream,
            file?.FileName,
            file?.ContentType,
            file?.Length ?? 0,
            ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpPost("verification")]
    [RequestSizeLimit(20_000_000)]
    public async Task<ActionResult<ApiResult<VerificationStatusDto>>> SubmitVerification(
        [FromBody] SubmitVerificationRequest request, CancellationToken ct)
    {
        var result = await _portal.SubmitVerificationAsync(request, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpGet("id-card")]
    public async Task<ActionResult<ApiResult<IdCardProfileDto>>> IdCard(
        [FromQuery] string email, CancellationToken ct)
    {
        var result = await _portal.GetIdCardAsync(email, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    /// <summary>Profile photo bytes for the ID card. Served here so the canvas can draw a same-origin image.</summary>
    [HttpGet("profile-image/file")]
    public async Task<IActionResult> ProfileImageFile([FromQuery] string email, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(email)) return BadRequest();
        var file = await _portal.OpenProfileImageAsync(email, ct);
        if (file == null) return NotFound();
        Response.Headers.CacheControl = "private, no-cache";
        return File(file.Content, file.ContentType);
    }

    /// <summary>Upload portal avatar — same folder as PHP <c>common/upload_profile.php</c>.</summary>
    [HttpPost("profile-image")]
    [RequestSizeLimit(2_500_000)]
    [RequestFormLimits(MultipartBodyLengthLimit = 2_500_000)]
    public async Task<ActionResult<ApiResult<ProfileImageUploadDto>>> UploadProfileImage(
        [FromForm] string email,
        IFormFile? profile_image,
        CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(email))
            return BadRequest(ApiResult<ProfileImageUploadDto>.Fail("email is required."));
        if (profile_image == null || profile_image.Length <= 0)
            return BadRequest(ApiResult<ProfileImageUploadDto>.Fail("No image file selected. Please choose an image to upload."));

        await using var stream = profile_image.OpenReadStream();
        var result = await _portal.UploadProfileImageAsync(
            email,
            stream,
            profile_image.FileName,
            profile_image.ContentType ?? "",
            profile_image.Length,
            ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpGet("customers")]
    public async Task<ActionResult<ApiResult<CustomerTrackerPageDto>>> Customers(
        [FromQuery] string email, [FromQuery] string? search, [FromQuery] string? list, CancellationToken ct)
    {
        var result = await _portal.ListCustomersAsync(email, search, list, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpPost("customers")]
    public async Task<ActionResult<ApiResult<CustomerManagerRowDto>>> SaveCustomer(
        [FromBody] SaveCustomerRequest request, CancellationToken ct)
    {
        var result = await _portal.SaveCustomerAsync(request, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpDelete("customers/{id:int}")]
    public async Task<ActionResult<ApiResult>> DeleteCustomer(
        int id, [FromQuery] string email, CancellationToken ct)
    {
        var result = await _portal.DeleteCustomerAsync(email, id, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpGet("customers/{id:int}/followups")]
    public async Task<ActionResult<ApiResult<IReadOnlyList<CustomerFollowupRowDto>>>> Followups(
        int id, [FromQuery] string email, CancellationToken ct)
    {
        var result = await _portal.ListFollowupsAsync(email, id, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpPost("customers/followups")]
    public async Task<ActionResult<ApiResult>> AddFollowup(
        [FromBody] AddFollowupRequest request, CancellationToken ct)
    {
        var result = await _portal.AddFollowupAsync(request, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpPost("customers/{id:int}/last-shared")]
    public async Task<ActionResult<ApiResult>> RecordLastShared(
        int id, [FromQuery] string email, CancellationToken ct)
    {
        var result = await _portal.RecordLastSharedAsync(email, id, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpGet("notifications")]
    public async Task<ActionResult<ApiResult<IReadOnlyList<NotificationDto>>>> Notifications(
        [FromQuery] string email, CancellationToken ct)
    {
        var result = await _payouts.NotificationsAsync(email, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpGet("tax-invoices")]
    public async Task<ActionResult<ApiResult<IReadOnlyList<CommissionInvoiceRowDto>>>> TaxInvoices(
        [FromQuery] string email, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(email))
            return BadRequest(ApiResult<IReadOnlyList<CommissionInvoiceRowDto>>.Fail("email is required."));
        var result = await _payouts.ListCommissionInvoicesAsync(email, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpGet("payouts")]
    public async Task<ActionResult<ApiResult<IReadOnlyList<PayoutInvoiceDto>>>> Payouts(
        [FromQuery] string email, CancellationToken ct)
    {
        var result = await _payouts.ListAsync(email, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpPost("payouts/{earningId:int}/accept")]
    public async Task<ActionResult<ApiResult>> AcceptPayout(
        int earningId, [FromQuery] string email, CancellationToken ct)
    {
        var result = await _payouts.AcceptAsync(email, earningId, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    public record RejectPayoutRequest(string? Reason);

    [HttpPost("payouts/{earningId:int}/reject")]
    public async Task<ActionResult<ApiResult>> RejectPayout(
        int earningId, [FromQuery] string email, [FromBody] RejectPayoutRequest? request, CancellationToken ct)
    {
        var result = await _payouts.RejectAsync(email, earningId, request?.Reason, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpPost("print-shop-partners")]
    public async Task<ActionResult<ApiResult>> RegisterPrintShop(
        [FromBody] RegisterPrintShopRequest request, CancellationToken ct)
    {
        var result = await _invites.RegisterPrintShopAsync(request, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpGet("field-sales/summary")]
    public async Task<ActionResult<ApiResult<FieldSalesSummaryDto>>> FieldSalesSummary(
        [FromQuery] string email, CancellationToken ct)
    {
        var result = await _fieldSales.SummaryForEmailAsync(email, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }
}
