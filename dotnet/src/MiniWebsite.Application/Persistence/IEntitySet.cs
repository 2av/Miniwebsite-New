namespace MiniWebsite.Application.Persistence;

/// <summary>
/// A table the application can query and change. Infrastructure binds this to the database.
/// </summary>
public interface IEntitySet<T> : IQueryable<T>
    where T : class
{
    void Add(T entity);
    void AddRange(IEnumerable<T> entities);
    void Remove(T entity);
    void RemoveRange(IEnumerable<T> entities);
}
