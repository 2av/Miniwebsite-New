namespace MiniWebsite.Domain.Entities;

/// <summary>Appointment request submitted from a public DB Profile.</summary>
public class CardAppointment
{
    public int Id { get; set; }
    public int CardId { get; set; }
    public Card? Card { get; set; }
    public string CustomerName { get; set; } = "";
    public string Mobile { get; set; } = "";
    public string ServiceName { get; set; } = "";
    public string PreferredDate { get; set; } = "";
    public string PreferredTime { get; set; } = "";
    public string? Price { get; set; }
    public string Status { get; set; } = "Requested";
    public DateTime CreatedAt { get; set; }
}
