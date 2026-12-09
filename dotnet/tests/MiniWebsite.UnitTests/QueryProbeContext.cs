using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

namespace MiniWebsite.UnitTests;

internal sealed class QueryProbeContext : DbContext
{
    private readonly SqliteConnection _connection;

    public QueryProbeContext(DbContextOptions<QueryProbeContext> options, SqliteConnection connection) : base(options)
        => _connection = connection;

    public DbSet<ProbeParent> Parents => Set<ProbeParent>();
    public DbSet<ProbeChild> Children => Set<ProbeChild>();

    public static async Task<QueryProbeContext> CreateAsync()
    {
        var connection = new SqliteConnection("Data Source=:memory:");
        await connection.OpenAsync();
        var options = new DbContextOptionsBuilder<QueryProbeContext>().UseSqlite(connection).Options;
        var db = new QueryProbeContext(options, connection);
        await db.Database.EnsureCreatedAsync();
        return db;
    }

    public override async ValueTask DisposeAsync()
    {
        await base.DisposeAsync();
        await _connection.DisposeAsync();
    }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<ProbeParent>().HasQueryFilter(p => !p.IsDeleted);
        modelBuilder.Entity<ProbeParent>()
            .HasMany(p => p.Children)
            .WithOne(c => c.Parent)
            .HasForeignKey(c => c.ParentId);
    }
}

internal sealed class ProbeParent
{
    public int Id { get; set; }
    public string Name { get; set; } = "";
    public bool IsDeleted { get; set; }
    public List<ProbeChild> Children { get; set; } = new();
}

internal sealed class ProbeChild
{
    public int Id { get; set; }
    public int ParentId { get; set; }
    public string Label { get; set; } = "";
    public ProbeParent? Parent { get; set; }
}
