using MiniWebsite.Application.Admin.ManageFaqs.Dtos;
using MiniWebsite.Domain.Entities;

namespace MiniWebsite.Application.Admin.ManageFaqs;

public interface IFaqStore
{
    Task<FaqListPage> ListAsync(ManageFaqsQuery query, CancellationToken ct = default);
    Task<Faq?> FindReadOnlyAsync(int id, CancellationToken ct = default);
    Task<Faq?> FindAsync(int id, CancellationToken ct = default);
    void Add(Faq entity);
    void Remove(Faq entity);
    Task SaveAsync(CancellationToken ct = default);
}

public sealed record FaqListPage(IReadOnlyList<Faq> Rows, int Total);
