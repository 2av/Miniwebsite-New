using MiniWebsite.Application.Persistence;
using MiniWebsite.Domain.Entities;

namespace MiniWebsite.Application.Common.Interfaces;

public interface IApplicationDbContext
{
    IEntitySet<User> Users { get; }
    IEntitySet<RefreshToken> RefreshTokens { get; }
    IEntitySet<PasswordResetToken> PasswordResetTokens { get; }
    IEntitySet<RegistrationPending> RegistrationPendings { get; }
    IEntitySet<AccountInvite> AccountInvites { get; }
    IEntitySet<FieldSalesDeal> FieldSalesDeals { get; }
    IEntitySet<ReferralEarning> ReferralEarnings { get; }
    IEntitySet<ReferralOffer> ReferralOffers { get; }
    IEntitySet<ReferralPayment> ReferralPayments { get; }
    IEntitySet<PayoutStatusEvent> PayoutStatusEvents { get; }
    IEntitySet<Coupon> Coupons { get; }
    IEntitySet<DealCustomerMapping> DealCustomerMappings { get; }
    IEntitySet<Card> Cards { get; }
    IEntitySet<CardSlugHistory> CardSlugHistories { get; }
    IEntitySet<CardProduct> CardProducts { get; }
    IEntitySet<CardService> CardServices { get; }
    IEntitySet<CardGalleryImage> CardGallery { get; }
    IEntitySet<CardOffer> CardOffers { get; }
    IEntitySet<CardAppointment> CardAppointments { get; }
    IEntitySet<CardVideo> CardVideos { get; }
    IEntitySet<PricingPlan> PricingPlans { get; }
    IEntitySet<PlanCommission> PlanCommissions { get; }
    IEntitySet<JoiningDeal> JoiningDeals { get; }
    IEntitySet<UserJoiningDeal> UserJoiningDeals { get; }
    IEntitySet<Order> Orders { get; }
    IEntitySet<Invoice> Invoices { get; }
    IEntitySet<Customer> Customers { get; }
    IEntitySet<CustomerFollowup> CustomerFollowups { get; }
    IEntitySet<ContentPage> ContentPages { get; }
    IEntitySet<Faq> Faqs { get; }
    IEntitySet<DocSection> DocSections { get; }
    IEntitySet<DocPage> DocPages { get; }
    IEntitySet<DocMedia> DocMedia { get; }
    IEntitySet<ThemeCatalog> ThemeCatalog { get; }
    IEntitySet<CardView> CardViews { get; }
    IEntitySet<EmailLog> EmailLogs { get; }
    IEntitySet<EmailTemplate> EmailTemplates { get; }
    IEntitySet<Notification> Notifications { get; }
    IEntitySet<KitFolder> KitFolders { get; }
    IEntitySet<KitItem> KitItems { get; }
    IEntitySet<Role> Roles { get; }
    IEntitySet<ProductCategory> ProductCategories { get; }
    IEntitySet<UserCustomCategory> UserCustomCategories { get; }
    IEntitySet<UserBankDetails> UserBankDetails { get; }
    IEntitySet<FranchiseVerification> FranchiseVerifications { get; }
    IEntitySet<VerificationReviewEvent> VerificationReviewEvents { get; }
    IEntitySet<UploadedFile> UploadedFiles { get; }
    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);
}
