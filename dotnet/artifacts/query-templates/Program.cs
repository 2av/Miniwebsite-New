using MySqlConnector;
using System.Text.Json;

var cfgPath = @"D:\Work\Miniwebsite-New\dotnet\src\MiniWebsite.Api\appsettings.Development.json";
using var doc = JsonDocument.Parse(File.ReadAllText(cfgPath));
var cs = doc.RootElement.GetProperty("ConnectionStrings").GetProperty("Default").GetString()
    ?? throw new InvalidOperationException("No connection string.");

await using var conn = new MySqlConnection(cs);
await conn.OpenAsync();
await using var cmd = conn.CreateCommand();
cmd.CommandText = """
SELECT i.Id, i.InvoiceNumber, i.PaymentStatus, i.PaymentType, i.UserId, i.UserEmail, i.BillingEmail
FROM invoices i
ORDER BY i.Id DESC
LIMIT 8
""";
await using var reader = await cmd.ExecuteReaderAsync();
while (await reader.ReadAsync())
{
    Console.WriteLine(string.Join(" | ",
        reader.GetInt32(0),
        reader.IsDBNull(1) ? "" : reader.GetString(1),
        reader.IsDBNull(2) ? "" : reader.GetString(2),
        reader.IsDBNull(3) ? "" : reader.GetString(3),
        reader.IsDBNull(4) ? "" : reader.GetInt32(4).ToString(),
        reader.IsDBNull(5) ? "" : reader.GetString(5),
        reader.IsDBNull(6) ? "" : reader.GetString(6)));
}
