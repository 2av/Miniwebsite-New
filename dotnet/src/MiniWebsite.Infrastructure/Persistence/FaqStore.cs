using Microsoft.EntityFrameworkCore;
using MiniWebsite.Application.Admin.ManageFaqs;
using MiniWebsite.Application.Admin.ManageFaqs.Dtos;
using MiniWebsite.Domain.Entities;

namespace MiniWebsite.Infrastructure.Persistence;

public class FaqStore : IFaqStore
{
    private readonly ApplicationDbContext _db;

    public FaqStore(ApplicationDbContext db) => _db = db;

    public async Task<FaqListPage> ListAsync(ManageFaqsQuery query, CancellationToken ct = default)
    {
        var q = PageQuery(_db.Faqs.AsNoTracking(), query);
        var total = await q.CountAsync(ct);
        var rows = await q
            .Skip((query.Page - 1) * query.PageSize)
            .Take(query.PageSize)
            .ToListAsync(ct);
        return new FaqListPage(rows, total);
    }

    public Task<Faq?> FindReadOnlyAsync(int id, CancellationToken ct = default) =>
        _db.Faqs.AsNoTracking().FirstOrDefaultAsync(f => f.Id == id, ct);

    public Task<Faq?> FindAsync(int id, CancellationToken ct = default) =>
        _db.Faqs.FirstOrDefaultAsync(f => f.Id == id, ct);

    public void Add(Faq entity) => _db.Faqs.Add(entity);

    public void Remove(Faq entity) => _db.Faqs.Remove(entity);

    public Task SaveAsync(CancellationToken ct = default) => _db.SaveChangesAsync(ct);

    internal static IQueryable<Faq> PageQuery(IQueryable<Faq> faqs, ManageFaqsQuery query) =>
        ApplyFilters(faqs, query)
            .OrderBy(f => f.PageType)
            .ThenBy(f => f.SortOrder)
            .ThenBy(f => f.Id);

    private static IQueryable<Faq> ApplyFilters(IQueryable<Faq> q, ManageFaqsQuery query)
    {
        var pageType = NormalizeFilter(query.PageType);
        var status = NormalizeFilter(query.Status);
        if (pageType != null)
            q = q.Where(f => f.PageType == pageType);
        if (status != null)
            q = q.Where(f => f.Status == status);

        if (!string.IsNullOrWhiteSpace(query.Search))
        {
            var s = query.Search.Trim().ToLower();
            q = q.Where(f =>
                f.Question.ToLower().Contains(s)
                || f.Answer.ToLower().Contains(s));
        }

        return q;
    }

    private static string? NormalizeFilter(string? value) =>
        string.IsNullOrWhiteSpace(value) || value.Equals("all", StringComparison.OrdinalIgnoreCase)
            ? null
            : value.Trim();
}
