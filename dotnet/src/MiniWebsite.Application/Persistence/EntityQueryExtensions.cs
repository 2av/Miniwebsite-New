using System.Linq.Expressions;

namespace MiniWebsite.Application.Persistence;

public static class EntityQueryExtensions
{
    public static IQueryable<T> AsNoTracking<T>(this IQueryable<T> source) where T : class
        => Provider(source).AsNoTracking(source);

    public static IQueryable<T> IgnoreQueryFilters<T>(this IQueryable<T> source) where T : class
        => Provider(source).IgnoreQueryFilters(source);

    public static IQueryable<T> Include<T, TProperty>(
        this IQueryable<T> source,
        Expression<Func<T, TProperty>> navigationPropertyPath)
        where T : class
        => Provider(source).Include(source, navigationPropertyPath);

    public static Task<List<T>> ToListAsync<T>(this IQueryable<T> source, CancellationToken cancellationToken = default)
        => Provider(source).ToListAsync(source, cancellationToken);

    public static Task<T?> FirstOrDefaultAsync<T>(this IQueryable<T> source, CancellationToken cancellationToken = default)
        => Provider(source).FirstOrDefaultAsync(source, cancellationToken);

    public static Task<T?> FirstOrDefaultAsync<T>(
        this IQueryable<T> source,
        Expression<Func<T, bool>> predicate,
        CancellationToken cancellationToken = default)
        => Provider(source).FirstOrDefaultAsync(source, predicate, cancellationToken);

    public static Task<T> FirstAsync<T>(this IQueryable<T> source, CancellationToken cancellationToken = default)
        => Provider(source).FirstAsync(source, cancellationToken);

    public static Task<T> FirstAsync<T>(
        this IQueryable<T> source,
        Expression<Func<T, bool>> predicate,
        CancellationToken cancellationToken = default)
        => Provider(source).FirstAsync(source, predicate, cancellationToken);

    public static Task<bool> AnyAsync<T>(this IQueryable<T> source, CancellationToken cancellationToken = default)
        => Provider(source).AnyAsync(source, cancellationToken);

    public static Task<bool> AnyAsync<T>(
        this IQueryable<T> source,
        Expression<Func<T, bool>> predicate,
        CancellationToken cancellationToken = default)
        => Provider(source).AnyAsync(source, predicate, cancellationToken);

    public static Task<int> CountAsync<T>(this IQueryable<T> source, CancellationToken cancellationToken = default)
        => Provider(source).CountAsync(source, cancellationToken);

    public static Task<int> CountAsync<T>(
        this IQueryable<T> source,
        Expression<Func<T, bool>> predicate,
        CancellationToken cancellationToken = default)
        => Provider(source).CountAsync(source, predicate, cancellationToken);

    public static Task<Dictionary<TKey, T>> ToDictionaryAsync<T, TKey>(
        this IQueryable<T> source,
        Func<T, TKey> keySelector,
        CancellationToken cancellationToken = default)
        where TKey : notnull
        => Provider(source).ToDictionaryAsync(source, keySelector, cancellationToken);

    public static Task<Dictionary<TKey, TElement>> ToDictionaryAsync<T, TKey, TElement>(
        this IQueryable<T> source,
        Func<T, TKey> keySelector,
        Func<T, TElement> elementSelector,
        CancellationToken cancellationToken = default)
        where TKey : notnull
        => Provider(source).ToDictionaryAsync(source, keySelector, elementSelector, cancellationToken);

    public static Task<decimal?> SumAsync(this IQueryable<decimal?> source, CancellationToken cancellationToken = default)
        => Provider(source).SumAsync(source, cancellationToken);

    public static Task<decimal?> SumAsync<T>(
        this IQueryable<T> source,
        Expression<Func<T, decimal?>> selector,
        CancellationToken cancellationToken = default)
        => Provider(source).SumAsync(source, selector, cancellationToken);

    public static Task<long?> SumAsync<T>(
        this IQueryable<T> source,
        Expression<Func<T, long?>> selector,
        CancellationToken cancellationToken = default)
        => Provider(source).SumAsync(source, selector, cancellationToken);

    public static Task<T?> MaxAsync<T>(this IQueryable<T> source, CancellationToken cancellationToken = default)
        => Provider(source).MaxAsync(source, cancellationToken);

    public static Task<TResult?> MaxAsync<T, TResult>(
        this IQueryable<T> source,
        Expression<Func<T, TResult>> selector,
        CancellationToken cancellationToken = default)
        => Provider(source).MaxAsync(source, selector, cancellationToken);

    private static IAppQueryProvider Provider<T>(IQueryable<T> source)
    {
        if (source.Provider is IAppQueryProvider provider)
            return provider;
        throw new InvalidOperationException("This query is not backed by the application database.");
    }
}
