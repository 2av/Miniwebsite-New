using System.Linq.Expressions;

namespace MiniWebsite.Application.Persistence;

/// <summary>
/// Executes the query shapes the application already uses. The implementation lives in Infrastructure.
/// </summary>
public interface IAppQueryProvider : IQueryProvider
{
    IQueryable<T> AsNoTracking<T>(IQueryable<T> source) where T : class;
    IQueryable<T> IgnoreQueryFilters<T>(IQueryable<T> source) where T : class;
    IQueryable<T> Include<T, TProperty>(IQueryable<T> source, Expression<Func<T, TProperty>> navigationPropertyPath) where T : class;

    Task<List<T>> ToListAsync<T>(IQueryable<T> source, CancellationToken cancellationToken);
    Task<T?> FirstOrDefaultAsync<T>(IQueryable<T> source, CancellationToken cancellationToken);
    Task<T?> FirstOrDefaultAsync<T>(IQueryable<T> source, Expression<Func<T, bool>> predicate, CancellationToken cancellationToken);
    Task<T> FirstAsync<T>(IQueryable<T> source, CancellationToken cancellationToken);
    Task<T> FirstAsync<T>(IQueryable<T> source, Expression<Func<T, bool>> predicate, CancellationToken cancellationToken);
    Task<bool> AnyAsync<T>(IQueryable<T> source, CancellationToken cancellationToken);
    Task<bool> AnyAsync<T>(IQueryable<T> source, Expression<Func<T, bool>> predicate, CancellationToken cancellationToken);
    Task<int> CountAsync<T>(IQueryable<T> source, CancellationToken cancellationToken);
    Task<int> CountAsync<T>(IQueryable<T> source, Expression<Func<T, bool>> predicate, CancellationToken cancellationToken);
    Task<Dictionary<TKey, T>> ToDictionaryAsync<T, TKey>(IQueryable<T> source, Func<T, TKey> keySelector, CancellationToken cancellationToken) where TKey : notnull;
    Task<Dictionary<TKey, TElement>> ToDictionaryAsync<T, TKey, TElement>(IQueryable<T> source, Func<T, TKey> keySelector, Func<T, TElement> elementSelector, CancellationToken cancellationToken) where TKey : notnull;
    Task<decimal?> SumAsync(IQueryable<decimal?> source, CancellationToken cancellationToken);
    Task<decimal?> SumAsync<T>(IQueryable<T> source, Expression<Func<T, decimal?>> selector, CancellationToken cancellationToken);
    Task<long?> SumAsync<T>(IQueryable<T> source, Expression<Func<T, long?>> selector, CancellationToken cancellationToken);
    Task<T?> MaxAsync<T>(IQueryable<T> source, CancellationToken cancellationToken);
    Task<TResult?> MaxAsync<T, TResult>(IQueryable<T> source, Expression<Func<T, TResult>> selector, CancellationToken cancellationToken);
}
