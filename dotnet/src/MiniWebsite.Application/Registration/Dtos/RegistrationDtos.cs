namespace MiniWebsite.Application.Registration.Dtos;

public record CustomerRegisterRequest(
    string FirstName,
    string? LastName,
    string Email,
    string Phone,
    string Password,
    string State,
    string? ReferralCode = null,
    string? OfferCode = null,
    string? District = null,
    string? InviteToken = null);

public record FranchiseeRegisterRequest(
    string FirstName,
    string? LastName,
    string Email,
    string Phone,
    string Password,
    string? ReferralCode = null,
    string? InviteToken = null,
    string? OfferCode = null);

public record VerifyOtpRequest(string Email, string Otp);

public record ResendOtpRequest(string Email);

public record RegistrationStartedResponse(string Email, string Message);

public record RegistrationCompletedResponse(
    int UserId,
    string Email,
    string Name,
    string Role,
    string ReferralCode);
