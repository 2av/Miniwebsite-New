import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom'
import { PublicLayout } from '@/layouts/PublicLayout'
import { UserPortalLayout } from '@/layouts/UserPortalLayout'
import { SharebizzMaintenancePage } from '@/features/marketing/SharebizzMaintenancePage'
import { LoginPage } from '@/features/auth/LoginPage'
import { clearAuthSession, LOGIN_PATH } from '@/shared/auth/session'

const ForgotPasswordPage = lazy(() =>
  import('@/features/auth/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage })),
)
const DashboardPage = lazy(() =>
  import('@/features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })),
)
const FranchiseeMarketingPage = lazy(() =>
  import('@/features/marketing/FranchiseeMarketingPage').then((m) => ({ default: m.FranchiseeMarketingPage })),
)
const ReferAndEarnPage = lazy(() =>
  import('@/features/marketing/ReferAndEarnPage').then((m) => ({ default: m.ReferAndEarnPage })),
)
const WebsiteDevelopmentPage = lazy(() =>
  import('@/features/marketing/WebsiteDevelopmentPage').then((m) => ({ default: m.WebsiteDevelopmentPage })),
)
const NotFoundPage = lazy(() =>
  import('@/features/marketing/NotFoundPage').then((m) => ({ default: m.NotFoundPage })),
)
const RegisterPage = lazy(() =>
  import('@/features/registration/RegisterPage').then((m) => ({ default: m.RegisterPage })),
)
const RegistrationSuccessPage = lazy(() =>
  import('@/features/registration/RegistrationSuccessPage').then((m) => ({ default: m.RegistrationSuccessPage })),
)
const CmsContentPage = lazy(() =>
  import('@/features/content/CmsContentPage').then((m) => ({ default: m.CmsContentPage })),
)
const AgreementPage = lazy(() =>
  import('@/features/content/AgreementPage').then((m) => ({ default: m.AgreementPage })),
)
const DocsRedirectPage = lazy(() =>
  import('@/features/content/DocsRedirectPage').then((m) => ({ default: m.DocsRedirectPage })),
)
const ChangePasswordPage = lazy(() =>
  import('@/features/portal/ChangePasswordPage').then((m) => ({ default: m.ChangePasswordPage })),
)
const ReferralPage = lazy(() =>
  import('@/features/portal/ReferralPage').then((m) => ({ default: m.ReferralPage })),
)
const KitPage = lazy(() => import('@/features/portal/KitPage').then((m) => ({ default: m.KitPage })))
const VerificationPage = lazy(() =>
  import('@/features/portal/VerificationPage').then((m) => ({ default: m.VerificationPage })),
)
const TaxInvoicePage = lazy(() =>
  import('@/features/portal/TaxInvoicePage').then((m) => ({ default: m.TaxInvoicePage })),
)
const IdCardPage = lazy(() => import('@/features/portal/IdCardPage').then((m) => ({ default: m.IdCardPage })))
const IdCardVerifyPage = lazy(() =>
  import('@/features/portal/IdCardVerifyPage').then((m) => ({ default: m.IdCardVerifyPage })),
)
const IdCardPolicyPage = lazy(() =>
  import('@/features/content/IdCardPolicyPage').then((m) => ({ default: m.IdCardPolicyPage })),
)
const InvoiceHistoryPage = lazy(() =>
  import('@/features/portal/InvoicePages').then((m) => ({ default: m.InvoiceHistoryPage })),
)
const InvoiceDetailPage = lazy(() =>
  import('@/features/portal/InvoicePages').then((m) => ({ default: m.InvoiceDetailPage })),
)
const CustomerManagerPage = lazy(() =>
  import('@/features/portal/CustomerManagerPage').then((m) => ({ default: m.CustomerManagerPage })),
)
const AppointmentsPage = lazy(() =>
  import('@/features/portal/AppointmentsPage').then((m) => ({ default: m.AppointmentsPage })),
)
const CustomerTrackerRedirectPage = lazy(() =>
  import('@/features/portal/CustomerManagerPage').then((m) => ({ default: m.CustomerTrackerRedirectPage })),
)
const GrowWithMwPage = lazy(() =>
  import('@/features/portal/CustomerManagerPage').then((m) => ({ default: m.GrowWithMwPage })),
)
const WebsiteBuilderLayout = lazy(() =>
  import('@/features/website/WebsiteBuilderLayout').then((m) => ({ default: m.WebsiteBuilderLayout })),
)
const BusinessNamePage = lazy(() =>
  import('@/features/website/BusinessNamePage').then((m) => ({ default: m.BusinessNamePage })),
)
const SelectThemePage = lazy(() =>
  import('@/features/website/SelectThemePage').then((m) => ({ default: m.SelectThemePage })),
)
const ProfileEditorPage = lazy(() =>
  import('@/features/website/ProfileEditorPage').then((m) => ({ default: m.ProfileEditorPage })),
)
const CompanyDetailsPage = lazy(() =>
  import('@/features/website/CompanyDetailsPage').then((m) => ({ default: m.CompanyDetailsPage })),
)
const ServicesPage = lazy(() => import('@/features/website/EntityPages').then((m) => ({ default: m.ServicesPage })))
const ProductsPage = lazy(() => import('@/features/website/EntityPages').then((m) => ({ default: m.ProductsPage })))
const SpecialOffersPage = lazy(() =>
  import('@/features/website/EntityPages').then((m) => ({ default: m.SpecialOffersPage })),
)
const ImageGalleryPage = lazy(() =>
  import('@/features/website/EntityPages').then((m) => ({ default: m.ImageGalleryPage })),
)
const VideosPage = lazy(() => import('@/features/website/SimpleStepPages').then((m) => ({ default: m.VideosPage })))
const PaymentDetailsPage = lazy(() =>
  import('@/features/website/SimpleStepPages').then((m) => ({ default: m.PaymentDetailsPage })),
)
const SocialLinksPage = lazy(() =>
  import('@/features/website/SimpleStepPages').then((m) => ({ default: m.SocialLinksPage })),
)
const PaymentBridgePage = lazy(() =>
  import('@/features/payment/PaymentBridgePage').then((m) => ({ default: m.PaymentBridgePage })),
)
const DbProfilePaymentPage = lazy(() =>
  import('@/features/payment/DbProfilePaymentPage').then((m) => ({ default: m.DbProfilePaymentPage })),
)
const MembershipPaymentPage = lazy(() =>
  import('@/features/payment/MembershipPaymentPage').then((m) => ({ default: m.MembershipPaymentPage })),
)
const PaymentSuccessPage = lazy(() =>
  import('@/features/payment/PaymentSuccessPage').then((m) => ({ default: m.PaymentSuccessPage })),
)
const PublicCardPage = lazy(() =>
  import('@/features/public-card/PublicCardPage').then((m) => ({ default: m.PublicCardPage })),
)

function CustomerRegistrationRedirect() {
  const { search } = useLocation()
  return <Navigate to={`/registration/customer${search}`} replace />
}

function LogoutPage() {
  clearAuthSession()
  return <Navigate to={LOGIN_PATH} replace />
}

function DocsSlugPage() {
  const { slug } = useParams()
  return <DocsRedirectPage slug={slug} />
}

function InvoiceDetailRoute() {
  const { id } = useParams()
  return <InvoiceDetailPage invoiceId={Number(id || 0)} />
}

const PARTNER_AGREEMENT_TYPE: Record<string, string> = {
  dmp: 'sales_channel_dmp',
  psp: 'sales_channel_psp',
  smp: 'sales_channel_smp',
  fsp: 'franchisee_distributer',
  frp: 'franchisee_agreement',
}

function PartnerAgreementPage() {
  const { code } = useParams()
  const contentType = PARTNER_AGREEMENT_TYPE[(code || '').toLowerCase()]
  if (!contentType) return <Navigate to="/" replace />
  return <CmsContentPage contentType={contentType} />
}

export function AppRouter() {
  return (
    <Suspense fallback={null}>
      <Routes>
        <Route path="n/:slug" element={<PublicCardPage />} />
        <Route path="demo/:slug" element={<PublicCardPage demo />} />

        <Route path="payment/pay" element={<PaymentBridgePage kind="pay" />} />
        <Route path="payment/miniwebsite" element={<DbProfilePaymentPage />} />
        <Route path="payment/db-profile" element={<DbProfilePaymentPage />} />
        <Route path="payment/membership" element={<MembershipPaymentPage />} />
        <Route path="payment/joining-deal" element={<PaymentBridgePage kind="joining-deal" />} />
        <Route path="payment/joining-deal/success" element={<PaymentSuccessPage kind="joining-deal" />} />
        <Route path="payment/distributor/success" element={<PaymentSuccessPage kind="distributor" />} />

        <Route index element={<SharebizzMaintenancePage />} />

        <Route element={<PublicLayout />}>
          <Route path="refer-and-earn" element={<ReferAndEarnPage />} />
          <Route path="franchisee" element={<FranchiseeMarketingPage />} />
          <Route path="website-development" element={<WebsiteDevelopmentPage />} />
          <Route path="id-verify" element={<IdCardVerifyPage />} />
          <Route path="id-verify/:token" element={<IdCardVerifyPage />} />
          <Route path="id-card-policy" element={<IdCardPolicyPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>

        <Route path="login" element={<LoginPage />} />
        <Route path="login/customer" element={<Navigate to={LOGIN_PATH} replace />} />
        <Route path="login/franchisee" element={<Navigate to={LOGIN_PATH} replace />} />
        <Route path="login/team" element={<Navigate to={LOGIN_PATH} replace />} />
        <Route path="login/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="logout" element={<LogoutPage />} />

        <Route path="registration" element={<CustomerRegistrationRedirect />} />
        <Route path="registration/customer" element={<RegisterPage kind="customer" />} />
        <Route path="registration/customer/success" element={<RegistrationSuccessPage />} />
        <Route path="registration/franchisee" element={<RegisterPage kind="franchisee" />} />
        <Route path="registration/print-shop" element={<RegisterPage kind="print-shop" />} />
        <Route path="registration/partner" element={<CustomerRegistrationRedirect />} />
        <Route path="registration/franchisee/success" element={<RegistrationSuccessPage />} />
        <Route path="registration/print-shop/success" element={<RegistrationSuccessPage />} />

        <Route path="privacy-policy" element={<CmsContentPage contentType="privacy_policy" />} />
        <Route
          path="refund-cancellation-renewal-policy"
          element={<CmsContentPage contentType="refund_cancellation_renewal_policy" />}
        />
        <Route path="terms-conditions" element={<CmsContentPage contentType="terms_conditions" />} />
        <Route path="partner-agreement/:code" element={<PartnerAgreementPage />} />
        <Route
          path="franchise-agreement"
          element={
            <AgreementPage
              contentType="franchisee_agreement"
              paymentPath="franchise_agreement.php"
              agreeLabel="Continue to Payment"
            />
          }
        />
        <Route
          path="franchisee-distributer-agreement"
          element={
            <AgreementPage
              contentType="franchisee_distributer"
              paymentPath="franchisee-distributer-agreement.php"
              agreeLabel="Agree & Continue"
            />
          }
        />
        <Route path="mw-full-franchise-agreement" element={<CmsContentPage contentType="mw_full_franchise_agreement" />} />
        <Route
          path="mw-franchisee-operation-policy"
          element={<CmsContentPage contentType="mw_franchisee_operation_policy" />}
        />

        <Route path="docs" element={<DocsRedirectPage />} />
        <Route path="docs/:slug" element={<DocsSlugPage />} />

        <Route element={<UserPortalLayout />}>
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="dashboard/invoices" element={<InvoiceHistoryPage />} />
          <Route path="dashboard/invoices/:id" element={<InvoiceDetailRoute />} />
          <Route path="change-password" element={<ChangePasswordPage />} />
          <Route path="referral" element={<ReferralPage />} />
          <Route path="collaboration" element={<ReferralPage />} />
          <Route path="kit" element={<KitPage />} />
          <Route path="verification" element={<VerificationPage />} />
          <Route path="tax-invoice" element={<TaxInvoicePage />} />
          <Route path="id-card" element={<IdCardPage />} />
          <Route path="idcard" element={<Navigate to="/id-card" replace />} />
          <Route path="customer-manager" element={<CustomerManagerPage />} />
          <Route path="appointments" element={<AppointmentsPage />} />
          <Route path="customer-manager/business" element={<CustomerManagerPage />} />
          <Route path="customer-manager/referral" element={<CustomerManagerPage />} />
          <Route path="customer-tracker" element={<CustomerTrackerRedirectPage />} />
          <Route path="grow-with-mw" element={<GrowWithMwPage />} />

          <Route path="website" element={<WebsiteBuilderLayout />}>
            <Route path="business-name" element={<BusinessNamePage />} />
            <Route path="select-theme" element={<SelectThemePage />} />
            <Route path="edit" element={<ProfileEditorPage />} />
            <Route path="company-details" element={<CompanyDetailsPage />} />
            <Route path="services" element={<ServicesPage />} />
            <Route path="special-offers" element={<SpecialOffersPage />} />
            <Route path="products" element={<ProductsPage />} />
            <Route path="videos" element={<VideosPage />} />
            <Route path="image-gallery" element={<ImageGalleryPage />} />
            <Route path="payment-details" element={<PaymentDetailsPage />} />
            <Route path="social-links" element={<SocialLinksPage />} />
          </Route>
        </Route>
      </Routes>
    </Suspense>
  )
}
