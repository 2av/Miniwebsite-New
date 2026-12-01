using MiniWebsite.Application.Common.Interfaces;
using MiniWebsite.Domain.Common;
using MiniWebsite.Domain.Entities;

namespace MiniWebsite.Application.Portal;

public static class PayoutWorkflow
{
    public const string GstHoldReason = "Partner GSTIN verification failed";
    public const string VerificationHoldReason = "Partner document verification was rejected";
    public const string BankHoldReason = "Bank details are missing or failed verification";
    public const string RefundHoldReason = "Customer order was refunded. Eligible commission is held.";
    public const string RefundAfterPaymentReason =
        "Refund arrived after this commission was paid. The payment is kept. A finance-approved adjustment belongs on a future commission.";

    public static void Record(
        IApplicationDbContext db,
        Invoice invoice,
        string status,
        int? actorUserId,
        string? actorName,
        string? reason,
        DateTime at)
    {
        invoice.PayoutStatus = status;
        invoice.UpdatedAt = at;
        db.PayoutStatusEvents.Add(new PayoutStatusEvent
        {
            Invoice = invoice,
            InvoiceId = invoice.Id,
            Status = status,
            Reason = string.IsNullOrWhiteSpace(reason) ? null : reason.Trim(),
            ActorUserId = actorUserId,
            ActorName = string.IsNullOrWhiteSpace(actorName) ? "System" : actorName.Trim(),
            CreatedAt = at,
        });
    }

    public static bool GstBlocksDocument(string? gstin)
    {
        var value = (gstin ?? "").Trim();
        return value.Length > 0 && !ReferralCommissionRules.IsRegisteredGstin(value);
    }

    /// <summary>True when a UPI id or an account plus IFSC is present. The values are not returned.</summary>
    public static bool BankCanReceive(string? accountNumber, string? ifsc, string? upi)
    {
        var upiId = (upi ?? "").Trim();
        if (upiId.Contains('@') && upiId.Length >= 5) return true;
        var digits = 0;
        foreach (var ch in accountNumber ?? "")
            if (char.IsDigit(ch)) digits++;
        return digits >= 9 && (ifsc ?? "").Trim().Length == 11;
    }

    public static bool ReviewExpired(DateTime sentAt, DateTime now, int reviewDays)
    {
        var days = reviewDays < 0 ? 0 : reviewDays;
        return DateOnly.FromDateTime(now) > DateOnly.FromDateTime(sentAt).AddDays(days);
    }

    public static bool AdminWindowMissed(DateOnly payoutDate, DateTime now, int leadDays)
    {
        var lead = leadDays < 0 ? 0 : leadDays;
        return DateOnly.FromDateTime(now) > payoutDate.AddDays(-lead);
    }
}
