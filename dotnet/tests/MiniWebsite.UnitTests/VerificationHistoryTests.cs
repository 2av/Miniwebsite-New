using MiniWebsite.Application.Portal;
using MiniWebsite.Domain.Entities;

namespace MiniWebsite.UnitTests;

public class VerificationHistoryTests
{
    [Fact]
    public void User_comment_keeps_the_optional_attachment()
    {
        var item = VerificationHistory.Map(
            new VerificationReviewEvent
            {
                Kind = "comment",
                Comment = "Please check the attached GST copy.",
                ActorName = "Rahul Sharma",
                AttachmentPath = "SBU123/verification/comment.pdf",
                AttachmentName = "gst.pdf",
                CreatedAt = new DateTime(2026, 12, 21, 10, 45, 0),
            },
            path => "https://files.example/" + path);

        Assert.Equal("Comment", item.Label);
        Assert.False(item.FromAdmin);
        Assert.Equal("Please check the attached GST copy.", item.Comment);
        Assert.Equal("https://files.example/SBU123/verification/comment.pdf", item.AttachmentUrl);
        Assert.Equal("gst.pdf", item.AttachmentName);
    }
}
