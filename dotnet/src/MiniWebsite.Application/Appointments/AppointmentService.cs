using System.Globalization;
using MiniWebsite.Application.Common.Extensions;
using MiniWebsite.Application.Common.Interfaces;
using MiniWebsite.Application.Common.Models;
using MiniWebsite.Application.Persistence;
using MiniWebsite.Application.Portal;
using MiniWebsite.Domain.Entities;

namespace MiniWebsite.Application.Appointments;

public class AppointmentService : IAppointmentService
{
    private readonly IApplicationDbContext _db;

    public AppointmentService(IApplicationDbContext db) => _db = db;

    public async Task<ApiResult<AppointmentDto>> CreatePublicAsync(string slug, CreateAppointmentRequest request, CancellationToken ct = default)
    {
        var card = await FindPublicCardAsync(slug, ct);
        if (card == null) return ApiResult<AppointmentDto>.Fail("This digital card is not available.");
        if (!card.AppointmentBookingEnabled) return ApiResult<AppointmentDto>.Fail("Appointment booking is not enabled.");

        var name = (request.CustomerName ?? "").Trim();
        var mobile = (request.Mobile ?? "").Trim();
        var service = (request.ServiceName ?? "").Trim();
        var date = (request.PreferredDate ?? "").Trim();
        var time = (request.PreferredTime ?? "").Trim();
        var price = string.IsNullOrWhiteSpace(request.Price) ? null : request.Price.Trim();
        var digits = new string(mobile.Where(char.IsDigit).ToArray());

        if (name.Length is < 1 or > 120) return ApiResult<AppointmentDto>.Fail("Enter your name.");
        if (digits.Length < 10) return ApiResult<AppointmentDto>.Fail("Enter a valid mobile number.");
        if (service.Length is < 1 or > 120) return ApiResult<AppointmentDto>.Fail("Select a service.");
        if (date.Length is < 1 or > 40) return ApiResult<AppointmentDto>.Fail("Select a preferred date.");
        if (time.Length is < 1 or > 20) return ApiResult<AppointmentDto>.Fail("Select a preferred time.");
        if (price != null && price.Length > 40) price = price[..40];

        var row = new CardAppointment
        {
            CardId = card.Id,
            CustomerName = name,
            Mobile = mobile.Length > 20 ? mobile[..20] : mobile,
            ServiceName = service,
            PreferredDate = date,
            PreferredTime = time,
            Price = price,
            Status = "Requested",
            CreatedAt = DateTime.UtcNow,
        };
        _db.CardAppointments.Add(row);
        await _db.SaveChangesAsync(ct);
        return ApiResult<AppointmentDto>.Ok(Map(row, card), "Appointment request saved.");
    }

    public async Task<ApiResult<IReadOnlyList<AppointmentDto>>> ListForOwnerAsync(string email, CancellationToken ct = default)
    {
        var userId = await _db.FindUserIdAsync(email, ct);
        if (userId == null) return ApiResult<IReadOnlyList<AppointmentDto>>.Fail("User not found.");

        var user = await _db.Users.AsNoTracking().Include(u => u.AssignedRole).FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user == null) return ApiResult<IReadOnlyList<AppointmentDto>>.Fail("User not found.");
        if (!PortalMenu.Allows(user, PortalMenu.Appointments))
            return ApiResult<IReadOnlyList<AppointmentDto>>.Fail("You do not have access to this page.");

        var key = email.Trim().ToLowerInvariant();
        var cards = await _db.Cards.AsNoTracking()
            .Where(c => c.UserId == user.Id || (c.UserEmail != null && c.UserEmail.ToLower() == key))
            .Select(c => new { c.Id, c.Slug, Name = c.DisplayName ?? c.CompanyName })
            .ToListAsync(ct);
        var cardIds = cards.Select(c => c.Id).ToList();
        if (cardIds.Count == 0) return ApiResult<IReadOnlyList<AppointmentDto>>.Ok([]);

        var rows = await _db.CardAppointments.AsNoTracking()
            .Where(a => cardIds.Contains(a.CardId))
            .OrderByDescending(a => a.CreatedAt)
            .ThenByDescending(a => a.Id)
            .ToListAsync(ct);

        var byId = cards.ToDictionary(c => c.Id);
        var list = rows.Select(row =>
        {
            byId.TryGetValue(row.CardId, out var card);
            return new AppointmentDto(
                row.Id,
                row.CardId,
                card?.Slug,
                card?.Name,
                row.CustomerName,
                row.Mobile,
                row.ServiceName,
                row.PreferredDate,
                row.PreferredTime,
                row.Price,
                row.Status,
                row.CreatedAt);
        }).ToList();
        return ApiResult<IReadOnlyList<AppointmentDto>>.Ok(list);
    }

    private async Task<Card?> FindPublicCardAsync(string slug, CancellationToken ct)
    {
        var key = (slug ?? "").Trim();
        if (key.Length == 0) return null;
        if (int.TryParse(key, NumberStyles.Integer, CultureInfo.InvariantCulture, out var numericId) && numericId > 0)
            return await _db.Cards.AsNoTracking().FirstOrDefaultAsync(c => c.Id == numericId, ct);
        return await _db.Cards.AsNoTracking().FirstOrDefaultAsync(c => c.Slug != null && c.Slug == key, ct);
    }

    private static AppointmentDto Map(CardAppointment row, Card card) =>
        new(row.Id, row.CardId, card.Slug, card.DisplayName ?? card.CompanyName, row.CustomerName, row.Mobile,
            row.ServiceName, row.PreferredDate, row.PreferredTime, row.Price, row.Status, row.CreatedAt);
}
