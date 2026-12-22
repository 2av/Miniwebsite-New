using MiniWebsite.Application.Common.Interfaces;
using MiniWebsite.Application.Persistence;
using MiniWebsite.Domain.Entities;

namespace MiniWebsite.Infrastructure.Persistence;

public partial class ApplicationDbContext
{
    private AppQueryProvider? _appQueries;

    private AppQueryProvider AppQueries => _appQueries ??= new AppQueryProvider(this);

    IEntitySet<User> IApplicationDbContext.Users => AppQueries.Set<User>();
    IEntitySet<RefreshToken> IApplicationDbContext.RefreshTokens => AppQueries.Set<RefreshToken>();
    IEntitySet<PasswordResetToken> IApplicationDbContext.PasswordResetTokens => AppQueries.Set<PasswordResetToken>();
    IEntitySet<RegistrationPending> IApplicationDbContext.RegistrationPendings => AppQueries.Set<RegistrationPending>();
    IEntitySet<AccountInvite> IApplicationDbContext.AccountInvites => AppQueries.Set<AccountInvite>();
    IEntitySet<FieldSalesDeal> IApplicationDbContext.FieldSalesDeals => AppQueries.Set<FieldSalesDeal>();
    IEntitySet<ReferralEarning> IApplicationDbContext.ReferralEarnings => AppQueries.Set<ReferralEarning>();
    IEntitySet<ReferralOffer> IApplicationDbContext.ReferralOffers => AppQueries.Set<ReferralOffer>();
    IEntitySet<ReferralPayment> IApplicationDbContext.ReferralPayments => AppQueries.Set<ReferralPayment>();
    IEntitySet<PayoutStatusEvent> IApplicationDbContext.PayoutStatusEvents => AppQueries.Set<PayoutStatusEvent>();
    IEntitySet<Coupon> IApplicationDbContext.Coupons => AppQueries.Set<Coupon>();
    IEntitySet<DealCustomerMapping> IApplicationDbContext.DealCustomerMappings => AppQueries.Set<DealCustomerMapping>();
    IEntitySet<Card> IApplicationDbContext.Cards => AppQueries.Set<Card>();
    IEntitySet<CardSlugHistory> IApplicationDbContext.CardSlugHistories => AppQueries.Set<CardSlugHistory>();
    IEntitySet<CardProduct> IApplicationDbContext.CardProducts => AppQueries.Set<CardProduct>();
    IEntitySet<CardService> IApplicationDbContext.CardServices => AppQueries.Set<CardService>();
    IEntitySet<CardGalleryImage> IApplicationDbContext.CardGallery => AppQueries.Set<CardGalleryImage>();
    IEntitySet<CardOffer> IApplicationDbContext.CardOffers => AppQueries.Set<CardOffer>();
    IEntitySet<CardAppointment> IApplicationDbContext.CardAppointments => AppQueries.Set<CardAppointment>();
    IEntitySet<CardVideo> IApplicationDbContext.CardVideos => AppQueries.Set<CardVideo>();
    IEntitySet<PricingPlan> IApplicationDbContext.PricingPlans => AppQueries.Set<PricingPlan>();
    IEntitySet<PlanCommission> IApplicationDbContext.PlanCommissions => AppQueries.Set<PlanCommission>();
    IEntitySet<JoiningDeal> IApplicationDbContext.JoiningDeals => AppQueries.Set<JoiningDeal>();
    IEntitySet<UserJoiningDeal> IApplicationDbContext.UserJoiningDeals => AppQueries.Set<UserJoiningDeal>();
    IEntitySet<Order> IApplicationDbContext.Orders => AppQueries.Set<Order>();
    IEntitySet<Invoice> IApplicationDbContext.Invoices => AppQueries.Set<Invoice>();
    IEntitySet<Customer> IApplicationDbContext.Customers => AppQueries.Set<Customer>();
    IEntitySet<CustomerFollowup> IApplicationDbContext.CustomerFollowups => AppQueries.Set<CustomerFollowup>();
    IEntitySet<ContentPage> IApplicationDbContext.ContentPages => AppQueries.Set<ContentPage>();
    IEntitySet<Faq> IApplicationDbContext.Faqs => AppQueries.Set<Faq>();
    IEntitySet<DocSection> IApplicationDbContext.DocSections => AppQueries.Set<DocSection>();
    IEntitySet<DocPage> IApplicationDbContext.DocPages => AppQueries.Set<DocPage>();
    IEntitySet<DocMedia> IApplicationDbContext.DocMedia => AppQueries.Set<DocMedia>();
    IEntitySet<ThemeCatalog> IApplicationDbContext.ThemeCatalog => AppQueries.Set<ThemeCatalog>();
    IEntitySet<CardView> IApplicationDbContext.CardViews => AppQueries.Set<CardView>();
    IEntitySet<EmailLog> IApplicationDbContext.EmailLogs => AppQueries.Set<EmailLog>();
    IEntitySet<EmailTemplate> IApplicationDbContext.EmailTemplates => AppQueries.Set<EmailTemplate>();
    IEntitySet<Notification> IApplicationDbContext.Notifications => AppQueries.Set<Notification>();
    IEntitySet<KitFolder> IApplicationDbContext.KitFolders => AppQueries.Set<KitFolder>();
    IEntitySet<KitItem> IApplicationDbContext.KitItems => AppQueries.Set<KitItem>();
    IEntitySet<Role> IApplicationDbContext.Roles => AppQueries.Set<Role>();
    IEntitySet<ProductCategory> IApplicationDbContext.ProductCategories => AppQueries.Set<ProductCategory>();
    IEntitySet<UserCustomCategory> IApplicationDbContext.UserCustomCategories => AppQueries.Set<UserCustomCategory>();
    IEntitySet<UserBankDetails> IApplicationDbContext.UserBankDetails => AppQueries.Set<UserBankDetails>();
    IEntitySet<FranchiseVerification> IApplicationDbContext.FranchiseVerifications => AppQueries.Set<FranchiseVerification>();
    IEntitySet<VerificationReviewEvent> IApplicationDbContext.VerificationReviewEvents => AppQueries.Set<VerificationReviewEvent>();
    IEntitySet<UploadedFile> IApplicationDbContext.UploadedFiles => AppQueries.Set<UploadedFile>();
}
