using System.Globalization;

namespace MiniWebsite.Domain.Common;

/// <summary>One date format for every page, email, and invoice: 14 Dec 2026.</summary>
public static class DisplayDate
{
    public const string DayFormat = "dd MMM yyyy";
    public const string DayTimeFormat = "dd MMM yyyy HH:mm";

    public static string Day(DateTime value) =>
        value.ToString(DayFormat, CultureInfo.InvariantCulture);

    public static string Day(DateTime? value, string empty = "") =>
        value is { Year: > 1 } date ? Day(date) : empty;

    public static string DayTime(DateTime value) =>
        value.ToString(DayTimeFormat, CultureInfo.InvariantCulture);
}
