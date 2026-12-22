using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using MiniWebsite.Application.Common.Models;
using MiniWebsite.Application.Portal;
using MiniWebsite.Application.Registration;
using MiniWebsite.Application.Registration.Dtos;
using MiniWebsite.Shared.Constants;

namespace MiniWebsite.Api.Controllers.V1;

[ApiController]
[Route(ApiConstants.ApiRoutePrefix + "/registration")]
[AllowAnonymous]
public class RegistrationController : ControllerBase
{
    private readonly IRegistrationService _registration;
    private readonly IValidator<CustomerRegisterRequest> _customerValidator;
    private readonly IValidator<FranchiseeRegisterRequest> _franchiseeValidator;
    private readonly IValidator<VerifyOtpRequest> _otpValidator;
    private readonly IValidator<ResendOtpRequest> _resendValidator;
    private readonly IAccountInviteService _invites;
    private readonly IReferralOfferService _offers;

    public RegistrationController(
        IRegistrationService registration,
        IValidator<CustomerRegisterRequest> customerValidator,
        IValidator<FranchiseeRegisterRequest> franchiseeValidator,
        IValidator<VerifyOtpRequest> otpValidator,
        IValidator<ResendOtpRequest> resendValidator,
        IAccountInviteService invites,
        IReferralOfferService offers)
    {
        _registration = registration;
        _customerValidator = customerValidator;
        _franchiseeValidator = franchiseeValidator;
        _otpValidator = otpValidator;
        _resendValidator = resendValidator;
        _invites = invites;
        _offers = offers;
    }

    [HttpGet("offer")]
    public async Task<ActionResult<ApiResult<ReferralOfferPreviewDto>>> Offer([FromQuery] string code, CancellationToken ct)
    {
        var result = await _offers.PreviewAsync(code, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpGet("referral-invite")]
    public ActionResult<ApiResult<ReferralInvitePreview>> OpenReferralInvite([FromQuery] string token)
    {
        var result = _invites.OpenReferralInvite(token);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpPost("customer")]
    public async Task<ActionResult<ApiResult<RegistrationStartedResponse>>> StartCustomer(
        [FromBody] CustomerRegisterRequest request, CancellationToken ct)
    {
        if (!string.IsNullOrWhiteSpace(request.InviteToken))
        {
            var opened = _invites.OpenReferralInvite(request.InviteToken);
            if (!opened.Success || opened.Data == null)
                return BadRequest(ApiResult<RegistrationStartedResponse>.Fail(opened.Message ?? "This registration link is invalid."));
            request = request with { Email = opened.Data.Email, ReferralCode = opened.Data.ReferralCode };
        }

        var validation = await _customerValidator.ValidateAsync(request, ct);
        if (!validation.IsValid)
            return BadRequest(ApiResult<RegistrationStartedResponse>.Fail("Validation failed.", ToErrors(validation)));

        var result = await _registration.StartCustomerAsync(request, HttpContext.Connection.RemoteIpAddress?.ToString(), ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpPost("customer/verify-otp")]
    public async Task<ActionResult<ApiResult<RegistrationCompletedResponse>>> VerifyCustomer(
        [FromBody] VerifyOtpRequest request, CancellationToken ct)
    {
        var validation = await _otpValidator.ValidateAsync(request, ct);
        if (!validation.IsValid)
            return BadRequest(ApiResult<RegistrationCompletedResponse>.Fail("Validation failed.", ToErrors(validation)));

        var result = await _registration.VerifyCustomerOtpAsync(request, HttpContext.Connection.RemoteIpAddress?.ToString(), ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpPost("customer/resend-otp")]
    public async Task<ActionResult<ApiResult<RegistrationStartedResponse>>> ResendCustomer(
        [FromBody] ResendOtpRequest request, CancellationToken ct)
    {
        var validation = await _resendValidator.ValidateAsync(request, ct);
        if (!validation.IsValid)
            return BadRequest(ApiResult<RegistrationStartedResponse>.Fail("Validation failed.", ToErrors(validation)));

        var result = await _registration.ResendCustomerOtpAsync(request, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpPost("franchisee")]
    public async Task<ActionResult<ApiResult<RegistrationStartedResponse>>> StartFranchisee(
        [FromBody] FranchiseeRegisterRequest request, CancellationToken ct)
    {
        if (!TryBindReferralInvite(request, out request, out var inviteError))
            return BadRequest(ApiResult<RegistrationStartedResponse>.Fail(inviteError));

        var validation = await _franchiseeValidator.ValidateAsync(request, ct);
        if (!validation.IsValid)
            return BadRequest(ApiResult<RegistrationStartedResponse>.Fail("Validation failed.", ToErrors(validation)));

        var result = await _registration.StartFranchiseeAsync(request, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpPost("franchisee/verify-otp")]
    public async Task<ActionResult<ApiResult<RegistrationCompletedResponse>>> VerifyFranchisee(
        [FromBody] VerifyOtpRequest request, CancellationToken ct)
    {
        var validation = await _otpValidator.ValidateAsync(request, ct);
        if (!validation.IsValid)
            return BadRequest(ApiResult<RegistrationCompletedResponse>.Fail("Validation failed.", ToErrors(validation)));

        var result = await _registration.VerifyFranchiseeOtpAsync(request, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpPost("franchisee/resend-otp")]
    public async Task<ActionResult<ApiResult<RegistrationStartedResponse>>> ResendFranchisee(
        [FromBody] ResendOtpRequest request, CancellationToken ct)
    {
        var validation = await _resendValidator.ValidateAsync(request, ct);
        if (!validation.IsValid)
            return BadRequest(ApiResult<RegistrationStartedResponse>.Fail("Validation failed.", ToErrors(validation)));

        var result = await _registration.ResendFranchiseeOtpAsync(request, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpPost("print-shop")]
    public async Task<ActionResult<ApiResult<RegistrationStartedResponse>>> StartPrintShop(
        [FromBody] FranchiseeRegisterRequest request, CancellationToken ct)
    {
        if (!TryBindReferralInvite(request, out request, out var inviteError))
            return BadRequest(ApiResult<RegistrationStartedResponse>.Fail(inviteError));

        var validation = await _franchiseeValidator.ValidateAsync(request, ct);
        if (!validation.IsValid)
            return BadRequest(ApiResult<RegistrationStartedResponse>.Fail("Validation failed.", ToErrors(validation)));

        var result = await _registration.StartPrintShopAsync(request, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpPost("print-shop/verify-otp")]
    public async Task<ActionResult<ApiResult<RegistrationCompletedResponse>>> VerifyPrintShop(
        [FromBody] VerifyOtpRequest request, CancellationToken ct)
    {
        var validation = await _otpValidator.ValidateAsync(request, ct);
        if (!validation.IsValid)
            return BadRequest(ApiResult<RegistrationCompletedResponse>.Fail("Validation failed.", ToErrors(validation)));

        var result = await _registration.VerifyPrintShopOtpAsync(request, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpPost("print-shop/resend-otp")]
    public async Task<ActionResult<ApiResult<RegistrationStartedResponse>>> ResendPrintShop(
        [FromBody] ResendOtpRequest request, CancellationToken ct)
    {
        var validation = await _resendValidator.ValidateAsync(request, ct);
        if (!validation.IsValid)
            return BadRequest(ApiResult<RegistrationStartedResponse>.Fail("Validation failed.", ToErrors(validation)));

        var result = await _registration.ResendPrintShopOtpAsync(request, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpGet("partner")]
    public async Task<ActionResult<ApiResult<PartnerInvitePreview>>> PreviewPartner(
        [FromQuery] string token, CancellationToken ct)
    {
        var result = await _invites.PreviewAsync(token, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    [HttpPost("partner")]
    public async Task<ActionResult<ApiResult>> CompletePartner(
        [FromBody] CompletePartnerInviteRequest request, CancellationToken ct)
    {
        var result = await _invites.CompleteAsync(request, ct);
        return result.Success ? Ok(result) : BadRequest(result);
    }

    private bool TryBindReferralInvite(
        FranchiseeRegisterRequest request,
        out FranchiseeRegisterRequest bound,
        out string error)
    {
        bound = request;
        error = "";
        if (string.IsNullOrWhiteSpace(request.InviteToken)) return true;

        var opened = _invites.OpenReferralInvite(request.InviteToken);
        if (!opened.Success || opened.Data == null)
        {
            error = opened.Message ?? "This registration link is invalid.";
            return false;
        }

        bound = request with { Email = opened.Data.Email, ReferralCode = opened.Data.ReferralCode };
        return true;
    }

    private static Dictionary<string, string[]> ToErrors(FluentValidation.Results.ValidationResult validation) =>
        validation.Errors
            .GroupBy(e => e.PropertyName)
            .ToDictionary(g => g.Key, g => g.Select(e => e.ErrorMessage).ToArray());
}
