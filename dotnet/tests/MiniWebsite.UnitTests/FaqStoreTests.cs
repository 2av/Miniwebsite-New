using MiniWebsite.Application.Admin.ManageFaqs.Dtos;
using MiniWebsite.Domain.Entities;
using MiniWebsite.Infrastructure.Persistence;

namespace MiniWebsite.UnitTests;

public class FaqStoreTests
{
    [Fact]
    public void Page_query_filters_and_sorts_the_same_rows()
    {
        var faqs = new[]
        {
            new Faq { Id = 2, PageType = "home", Question = "Alpha", Answer = "One", SortOrder = 2, Status = "active" },
            new Faq { Id = 1, PageType = "home", Question = "Beta", Answer = "Two", SortOrder = 1, Status = "inactive" },
            new Faq { Id = 3, PageType = "franchise", Question = "Gamma", Answer = "See Alpha", SortOrder = 1, Status = "active" },
        }.AsQueryable();

        var home = FaqStore.PageQuery(faqs, new ManageFaqsQuery { PageType = "home", Status = "all" }).Select(f => f.Id).ToList();
        Assert.Equal(new[] { 1, 2 }, home);

        var active = FaqStore.PageQuery(faqs, new ManageFaqsQuery { Status = "active" }).Select(f => f.Id).ToList();
        Assert.Equal(new[] { 3, 2 }, active);

        var search = FaqStore.PageQuery(faqs, new ManageFaqsQuery { Search = "  ALPHA " }).Select(f => f.Id).ToList();
        Assert.Equal(new[] { 3, 2 }, search);
    }
}
