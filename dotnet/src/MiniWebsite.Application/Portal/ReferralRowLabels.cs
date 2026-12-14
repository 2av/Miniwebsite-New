using System.Globalization;
using MiniWebsite.Application.Common;
using MiniWebsite.Domain.Common;

namespace MiniWebsite.Application.Portal;

/// <summary>Labels shown on a referral row. The words match STATUS-VALUES.</summary>
public static class ReferralRowLabels
{
    public static (string Text, string Class) DbProfileStatus(int? cardId, string? cardStatus, DateTime? expiry)
    {
        if (cardId is not > 0) return ("-", "");

        var raw = (cardStatus ?? "").Trim();
        if (raw.Equals("Suspended", StringComparison.OrdinalIgnoreCase)
            || raw.Equals("Inactive", StringComparison.OrdinalIgnoreCase)
            || raw.Equals("InActive", StringComparison.OrdinalIgnoreCase))
            return ("Suspended", "bg-unpaid");

        if (expiry.HasValue && expiry.Value.Date < AppClock.Now.Date)
            return ("Expired on " + expiry.Value.ToString("dd MMM yyyy", CultureInfo.InvariantCulture), "bg-secondary");

        return ("Active", "bg-success");
    }

    public static string StatusClass(string label)
    {
        if (label.StartsWith("Paid on ", StringComparison.OrdinalIgnoreCase)
            || label is "Active" or "Eligible" or "Approved")
            return "bg-success";
        if (label is "Pending") return "bg-pending";
        if (label is "Not Eligible") return "not-eligible";
        if (label is "Rejected" or "Suspended") return "bg-unpaid";
        if (label.StartsWith("Expired on ", StringComparison.OrdinalIgnoreCase)) return "bg-secondary";
        return "";
    }

    public static string DescribeOrder(string? serviceName, string? planName)
    {
        var name = (serviceName ?? "").Trim();
        var plan = (planName ?? "").Trim();
        if (plan.Length == 0 || name.Contains(plan, StringComparison.OrdinalIgnoreCase))
            return name;
        return name.Length == 0 ? plan : $"{name} ({plan})";
    }

    public static (string Label, string Tone) PartnerInvoiceApproval(string? paymentStatus, bool hasInvoice)
    {
        if (!hasInvoice) return ("Pending", "warn");
        if (string.Equals(paymentStatus, "Rejected", StringComparison.OrdinalIgnoreCase))
            return ("Rejected", "danger");
        if (CardSales.IsPaid(paymentStatus)) return ("Approved", "ok");
        return ("Pending", "warn");
    }
}
