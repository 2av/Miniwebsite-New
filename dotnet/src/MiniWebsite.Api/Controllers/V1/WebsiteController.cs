using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using MiniWebsite.Application.Common.Models;
using MiniWebsite.Application.Website;
using MiniWebsite.Application.Website.Dtos;
using MiniWebsite.Shared.Constants;

namespace MiniWebsite.Api.Controllers.V1;

/// <summary>APIs for <c>user/website/*</c> wizard pages.</summary>
[ApiController]
[Route(ApiConstants.ApiRoutePrefix + "/digi-cards")]
[AllowAnonymous]
public class WebsiteController : ControllerBase
{
    private readonly IWebsiteService _website;

    public WebsiteController(IWebsiteService website) => _website = website;

    // ---- business-name ----
    [HttpGet("check-name")]
    public async Task<ActionResult<ApiResult<CheckNameResponse>>> CheckName(
        [FromQuery] string compName,
        [FromQuery] int? excludeId,
        [FromQuery] string? ownerEmail,
        CancellationToken ct)
        => Ok(await _website.CheckNameAsync(compName, excludeId, ct, ownerEmail));

    [HttpPost]
    public async Task<ActionResult<ApiResult<BusinessNameDto>>> Create([FromBody] UpsertBusinessNameRequest request, CancellationToken ct)
    {
        var result = await _website.CreateBusinessNameAsync(request, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpGet("{cardId:int}/business-name")]
    public async Task<ActionResult<ApiResult<BusinessNameDto>>> GetBusinessName(int cardId, [FromQuery] string ownerEmail, CancellationToken ct)
    {
        var result = await _website.GetBusinessNameAsync(cardId, ownerEmail, ct);
        return result.Success ? Ok(result) : NotFound(result);
    }

    [HttpPut("{cardId:int}/business-name")]
    public async Task<ActionResult<ApiResult<BusinessNameDto>>> UpdateBusinessName(int cardId, [FromBody] UpsertBusinessNameRequest request, CancellationToken ct)
    {
        var result = await _website.UpdateBusinessNameAsync(cardId, request, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    // ---- theme ----
    [HttpGet("themes")]
    public async Task<ActionResult<ApiResult<IReadOnlyList<ThemeCatalogItemDto>>>> ListThemes(CancellationToken ct)
        => Ok(await _website.ListThemesAsync(ct));

    [HttpGet("{cardId:int}/theme")]
    public async Task<ActionResult<ApiResult<ThemeDto>>> GetTheme(int cardId, [FromQuery] string ownerEmail, CancellationToken ct)
        => Ok(await _website.GetThemeAsync(cardId, ownerEmail, ct));

    [HttpPut("{cardId:int}/theme")]
    public async Task<ActionResult<ApiResult<ThemeDto>>> PutTheme(int cardId, [FromQuery] string ownerEmail, [FromBody] UpdateThemeRequest request, CancellationToken ct)
    {
        var result = await _website.UpdateThemeAsync(cardId, ownerEmail, request, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpGet("{cardId:int}/design-layout")]
    public async Task<ActionResult<ApiResult<DesignLayoutDto>>> GetDesignLayout(int cardId, [FromQuery] string ownerEmail, CancellationToken ct)
        => Ok(await _website.GetDesignLayoutAsync(cardId, ownerEmail, ct));

    [HttpPut("{cardId:int}/design-layout")]
    public async Task<ActionResult<ApiResult<DesignLayoutDto>>> PutDesignLayout(int cardId, [FromQuery] string ownerEmail, [FromBody] UpdateDesignLayoutRequest request, CancellationToken ct)
    {
        var result = await _website.UpdateDesignLayoutAsync(cardId, ownerEmail, request, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    // ---- company-details ----
    [HttpGet("{cardId:int}/company-details")]
    public async Task<ActionResult<ApiResult<CompanyDetailsDto>>> GetCompany(int cardId, [FromQuery] string ownerEmail, CancellationToken ct)
        => Ok(await _website.GetCompanyDetailsAsync(cardId, ownerEmail, ct));

    [HttpPut("{cardId:int}/company-details")]
    public async Task<ActionResult<ApiResult<CompanyDetailsDto>>> PutCompany(int cardId, [FromQuery] string ownerEmail, [FromBody] UpdateCompanyDetailsRequest request, CancellationToken ct)
    {
        var result = await _website.UpdateCompanyDetailsAsync(cardId, ownerEmail, request, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpPut("{cardId:int}/appointment-booking")]
    public async Task<ActionResult<ApiResult<CompanyDetailsDto>>> PutAppointmentBooking(int cardId, [FromQuery] string ownerEmail, [FromBody] UpdateAppointmentBookingRequest request, CancellationToken ct)
    {
        var result = await _website.UpdateAppointmentBookingAsync(cardId, ownerEmail, request, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpPost("{cardId:int}/company-image")]
    [RequestSizeLimit(3_000_000)]
    [RequestFormLimits(MultipartBodyLengthLimit = 3_000_000)]
    public async Task<ActionResult<ApiResult<CompanyDetailsDto>>> UploadCompanyImage(
        int cardId,
        [FromForm] string ownerEmail,
        [FromForm] string kind,
        IFormFile? file,
        CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(ownerEmail))
            return BadRequest(ApiResult<CompanyDetailsDto>.Fail("ownerEmail is required."));
        if (file == null || file.Length <= 0)
            return BadRequest(ApiResult<CompanyDetailsDto>.Fail("No image selected."));
        await using var stream = file.OpenReadStream();
        var result = await _website.UploadCompanyImageAsync(
            cardId, ownerEmail, kind, stream, file.FileName, file.ContentType, file.Length, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpDelete("{cardId:int}/company-image")]
    public async Task<ActionResult<ApiResult<CompanyDetailsDto>>> DeleteCompanyImage(
        int cardId,
        [FromQuery] string ownerEmail,
        [FromQuery] string kind,
        CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(ownerEmail))
            return BadRequest(ApiResult<CompanyDetailsDto>.Fail("ownerEmail is required."));
        var result = await _website.DeleteCompanyImageAsync(cardId, ownerEmail, kind, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    // ---- social-links ----
    [HttpGet("{cardId:int}/social-links")]
    public async Task<ActionResult<ApiResult<SocialLinksDto>>> GetSocial(int cardId, [FromQuery] string ownerEmail, CancellationToken ct)
        => Ok(await _website.GetSocialAsync(cardId, ownerEmail, ct));

    [HttpPut("{cardId:int}/social-links")]
    public async Task<ActionResult<ApiResult<SocialLinksDto>>> PutSocial(int cardId, [FromQuery] string ownerEmail, [FromBody] UpdateSocialLinksRequest request, CancellationToken ct)
    {
        var result = await _website.UpdateSocialAsync(cardId, ownerEmail, request, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    // ---- payment-details ----
    [HttpGet("{cardId:int}/payment-details")]
    public async Task<ActionResult<ApiResult<PaymentDetailsDto>>> GetPayment(int cardId, [FromQuery] string ownerEmail, CancellationToken ct)
        => Ok(await _website.GetPaymentAsync(cardId, ownerEmail, ct));

    [HttpPut("{cardId:int}/payment-details")]
    public async Task<ActionResult<ApiResult<PaymentDetailsDto>>> PutPayment(int cardId, [FromQuery] string ownerEmail, [FromBody] UpdatePaymentDetailsRequest request, CancellationToken ct)
    {
        var result = await _website.UpdatePaymentAsync(cardId, ownerEmail, request, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    // ---- videos ----
    [HttpGet("{cardId:int}/videos")]
    public async Task<ActionResult<ApiResult<VideosDto>>> GetVideos(int cardId, [FromQuery] string ownerEmail, CancellationToken ct)
        => Ok(await _website.GetVideosAsync(cardId, ownerEmail, ct));

    [HttpPut("{cardId:int}/videos")]
    public async Task<ActionResult<ApiResult<VideosDto>>> PutVideos(int cardId, [FromQuery] string ownerEmail, [FromBody] UpdateVideosRequest request, CancellationToken ct)
    {
        var result = await _website.UpdateVideosAsync(cardId, ownerEmail, request, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    // ---- products ----
    [HttpGet("{cardId:int}/product-categories")]
    public async Task<ActionResult<ApiResult<ProductCategoryListDto>>> ListProductCategories(
        int cardId,
        [FromQuery] string ownerEmail,
        [FromQuery] string? businessCategory,
        [FromQuery] string? search,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(ownerEmail))
            return BadRequest(ApiResult<ProductCategoryListDto>.Fail("ownerEmail is required."));
        var result = await _website.ListProductCategoriesAsync(cardId, ownerEmail, businessCategory, search, page, pageSize, ct);
        return result.Success ? Ok(result) : NotFound(result);
    }

    [HttpGet("{cardId:int}/products")]
    public async Task<ActionResult<ApiResult<IReadOnlyList<ProductDto>>>> ListProducts(int cardId, [FromQuery] string ownerEmail, CancellationToken ct)
        => Ok(await _website.ListProductsAsync(cardId, ownerEmail, ct));

    [HttpPost("{cardId:int}/products")]
    public async Task<ActionResult<ApiResult<ProductDto>>> CreateProduct(int cardId, [FromQuery] string ownerEmail, [FromBody] UpsertProductRequest request, CancellationToken ct)
    {
        var result = await _website.CreateProductAsync(cardId, ownerEmail, request, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpPut("{cardId:int}/products/{productId:int}")]
    public async Task<ActionResult<ApiResult<ProductDto>>> UpdateProduct(int cardId, int productId, [FromQuery] string ownerEmail, [FromBody] UpsertProductRequest request, CancellationToken ct)
    {
        var result = await _website.UpdateProductAsync(cardId, ownerEmail, productId, request, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpDelete("{cardId:int}/products/{productId:int}")]
    public async Task<ActionResult<ApiResult>> DeleteProduct(int cardId, int productId, [FromQuery] string ownerEmail, CancellationToken ct)
    {
        var result = await _website.DeleteProductAsync(cardId, ownerEmail, productId, ct);
        return result.Success ? Ok(result) : NotFound(result);
    }

    [HttpPost("{cardId:int}/card-image")]
    [RequestSizeLimit(3_000_000)]
    [RequestFormLimits(MultipartBodyLengthLimit = 3_000_000)]
    public async Task<ActionResult<ApiResult<WebsiteImageDto>>> UploadCardImage(
        int cardId,
        [FromForm] string ownerEmail,
        [FromForm] string kind,
        IFormFile? file,
        CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(ownerEmail))
            return BadRequest(ApiResult<WebsiteImageDto>.Fail("ownerEmail is required."));
        if (file == null || file.Length <= 0)
            return BadRequest(ApiResult<WebsiteImageDto>.Fail("No image selected."));
        await using var stream = file.OpenReadStream();
        var result = await _website.UploadCardImageAsync(
            cardId, ownerEmail, kind, stream, file.FileName, file.ContentType, file.Length, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpDelete("{cardId:int}/card-image")]
    public async Task<ActionResult<ApiResult>> DeleteCardImage(
        int cardId,
        [FromQuery] string ownerEmail,
        [FromQuery] string imageKey,
        CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(ownerEmail))
            return BadRequest(ApiResult.Fail("ownerEmail is required."));
        var result = await _website.DeleteCardImageAsync(cardId, ownerEmail, imageKey, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpPost("{cardId:int}/service-image")]
    [RequestSizeLimit(3_000_000)]
    [RequestFormLimits(MultipartBodyLengthLimit = 3_000_000)]
    public async Task<ActionResult<ApiResult<WebsiteImageDto>>> UploadServiceImage(
        int cardId,
        [FromForm] string ownerEmail,
        IFormFile? file,
        CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(ownerEmail))
            return BadRequest(ApiResult<WebsiteImageDto>.Fail("ownerEmail is required."));
        if (file == null || file.Length <= 0)
            return BadRequest(ApiResult<WebsiteImageDto>.Fail("No image selected."));
        await using var stream = file.OpenReadStream();
        var result = await _website.UploadServiceImageAsync(
            cardId, ownerEmail, stream, file.FileName, file.ContentType, file.Length, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpDelete("{cardId:int}/service-image")]
    public async Task<ActionResult<ApiResult>> DeleteServiceImage(
        int cardId,
        [FromQuery] string ownerEmail,
        [FromQuery] string imageKey,
        CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(ownerEmail))
            return BadRequest(ApiResult.Fail("ownerEmail is required."));
        var result = await _website.DeleteServiceImageAsync(cardId, ownerEmail, imageKey, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    // ---- services ----
    [HttpGet("{cardId:int}/services")]
    public async Task<ActionResult<ApiResult<IReadOnlyList<ServiceItemDto>>>> ListServices(int cardId, [FromQuery] string ownerEmail, CancellationToken ct)
        => Ok(await _website.ListServicesAsync(cardId, ownerEmail, ct));

    [HttpPost("{cardId:int}/services")]
    public async Task<ActionResult<ApiResult<ServiceItemDto>>> CreateService(int cardId, [FromQuery] string ownerEmail, [FromBody] UpsertServiceRequest request, CancellationToken ct)
    {
        var result = await _website.CreateServiceAsync(cardId, ownerEmail, request, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpPut("{cardId:int}/services/{serviceId:int}")]
    public async Task<ActionResult<ApiResult<ServiceItemDto>>> UpdateService(int cardId, int serviceId, [FromQuery] string ownerEmail, [FromBody] UpsertServiceRequest request, CancellationToken ct)
    {
        var result = await _website.UpdateServiceAsync(cardId, ownerEmail, serviceId, request, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpDelete("{cardId:int}/services/{serviceId:int}")]
    public async Task<ActionResult<ApiResult>> DeleteService(int cardId, int serviceId, [FromQuery] string ownerEmail, CancellationToken ct)
    {
        var result = await _website.DeleteServiceAsync(cardId, ownerEmail, serviceId, ct);
        return result.Success ? Ok(result) : NotFound(result);
    }

    // ---- gallery ----
    [HttpGet("{cardId:int}/gallery")]
    public async Task<ActionResult<ApiResult<IReadOnlyList<GalleryItemDto>>>> ListGallery(int cardId, [FromQuery] string ownerEmail, CancellationToken ct)
        => Ok(await _website.ListGalleryAsync(cardId, ownerEmail, ct));

    [HttpPost("{cardId:int}/gallery")]
    public async Task<ActionResult<ApiResult<GalleryItemDto>>> CreateGallery(int cardId, [FromQuery] string ownerEmail, [FromBody] UpsertGalleryRequest request, CancellationToken ct)
    {
        var result = await _website.CreateGalleryAsync(cardId, ownerEmail, request, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpDelete("{cardId:int}/gallery/{imageId:int}")]
    public async Task<ActionResult<ApiResult>> DeleteGallery(int cardId, int imageId, [FromQuery] string ownerEmail, CancellationToken ct)
    {
        var result = await _website.DeleteGalleryAsync(cardId, ownerEmail, imageId, ct);
        return result.Success ? Ok(result) : NotFound(result);
    }

    // ---- special-offers ----
    [HttpGet("{cardId:int}/special-offers")]
    public async Task<ActionResult<ApiResult<IReadOnlyList<SpecialOfferDto>>>> ListOffers(int cardId, [FromQuery] string ownerEmail, CancellationToken ct)
        => Ok(await _website.ListOffersAsync(cardId, ownerEmail, ct));

    [HttpPost("{cardId:int}/special-offers")]
    public async Task<ActionResult<ApiResult<SpecialOfferDto>>> CreateOffer(int cardId, [FromQuery] string ownerEmail, [FromBody] UpsertSpecialOfferRequest request, CancellationToken ct)
    {
        var result = await _website.CreateOfferAsync(cardId, ownerEmail, request, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpPut("{cardId:int}/special-offers/{offerId:int}")]
    public async Task<ActionResult<ApiResult<SpecialOfferDto>>> UpdateOffer(int cardId, int offerId, [FromQuery] string ownerEmail, [FromBody] UpsertSpecialOfferRequest request, CancellationToken ct)
    {
        var result = await _website.UpdateOfferAsync(cardId, ownerEmail, offerId, request, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpDelete("{cardId:int}/special-offers/{offerId:int}")]
    public async Task<ActionResult<ApiResult>> DeleteOffer(int cardId, int offerId, [FromQuery] string ownerEmail, CancellationToken ct)
    {
        var result = await _website.DeleteOfferAsync(cardId, ownerEmail, offerId, ct);
        return result.Success ? Ok(result) : NotFound(result);
    }

    /// <summary>
    /// Documents the PHP-upload → .NET-save-filename contract.
    /// No PHP changes yet — frontend/API can use this as the agreed plan.
    /// </summary>
    [HttpGet("media/upload-contract")]
    public ActionResult<object> UploadContract([FromServices] Microsoft.Extensions.Options.IOptions<MiniWebsite.Application.Common.Options.AppOptions> app)
        => Ok(new { success = true, data = WebsiteAssetUrls.DescribeUploadContract(app.Value) });
}
