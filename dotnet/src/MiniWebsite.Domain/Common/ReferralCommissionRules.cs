using System.Globalization;

namespace MiniWebsite.Domain.Common;

/// <summary>
/// Finance settings and payout-calendar rules for the referral commission tax invoice.
/// Sample amounts from the design are not stored here.
/// </summary>
public static class ReferralCommissionRules
{
    public const string PaymentType = "Referral Payout";
    public const string TdsSection = "393 (Commission / Brokerage)";
    public const string TdsSectionNote = "corresponding to Section 194H";
    public const decimal GstRate = 0.18m;
    public const decimal HalfGstRate = 0.09m;
    public const decimal TdsRate = 0.02m;
    public const decimal TdsAnnualThreshold = 20_000m;

    public readonly record struct PayoutWindow(
        DateOnly Start,
        DateOnly End,
        bool EarlyCycle,
        DateOnly FinancialYearStart,
        DateOnly FinancialYearEnd)
    {
        public string Key => $"{Start:yyyyMMdd}-{End:yyyyMMdd}";

        public string Reference => "REF-" + Key;

        public string PeriodLabel =>
            $"From {Start.ToString("dd MMM yyyy", CultureInfo.InvariantCulture)} to {End.ToString("dd MMM yyyy", CultureInfo.InvariantCulture)}";

        public string BillCycleDate =>
            $"{Start.ToString("dd MMM yyyy", CultureInfo.InvariantCulture)} – {End.ToString("dd MMM yyyy", CultureInfo.InvariantCulture)}";

        public string CycleLabel => EarlyCycle
            ? "11th–25th → 5th (Next Month)"
            : "26th–10th → 21st (Current Month)";

        public string FinancialYearLabel
        {
            get
            {
                var end = (FinancialYearStart.Year + 1) % 100;
                return $"{FinancialYearStart.Year}\u2013{end:00}";
            }
        }

        /// <summary>11th–25th pays on the next month's 5th. 26th–10th pays on the 21st of the month containing the 10th.</summary>
        public DateOnly PayoutDate => EarlyCycle
            ? new DateOnly(End.AddMonths(1).Year, End.AddMonths(1).Month, 5)
            : new DateOnly(End.Year, End.Month, 21);
    }

    public static PayoutWindow Next(PayoutWindow window) => ForSale(window.End.AddDays(1));

    public static bool TryFromKey(string? key, out PayoutWindow window)
    {
        window = default;
        if (string.IsNullOrWhiteSpace(key) || key.Length < 17 || key[8] != '-') return false;
        if (!DateOnly.TryParseExact(key[..8], "yyyyMMdd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var start))
            return false;
        window = ForSale(start);
        return window.Key == key;
    }

    /// <summary>
    /// Sales from the 11th–25th pay out on the next month's 5th.
    /// Sales from the 26th–10th pay out on the current month's 21st.
    /// </summary>
    public static PayoutWindow ForSale(DateOnly sale)
    {
        var (fyStart, fyEnd) = FinancialYearRange(sale);
        if (sale.Day is >= 11 and <= 25)
        {
            return new PayoutWindow(
                new DateOnly(sale.Year, sale.Month, 11),
                new DateOnly(sale.Year, sale.Month, 25),
                true,
                fyStart,
                fyEnd);
        }

        if (sale.Day >= 26)
        {
            var next = sale.AddMonths(1);
            return new PayoutWindow(
                new DateOnly(sale.Year, sale.Month, 26),
                new DateOnly(next.Year, next.Month, 10),
                false,
                fyStart,
                fyEnd);
        }

        var previous = sale.AddMonths(-1);
        return new PayoutWindow(
            new DateOnly(previous.Year, previous.Month, 26),
            new DateOnly(sale.Year, sale.Month, 10),
            false,
            fyStart,
            fyEnd);
    }

    public static (DateOnly Start, DateOnly End) FinancialYearRange(DateOnly day)
    {
        var startYear = day.Month >= 4 ? day.Year : day.Year - 1;
        return (new DateOnly(startYear, 4, 1), new DateOnly(startYear + 1, 3, 31));
    }

    public readonly record struct GstSplit(decimal Cgst, decimal Sgst, decimal Igst)
    {
        public decimal Total => Cgst + Sgst + Igst;
        public bool IntraState => Cgst > 0 || Sgst > 0;
    }

    /// <summary>
    /// GST at 18% only when the partner is a registered supplier.
    /// Same state uses CGST + SGST. A different state uses IGST. Never both.
    /// </summary>
    public static GstSplit GstFor(decimal taxable, bool gstRegistered, bool sameState)
    {
        if (!gstRegistered || taxable <= 0) return new GstSplit(0, 0, 0);
        if (sameState)
        {
            var half = Round(taxable * HalfGstRate);
            return new GstSplit(half, half, 0);
        }

        return new GstSplit(0, 0, Round(taxable * GstRate));
    }

    /// <summary>
    /// Section 393 / 194H. No TDS while the financial-year commission is still within ₹20,000.
    /// Once that year's total goes over ₹20,000, TDS is 2% of the new commission.
    /// </summary>
    public static decimal TdsFor(decimal priorFyEarnings, decimal thisTaxable)
    {
        if (thisTaxable <= 0) return 0;
        if (priorFyEarnings + thisTaxable <= TdsAnnualThreshold) return 0;
        return Round(thisTaxable * TdsRate);
    }

    public static bool SameSupplyState(string? partnerStateCode, string? companyStateCode)
    {
        var partner = NormalizeCode(partnerStateCode);
        var company = NormalizeCode(companyStateCode);
        return partner.Length == 2 && company.Length == 2 && partner == company;
    }

    public static string? CodeFromGstin(string? gstin)
    {
        var value = (gstin ?? "").Trim().ToUpperInvariant();
        if (value.Length < 2 || !char.IsDigit(value[0]) || !char.IsDigit(value[1])) return null;
        return value[..2];
    }

    public static string? StateCodeFor(string? stateName, string? gstin)
    {
        var fromGstin = CodeFromGstin(gstin);
        if (fromGstin != null && IsRegisteredGstin(gstin)) return fromGstin;
        return StateCodeForName(stateName);
    }

    public static bool IsRegisteredGstin(string? gstin)
    {
        var value = (gstin ?? "").Trim().ToUpperInvariant();
        if (value.Length != 15) return false;
        for (var i = 0; i < value.Length; i++)
        {
            var ok = i switch
            {
                0 or 1 or 7 or 8 or 9 or 10 => char.IsDigit(value[i]),
                2 or 3 or 4 or 5 or 6 or 11 => char.IsLetter(value[i]),
                13 => value[i] == 'Z',
                _ => char.IsLetterOrDigit(value[i]),
            };
            if (!ok) return false;
        }

        return true;
    }

    public static string? StateCodeForName(string? stateName)
    {
        var key = Compact(stateName);
        return key.Length == 0 ? null : StateCodes.GetValueOrDefault(key);
    }

    public static decimal Round(decimal value) =>
        Math.Round(value, 2, MidpointRounding.AwayFromZero);

    public static string InWords(decimal amount)
    {
        var negative = amount < 0;
        var abs = Math.Abs(amount);
        var rupees = decimal.Truncate(abs);
        var paise = (int)Round((abs - rupees) * 100m);
        if (paise == 100)
        {
            rupees += 1;
            paise = 0;
        }

        var text = "Rupees " + IntegerWords((long)rupees);
        if (paise > 0)
            text += " and " + IntegerWords(paise) + " Paise";
        text += " Only";
        return negative ? "Minus " + text : text;
    }

    public static bool IsPartnerPlan(string? serviceName, string? planName, string? paymentType)
    {
        var text = $"{serviceName} {planName} {paymentType}";
        return text.Contains("Franchise", StringComparison.OrdinalIgnoreCase)
            || text.Contains("Membership", StringComparison.OrdinalIgnoreCase)
            || text.Contains("Partner Plan", StringComparison.OrdinalIgnoreCase);
    }

    private static string NormalizeCode(string? code)
    {
        var raw = (code ?? "").Trim();
        return raw.Length >= 2 && char.IsDigit(raw[0]) && char.IsDigit(raw[1]) ? raw[..2] : "";
    }

    private static string Compact(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return "";
        var chars = value.Where(char.IsLetterOrDigit).ToArray();
        return new string(chars).ToUpperInvariant();
    }

    private static string IntegerWords(long number)
    {
        if (number == 0) return "Zero";
        if (number < 0) return "Minus " + IntegerWords(-number);

        var parts = new List<string>();
        void Take(long unit, string label)
        {
            if (number < unit) return;
            var count = number / unit;
            number %= unit;
            parts.Add(label.Length == 0 ? BelowThousand(count) : BelowThousand(count) + " " + label);
        }

        Take(10_000_000, "Crore");
        Take(100_000, "Lakh");
        Take(1_000, "Thousand");
        if (number > 0) parts.Add(BelowThousand(number));
        return string.Join(" ", parts);
    }

    private static string BelowThousand(long number)
    {
        string[] ones =
        [
            "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
            "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen",
        ];
        string[] tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

        if (number < 20) return ones[number];
        if (number < 100)
            return (tens[number / 10] + (number % 10 != 0 ? " " + ones[number % 10] : "")).Trim();

        var rem = number % 100;
        return (ones[number / 100] + " Hundred" + (rem != 0 ? " " + BelowThousand(rem) : "")).Trim();
    }

    private static readonly Dictionary<string, string> StateCodes = new(StringComparer.Ordinal)
    {
        ["JAMMUANDKASHMIR"] = "01",
        ["HIMACHALPRADESH"] = "02",
        ["PUNJAB"] = "03",
        ["CHANDIGARH"] = "04",
        ["UTTARAKHAND"] = "05",
        ["HARYANA"] = "06",
        ["DELHI"] = "07",
        ["RAJASTHAN"] = "08",
        ["UTTARPRADESH"] = "09",
        ["BIHAR"] = "10",
        ["SIKKIM"] = "11",
        ["ARUNACHALPRADESH"] = "12",
        ["NAGALAND"] = "13",
        ["MANIPUR"] = "14",
        ["MIZORAM"] = "15",
        ["TRIPURA"] = "16",
        ["MEGHALAYA"] = "17",
        ["ASSAM"] = "18",
        ["WESTBENGAL"] = "19",
        ["JHARKHAND"] = "20",
        ["ODISHA"] = "21",
        ["ORISSA"] = "21",
        ["CHHATTISGARH"] = "22",
        ["MADHYAPRADESH"] = "23",
        ["GUJARAT"] = "24",
        ["DADRAANDNAGARHAVELIANDDAMANANDDIU"] = "26",
        ["MAHARASHTRA"] = "27",
        ["KARNATAKA"] = "29",
        ["GOA"] = "30",
        ["LAKSHADWEEP"] = "31",
        ["KERALA"] = "32",
        ["TAMILNADU"] = "33",
        ["PUDUCHERRY"] = "34",
        ["PONDICHERRY"] = "34",
        ["ANDAMANANDNICOBARISLANDS"] = "35",
        ["TELANGANA"] = "36",
        ["ANDHRAPRADESH"] = "37",
        ["LADAKH"] = "38",
    };
}
