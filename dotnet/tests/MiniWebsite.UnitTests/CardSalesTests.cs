using MiniWebsite.Application.Common;

namespace MiniWebsite.UnitTests;

public class CardSalesTests
{
    [Fact]
    public void Paid_invoice_wins_even_when_a_later_invoice_is_unpaid()
    {
        var rows = new[]
        {
            new InvoiceSaleRow(4, 10, "Pending", null, 100m),
            new InvoiceSaleRow(4, 11, "Success", new DateTime(2026, 1, 2), 250m),
            new InvoiceSaleRow(4, 12, "Created", null, 999m),
        };

        var sale = CardSales.FromRows(rows)[4];

        Assert.Equal("Success", sale.Status);
        Assert.Equal(new DateTime(2026, 1, 2), sale.PaidOn);
        Assert.Equal(250m, sale.Amount);
    }

    [Fact]
    public void Newer_paid_date_wins_and_id_breaks_a_tie()
    {
        var rows = new[]
        {
            new InvoiceSaleRow(1, 3, "Paid", new DateTime(2026, 3, 1), 10m),
            new InvoiceSaleRow(1, 8, "paid", new DateTime(2026, 4, 1), 20m),
            new InvoiceSaleRow(1, 9, "SUCCESS", new DateTime(2026, 4, 1), 30m),
        };

        var sale = CardSales.FromRows(rows)[1];

        Assert.Equal("SUCCESS", sale.Status);
        Assert.Equal(30m, sale.Amount);
    }

    [Fact]
    public void Unpaid_card_keeps_the_latest_invoice()
    {
        var rows = new[]
        {
            new InvoiceSaleRow(7, 1, "Pending", null, 10m),
            new InvoiceSaleRow(7, 4, "Failed", null, 40m),
        };

        var sale = CardSales.FromRows(rows)[7];

        Assert.Equal("Failed", sale.Status);
        Assert.Equal(40m, sale.Amount);
        Assert.False(sale.Paid);
    }

    [Theory]
    [InlineData("Success", true)]
    [InlineData("Paid", true)]
    [InlineData("success", false)]
    [InlineData("PAID", false)]
    [InlineData("Pending", false)]
    public void Exact_paid_words_stay_case_sensitive(string status, bool paid)
    {
        Assert.Equal(paid, CardSales.ExactPaid(status));
    }
}
