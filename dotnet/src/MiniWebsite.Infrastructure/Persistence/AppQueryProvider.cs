using System.Collections;
using System.Linq.Expressions;
using System.Runtime.CompilerServices;
using Microsoft.EntityFrameworkCore;
using MiniWebsite.Application.Persistence;

[assembly: InternalsVisibleTo("MiniWebsite.UnitTests")]

namespace MiniWebsite.Infrastructure.Persistence;

internal sealed class AppQueryProvider : IAppQueryProvider
{
    private readonly DbContext _db;
    private readonly Dictionary<Type, object> _sets = new();
    private IQueryProvider? _ef;

    public AppQueryProvider(DbContext db) => _db = db;

    public IEntitySet<T> Set<T>() where T : class
    {
        if (_sets.TryGetValue(typeof(T), out var existing))
            return (IEntitySet<T>)existing;

        var set = _db.Set<T>();
        _ef ??= ((IQueryable)set).Provider;
        var wrapped = new AppEntitySet<T>(set, this);
        _sets[typeof(T)] = wrapped;
        return wrapped;
    }

    public IQueryable<TElement> CreateQuery<TElement>(Expression expression)
        => new AppQueryable<TElement>(Ef.CreateQuery<TElement>(Normalize(expression)), this);

    public IQueryable CreateQuery(Expression expression)
    {
        var elementType = expression.Type.GenericTypeArguments[0];
        var method = typeof(AppQueryProvider)
            .GetMethods()
            .Single(m => m.Name == nameof(CreateQuery) && m.IsGenericMethodDefinition);
        return (IQueryable)method.MakeGenericMethod(elementType).Invoke(this, new object[] { expression })!;
    }

    public object? Execute(Expression expression) => Ef.Execute(Normalize(expression));

    public TResult Execute<TResult>(Expression expression) => Ef.Execute<TResult>(Normalize(expression));

    public IQueryable<T> AsNoTracking<T>(IQueryable<T> source) where T : class
        => Wrap(EntityFrameworkQueryableExtensions.AsNoTracking(Ready(source)));

    public IQueryable<T> IgnoreQueryFilters<T>(IQueryable<T> source) where T : class
        => Wrap(EntityFrameworkQueryableExtensions.IgnoreQueryFilters(Ready(source)));

    public IQueryable<T> Include<T, TProperty>(IQueryable<T> source, Expression<Func<T, TProperty>> navigationPropertyPath)
        where T : class
        => Wrap(EntityFrameworkQueryableExtensions.Include(Ready(source), navigationPropertyPath));

    public Task<List<T>> ToListAsync<T>(IQueryable<T> source, CancellationToken cancellationToken)
        => EntityFrameworkQueryableExtensions.ToListAsync(Ready(source), cancellationToken);

    public Task<T?> FirstOrDefaultAsync<T>(IQueryable<T> source, CancellationToken cancellationToken)
        => EntityFrameworkQueryableExtensions.FirstOrDefaultAsync(Ready(source), cancellationToken);

    public Task<T?> FirstOrDefaultAsync<T>(IQueryable<T> source, Expression<Func<T, bool>> predicate, CancellationToken cancellationToken)
        => EntityFrameworkQueryableExtensions.FirstOrDefaultAsync(Ready(source), predicate, cancellationToken);

    public Task<T> FirstAsync<T>(IQueryable<T> source, CancellationToken cancellationToken)
        => EntityFrameworkQueryableExtensions.FirstAsync(Ready(source), cancellationToken);

    public Task<T> FirstAsync<T>(IQueryable<T> source, Expression<Func<T, bool>> predicate, CancellationToken cancellationToken)
        => EntityFrameworkQueryableExtensions.FirstAsync(Ready(source), predicate, cancellationToken);

    public Task<bool> AnyAsync<T>(IQueryable<T> source, CancellationToken cancellationToken)
        => EntityFrameworkQueryableExtensions.AnyAsync(Ready(source), cancellationToken);

    public Task<bool> AnyAsync<T>(IQueryable<T> source, Expression<Func<T, bool>> predicate, CancellationToken cancellationToken)
        => EntityFrameworkQueryableExtensions.AnyAsync(Ready(source), predicate, cancellationToken);

    public Task<int> CountAsync<T>(IQueryable<T> source, CancellationToken cancellationToken)
        => EntityFrameworkQueryableExtensions.CountAsync(Ready(source), cancellationToken);

    public Task<int> CountAsync<T>(IQueryable<T> source, Expression<Func<T, bool>> predicate, CancellationToken cancellationToken)
        => EntityFrameworkQueryableExtensions.CountAsync(Ready(source), predicate, cancellationToken);

    public Task<Dictionary<TKey, T>> ToDictionaryAsync<T, TKey>(IQueryable<T> source, Func<T, TKey> keySelector, CancellationToken cancellationToken)
        where TKey : notnull
        => EntityFrameworkQueryableExtensions.ToDictionaryAsync(Ready(source), keySelector, cancellationToken);

    public Task<Dictionary<TKey, TElement>> ToDictionaryAsync<T, TKey, TElement>(
        IQueryable<T> source,
        Func<T, TKey> keySelector,
        Func<T, TElement> elementSelector,
        CancellationToken cancellationToken)
        where TKey : notnull
        => EntityFrameworkQueryableExtensions.ToDictionaryAsync(Ready(source), keySelector, elementSelector, cancellationToken);

    public Task<decimal?> SumAsync(IQueryable<decimal?> source, CancellationToken cancellationToken)
        => EntityFrameworkQueryableExtensions.SumAsync(Ready(source), cancellationToken);

    public Task<decimal?> SumAsync<T>(IQueryable<T> source, Expression<Func<T, decimal?>> selector, CancellationToken cancellationToken)
        => EntityFrameworkQueryableExtensions.SumAsync(Ready(source), selector, cancellationToken);

    public Task<long?> SumAsync<T>(IQueryable<T> source, Expression<Func<T, long?>> selector, CancellationToken cancellationToken)
        => EntityFrameworkQueryableExtensions.SumAsync(Ready(source), selector, cancellationToken);

    public Task<T?> MaxAsync<T>(IQueryable<T> source, CancellationToken cancellationToken)
        => EntityFrameworkQueryableExtensions.MaxAsync(Ready(source), cancellationToken)!;

    public Task<TResult?> MaxAsync<T, TResult>(IQueryable<T> source, Expression<Func<T, TResult>> selector, CancellationToken cancellationToken)
        => EntityFrameworkQueryableExtensions.MaxAsync(Ready(source), selector, cancellationToken)!;

    private IQueryProvider Ef => _ef ?? throw new InvalidOperationException("Query provider is not ready.");

    private IQueryable<T> Wrap<T>(IQueryable<T> inner) => new AppQueryable<T>(inner, this);

    private IQueryable<T> Ready<T>(IQueryable<T> source)
    {
        if (source is not AppQueryable<T> app)
            throw new InvalidOperationException("This query is not backed by the application database.");

        var normalized = Normalize(app.InnerQuery.Expression);
        return ReferenceEquals(normalized, app.InnerQuery.Expression)
            ? app.InnerQuery
            : Ef.CreateQuery<T>(normalized);
    }

    private static Expression Normalize(Expression expression) => new RootRewriter().Visit(expression);

    private sealed class RootRewriter : ExpressionVisitor
    {
        protected override Expression VisitConstant(ConstantExpression node)
        {
            if (node.Value is AppQueryRoot root)
                return Visit(root.InnerExpression);
            return base.VisitConstant(node);
        }
    }
}

internal abstract class AppQueryRoot
{
    public abstract IQueryable Inner { get; }
    public abstract Expression InnerExpression { get; }
}

/// <summary>
/// <see cref="IOrderedQueryable{T}"/> is required because <c>OrderBy</c> and <c>ThenBy</c> cast the provider result to it.
/// </summary>
internal class AppQueryable<T> : AppQueryRoot, IOrderedQueryable<T>
{
    public AppQueryable(IQueryable<T> inner, AppQueryProvider provider)
    {
        InnerQuery = inner;
        Provider = provider;
    }

    public IQueryable<T> InnerQuery { get; }
    public override IQueryable Inner => InnerQuery;
    public override Expression InnerExpression => InnerQuery.Expression;
    public Type ElementType => typeof(T);
    public Expression Expression => InnerQuery.Expression;
    public IQueryProvider Provider { get; }

    public IEnumerator<T> GetEnumerator() => InnerQuery.GetEnumerator();
    IEnumerator IEnumerable.GetEnumerator() => GetEnumerator();
}

internal sealed class AppEntitySet<T> : AppQueryable<T>, IEntitySet<T>
    where T : class
{
    private readonly DbSet<T> _set;

    public AppEntitySet(DbSet<T> set, AppQueryProvider provider) : base(set, provider) => _set = set;

    public void Add(T entity) => _set.Add(entity);
    public void AddRange(IEnumerable<T> entities) => _set.AddRange(entities);
    public void Remove(T entity) => _set.Remove(entity);
    public void RemoveRange(IEnumerable<T> entities) => _set.RemoveRange(entities);
}
