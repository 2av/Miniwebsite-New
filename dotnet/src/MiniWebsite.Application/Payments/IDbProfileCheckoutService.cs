using MiniWebsite.Application.Common.Models;
using MiniWebsite.Application.Payments.Dtos;

namespace MiniWebsite.Application.Payments;

public interface IDbProfileCheckoutService
{
    Task<ApiResult<DbProfileCheckoutPageDto>> GetPageAsync(string email, int cardId, CancellationToken ct = default);

    Task<ApiResult<DbProfilePromoResultDto>> ApplyPromoAsync(DbProfilePromoRequest request, CancellationToken ct = default);

    Task<ApiResult<DbProfileCheckoutResultDto>> CheckoutAsync(DbProfileCheckoutRequest request, CancellationToken ct = default);

    Task<ApiResult<DbProfilePaidDto>> VerifyAsync(DbProfileVerifyRequest request, CancellationToken ct = default);

    Task<ApiResult<ClaimComplimentaryDbProfileResult>> ClaimComplimentaryAsync(
        ClaimComplimentaryDbProfileRequest request, CancellationToken ct = default);

    Task<ApiResult<decimal>> PromoDiscountForAsync(string email, decimal offeredPrice, string? promoCode, CancellationToken ct = default);
}
