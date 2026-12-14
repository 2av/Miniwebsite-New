using MiniWebsite.Application.Common.Interfaces;
using MiniWebsite.Application.Persistence;
using MiniWebsite.Infrastructure.Persistence;

namespace MiniWebsite.UnitTests;

public class EntityQueryBoundaryTests
{
    [Fact]
    public void Application_does_not_reference_entity_framework()
    {
        var names = typeof(IApplicationDbContext).Assembly.GetReferencedAssemblies().Select(a => a.Name);
        Assert.DoesNotContain(names, name =>
            name != null && name.StartsWith("Microsoft.EntityFrameworkCore", StringComparison.Ordinal));
    }

    [Fact]
    public void Context_exposes_entity_sets_instead_of_database_sets()
    {
        var props = typeof(IApplicationDbContext).GetProperties();
        Assert.NotEmpty(props);
        Assert.All(props, prop =>
            Assert.Equal(typeof(IEntitySet<>), prop.PropertyType.GetGenericTypeDefinition()));
    }

    [Fact]
    public async Task Wrapper_keeps_filters_tracking_include_and_nested_any()
    {
        await using var db = await QueryProbeContext.CreateAsync();
        var queries = new AppQueryProvider(db);
        var parents = queries.Set<ProbeParent>();
        var children = queries.Set<ProbeChild>();

        var live = new ProbeParent { Name = "live" };
        var gone = new ProbeParent { Name = "gone", IsDeleted = true };
        parents.Add(live);
        parents.Add(gone);
        await db.SaveChangesAsync();

        var kept = new ProbeChild { ParentId = live.Id, Label = "kept" };
        var extra = new ProbeChild { ParentId = live.Id, Label = "drop" };
        children.Add(kept);
        children.AddRange(new[] { extra });
        await db.SaveChangesAsync();
        children.Remove(extra);
        await db.SaveChangesAsync();

        var visible = await parents.AsNoTracking().ToListAsync();
        Assert.Equal(new[] { "live" }, visible.Select(p => p.Name).ToArray());

        var ordered = await parents.AsNoTracking()
            .OrderByDescending(p => p.Name)
            .ThenByDescending(p => p.Id)
            .Select(p => p.Name)
            .ToListAsync();
        Assert.Equal(new[] { "live" }, ordered);

        var all = await parents.IgnoreQueryFilters().AsNoTracking().ToListAsync();
        Assert.Equal(2, all.Count);

        var loaded = await parents.AsNoTracking().Include(p => p.Children).FirstOrDefaultAsync(p => p.Name == "live");
        Assert.NotNull(loaded);
        Assert.Equal("Detached", db.Entry(loaded).State.ToString());
        Assert.Equal(new[] { "kept" }, loaded.Children.Select(c => c.Label).ToArray());

        var matched = await parents.Where(p => children.Any(c => c.ParentId == p.Id && c.Label == "kept")).ToListAsync();
        Assert.Equal(new[] { live.Id }, matched.Select(p => p.Id).ToArray());

        Assert.Equal(1, await parents.CountAsync(p => p.Name == "live"));
        Assert.Equal(kept.Id, (await children.Select(c => (int?)c.Id).MaxAsync()) ?? 0);
        Assert.Equal((long)kept.Id, (await children.SumAsync(c => (long?)c.Id)) ?? 0);
        Assert.Equal((decimal)kept.Id, (await children.Select(c => (decimal?)c.Id).SumAsync()) ?? 0);

        var names = await parents.AsNoTracking().ToDictionaryAsync(p => p.Id, p => p.Name);
        Assert.Equal("live", names[live.Id]);
    }
}
