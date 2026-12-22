using MiniWebsite.Application.Common.Models;

namespace MiniWebsite.Application.Appointments;

public interface IAppointmentService
{
    Task<ApiResult<AppointmentDto>> CreatePublicAsync(string slug, CreateAppointmentRequest request, CancellationToken ct = default);
    Task<ApiResult<IReadOnlyList<AppointmentDto>>> ListForOwnerAsync(string email, CancellationToken ct = default);
}
