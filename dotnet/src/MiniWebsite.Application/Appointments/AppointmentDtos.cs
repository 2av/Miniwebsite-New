namespace MiniWebsite.Application.Appointments;

public record CreateAppointmentRequest(
    string CustomerName,
    string Mobile,
    string ServiceName,
    string PreferredDate,
    string PreferredTime,
    string? Price);

public record AppointmentDto(
    int Id,
    int CardId,
    string? CardSlug,
    string? CardName,
    string CustomerName,
    string Mobile,
    string ServiceName,
    string PreferredDate,
    string PreferredTime,
    string? Price,
    string Status,
    DateTime CreatedAt);
