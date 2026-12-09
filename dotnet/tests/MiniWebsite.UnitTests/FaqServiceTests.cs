using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using MiniWebsite.Application.Admin.ManageFaqs;
using MiniWebsite.Application.Admin.ManageFaqs.Dtos;
using MiniWebsite.Domain.Entities;
using MiniWebsite.Infrastructure.Persistence;
using MiniWebsite.Infrastructure.Persistence.Configurations;

namespace MiniWebsite.UnitTests;

public class FaqServiceTests
{
    [Fact]
    public async Task Service_saves_an_active_faq_and_lists_it_from_sqlite()
    {
        await using var store = await SqliteFaqStore.CreateAsync();
        var service = new AdminManageFaqsService(store);

        var created = await service.CreateAsync(new UpsertFaqRequest("home", "  What is ShareBizz? ", "<b>A card</b>", 1, null));
        Assert.True(created.Success);
        Assert.Equal("FAQ added successfully!", created.Message);
        Assert.Equal("active", created.Data!.Status);
        Assert.Equal("ok", created.Data.StatusTone);
        Assert.Equal("A card", created.Data.AnswerPreview);
        Assert.Equal("What is ShareBizz?", created.Data.Question);

        var invalid = await service.CreateAsync(new UpsertFaqRequest("nope", "Q", "A", 1, null));
        Assert.False(invalid.Success);
        Assert.Equal("Invalid page type", invalid.Message);

        var page = await service.ListAsync(new ManageFaqsQuery { Search = " sharebizz ", Page = 0, PageSize = 0 });
        Assert.True(page.Success);
        Assert.Equal(1, page.Data!.Page);
        Assert.Equal(10, page.Data.PageSize);
        Assert.Equal(1, page.Data.TotalCount);
        Assert.Equal(created.Data.Id, page.Data.Faqs[0].Id);

        var missing = await service.DeleteAsync(created.Data.Id + 50);
        Assert.False(missing.Success);
        Assert.Equal("FAQ not found", missing.Message);
    }

    private sealed class FaqQueryContext : DbContext
    {
        public FaqQueryContext(DbContextOptions<FaqQueryContext> options) : base(options) { }

        public DbSet<Faq> Faqs => Set<Faq>();

        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            new CrmContentConfigurations().Configure(modelBuilder.Entity<Faq>());
        }
    }

    private sealed class SqliteFaqStore : IFaqStore, IAsyncDisposable
    {
        private readonly SqliteConnection _connection;
        private readonly FaqQueryContext _db;

        private SqliteFaqStore(SqliteConnection connection, FaqQueryContext db)
        {
            _connection = connection;
            _db = db;
        }

        public static async Task<SqliteFaqStore> CreateAsync()
        {
            var connection = new SqliteConnection("Data Source=:memory:");
            await connection.OpenAsync();
            var options = new DbContextOptionsBuilder<FaqQueryContext>().UseSqlite(connection).Options;
            var db = new FaqQueryContext(options);
            await db.Database.EnsureCreatedAsync();
            return new SqliteFaqStore(connection, db);
        }

        public async Task<FaqListPage> ListAsync(ManageFaqsQuery query, CancellationToken ct = default)
        {
            var rows = FaqStore.PageQuery(_db.Faqs.AsNoTracking(), query);
            var total = await rows.CountAsync(ct);
            var page = await rows.Skip((query.Page - 1) * query.PageSize).Take(query.PageSize).ToListAsync(ct);
            return new FaqListPage(page, total);
        }

        public Task<Faq?> FindReadOnlyAsync(int id, CancellationToken ct = default) =>
            _db.Faqs.AsNoTracking().FirstOrDefaultAsync(f => f.Id == id, ct);

        public Task<Faq?> FindAsync(int id, CancellationToken ct = default) =>
            _db.Faqs.FirstOrDefaultAsync(f => f.Id == id, ct);

        public void Add(Faq entity) => _db.Faqs.Add(entity);

        public void Remove(Faq entity) => _db.Faqs.Remove(entity);

        public Task SaveAsync(CancellationToken ct = default) => _db.SaveChangesAsync(ct);

        public async ValueTask DisposeAsync()
        {
            await _db.DisposeAsync();
            await _connection.DisposeAsync();
        }
    }
}
