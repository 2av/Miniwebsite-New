using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using MiniWebsite.Domain.Entities;

namespace MiniWebsite.Infrastructure.Persistence.Configurations;

public class VerificationReviewEventConfiguration : IEntityTypeConfiguration<VerificationReviewEvent>
{
    public void Configure(EntityTypeBuilder<VerificationReviewEvent> builder)
    {
        builder.ToTable("verification_review_events");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Kind).HasMaxLength(20).IsRequired();
        builder.Property(x => x.Comment).HasMaxLength(2000);
        builder.Property(x => x.ActorEmail).HasMaxLength(255);
        builder.Property(x => x.ActorName).HasMaxLength(150);
        builder.Property(x => x.AttachmentPath).HasMaxLength(500);
        builder.Property(x => x.AttachmentName).HasMaxLength(255);
        builder.HasIndex(x => x.UserId);
        builder.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
    }
}
