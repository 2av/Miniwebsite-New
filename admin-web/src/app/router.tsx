import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AdminLayout } from '@/layouts/AdminLayout'
import { LoginPage } from '@/features/auth/LoginPage'
import { RequireAuth } from '@/features/auth/RequireAuth'
import { PlaceholderPage } from '@/features/common/PlaceholderPage'

const DashboardPage = lazy(() =>
  import('@/features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })),
)
const ManageUsersPage = lazy(() =>
  import('@/features/manage-users/ManageUsersPage').then((m) => ({ default: m.ManageUsersPage })),
)
const ManageCardsPage = lazy(() =>
  import('@/features/manage-cards/ManageCardsPage').then((m) => ({ default: m.ManageCardsPage })),
)
const FranchiseDistributorsPage = lazy(() =>
  import('@/features/franchise-distributors/FranchiseDistributorsPage').then((m) => ({
    default: m.FranchiseDistributorsPage,
  })),
)
const FranchiseesPage = lazy(() =>
  import('@/features/franchisees/FranchiseesPage').then((m) => ({ default: m.FranchiseesPage })),
)
const AllOrdersPage = lazy(() =>
  import('@/features/all-orders/AllOrdersPage').then((m) => ({ default: m.AllOrdersPage })),
)
const ManageReferralsPage = lazy(() =>
  import('@/features/manage-referrals/ManageReferralsPage').then((m) => ({ default: m.ManageReferralsPage })),
)
const ReferralCommissionsPage = lazy(() =>
  import('@/features/referral-commissions/ReferralCommissionsPage').then((m) => ({ default: m.ReferralCommissionsPage })),
)
const InvoicePayoutsPage = lazy(() =>
  import('@/features/invoice-payouts/InvoicePayoutsPage').then((m) => ({ default: m.InvoicePayoutsPage })),
)
const CouponsPage = lazy(() => import('@/features/coupons/CouponsPage').then((m) => ({ default: m.CouponsPage })))
const ManagePricingPage = lazy(() =>
  import('@/features/manage-pricing/ManagePricingPage').then((m) => ({ default: m.ManagePricingPage })),
)
const PlanCommissionsPage = lazy(() =>
  import('@/features/plan-commissions/PlanCommissionsPage').then((m) => ({ default: m.PlanCommissionsPage })),
)
const ManageEmailTemplatesPage = lazy(() =>
  import('@/features/email-templates/ManageEmailTemplatesPage').then((m) => ({ default: m.ManageEmailTemplatesPage })),
)
const ManageFaqsPage = lazy(() =>
  import('@/features/manage-faqs/ManageFaqsPage').then((m) => ({ default: m.ManageFaqsPage })),
)
const FilesPage = lazy(() => import('@/features/files/FilesPage').then((m) => ({ default: m.FilesPage })))
const DocumentReviewPage = lazy(() =>
  import('@/features/document-review/DocumentReviewPage').then((m) => ({ default: m.DocumentReviewPage })),
)
const IdCardManagementPage = lazy(() =>
  import('@/features/id-card-management/IdCardManagementPage').then((m) => ({ default: m.IdCardManagementPage })),
)
const ManageContentPage = lazy(() =>
  import('@/features/manage-content/ManageContentPage').then((m) => ({ default: m.ManageContentPage })),
)
const ManageCategoriesPage = lazy(() =>
  import('@/features/manage-categories/ManageCategoriesPage').then((m) => ({ default: m.ManageCategoriesPage })),
)
const ManageTeamsPage = lazy(() =>
  import('@/features/manage-teams/ManageTeamsPage').then((m) => ({ default: m.ManageTeamsPage })),
)
const GrowWithMwPagesPage = lazy(() =>
  import('@/features/grow-with-mw/GrowWithMwPagesPage').then((m) => ({ default: m.GrowWithMwPagesPage })),
)
const GrowWithMwSectionsPage = lazy(() =>
  import('@/features/grow-with-mw/GrowWithMwSectionsPage').then((m) => ({ default: m.GrowWithMwSectionsPage })),
)
const GrowWithMwMediaPage = lazy(() =>
  import('@/features/grow-with-mw/GrowWithMwMediaPage').then((m) => ({ default: m.GrowWithMwMediaPage })),
)
const GrowWithMwPageEditorPage = lazy(() =>
  import('@/features/grow-with-mw/GrowWithMwPageEditorPage').then((m) => ({ default: m.GrowWithMwPageEditorPage })),
)
const KitManagementInvalidCategory = lazy(() =>
  import('@/features/kit-management/KitManagementPage').then((m) => ({ default: m.KitManagementInvalidCategory })),
)
const KitManagementRedirect = lazy(() =>
  import('@/features/kit-management/KitManagementPage').then((m) => ({ default: m.KitManagementRedirect })),
)
const RoleManagementPage = lazy(() =>
  import('@/features/role-management/RoleManagementPage').then((m) => ({ default: m.RoleManagementPage })),
)
const SalesChannelPartnerRoute = lazy(() =>
  import('@/features/sales-channel-partners/SalesChannelPartnerPage').then((m) => ({ default: m.SalesChannelPartnerRoute })),
)

function RedirectWithSearch({ to }: { to: string }) {
  const { search } = useLocation()
  return <Navigate to={`${to}${search}`} replace />
}

export function AppRouter() {
  return (
    <Suspense fallback={null}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route
          element={
            <RequireAuth>
              <AdminLayout />
            </RequireAuth>
          }
        >
          <Route index element={<DashboardPage />} />
          <Route path="sb-user-details" element={<ManageUsersPage />} />
          <Route path="user-details" element={<Navigate to="/sb-user-details" replace />} />
          <Route path="manage-users" element={<Navigate to="/sb-user-details" replace />} />
          <Route path="db-profile-details" element={<ManageCardsPage />} />
          <Route path="files" element={<FilesPage />} />
          <Route path="document-review" element={<DocumentReviewPage />} />
          <Route path="id-card-management" element={<IdCardManagementPage />} />
          <Route path="sb-profile-details" element={<RedirectWithSearch to="/db-profile-details" />} />
          <Route path="miniwebsite-details" element={<RedirectWithSearch to="/db-profile-details" />} />
          <Route path="franchisee-details" element={<FranchiseesPage />} />
          <Route path="franchise-details" element={<Navigate to="/franchisee-details" replace />} />
          <Route path="franchisee-distributor-details" element={<FranchiseDistributorsPage />} />
          <Route path="sales-channel/influencer-partner" element={<FranchiseDistributorsPage />} />
          <Route path="all-orders" element={<AllOrdersPage />} />
          <Route path="manage-referrals" element={<ManageReferralsPage />} />
          <Route path="referral-commissions" element={<ReferralCommissionsPage />} />
          <Route path="invoice-payouts" element={<InvoicePayoutsPage />} />
          <Route path="referrals-management" element={<Navigate to="/referral-commissions" replace />} />
          <Route path="coupons" element={<CouponsPage />} />
          <Route path="manage-deals" element={<Navigate to="/coupons" replace />} />
          <Route path="deals" element={<Navigate to="/coupons" replace />} />
          <Route path="plan-pricing" element={<ManagePricingPage />} />
          <Route path="manage-pricing" element={<Navigate to="/plan-pricing" replace />} />
          <Route path="pricing" element={<Navigate to="/plan-pricing" replace />} />
          <Route path="plan-commissions" element={<PlanCommissionsPage />} />
          <Route path="manage-faqs" element={<ManageFaqsPage />} />
          <Route path="manage-faq" element={<Navigate to="/manage-faqs" replace />} />
          <Route path="email-templates" element={<ManageEmailTemplatesPage />} />
          <Route path="manage-email-templates" element={<Navigate to="/email-templates" replace />} />
          <Route path="manage-categories" element={<ManageCategoriesPage />} />
          <Route path="sales-channel-partner" element={<Navigate to="/sales-channel-partner/franchisee-partner" replace />} />
          <Route path="sales-channel-partner/:slug" element={<SalesChannelPartnerRoute />} />
          <Route path="role-management" element={<RoleManagementPage />} />
          <Route path="manage-roles" element={<Navigate to="/role-management" replace />} />
          <Route path="category-list" element={<Navigate to="/manage-categories" replace />} />
          <Route path="manage-teams" element={<ManageTeamsPage />} />
          <Route path="teams-management" element={<Navigate to="/manage-teams" replace />} />
          <Route path="grow-with-mw" element={<GrowWithMwPagesPage />} />
          <Route path="grow-with-mw/sections" element={<GrowWithMwSectionsPage />} />
          <Route path="grow-with-mw/media" element={<GrowWithMwMediaPage />} />
          <Route path="grow-with-mw/pages/new" element={<GrowWithMwPageEditorPage />} />
          <Route path="grow-with-mw/pages/:id" element={<GrowWithMwPageEditorPage />} />
          <Route path="kit-management" element={<KitManagementRedirect />} />
          <Route path="kit-management/:categorySlug" element={<KitManagementInvalidCategory />} />
          <Route path="documentation" element={<Navigate to="/grow-with-mw" replace />} />
          <Route path="manage-content" element={<Navigate to="/manage-content/terms-conditions" replace />} />
          <Route path="manage-content/terms-conditions" element={<ManageContentPage contentType="terms_conditions" />} />
          <Route path="manage-content/privacy-policy" element={<ManageContentPage contentType="privacy_policy" />} />
          <Route
            path="manage-content/refund-cancellation-renewal-policy"
            element={<ManageContentPage contentType="refund_cancellation_renewal_policy" />}
          />
          <Route path="manage-content/sbu" element={<ManageContentPage contentType="sales_channel_sbu" />} />
          <Route path="manage-content/fsp" element={<ManageContentPage contentType="franchisee_distributer" />} />
          <Route path="manage-content/smp" element={<ManageContentPage contentType="sales_channel_smp" />} />
          <Route path="manage-content/psp" element={<ManageContentPage contentType="sales_channel_psp" />} />
          <Route path="manage-content/dmp" element={<ManageContentPage contentType="sales_channel_dmp" />} />
          <Route path="manage-content/frp" element={<ManageContentPage contentType="franchisee_agreement" />} />
          <Route path="manage-content/franchisee-agreement" element={<Navigate to="/manage-content/frp" replace />} />
          <Route path="manage-content/franchisee-distributer" element={<Navigate to="/manage-content/fsp" replace />} />
          <Route
            path="manage-content/mw-full-franchise-agreement"
            element={<ManageContentPage contentType="mw_full_franchise_agreement" />}
          />
          <Route
            path="manage-content/mw-franchisee-operation-policy"
            element={<ManageContentPage contentType="mw_franchisee_operation_policy" />}
          />
          <Route
            path="manage-content/frp-id-card-policy"
            element={<ManageContentPage contentType="frp_id_card_policy" />}
          />
          <Route
            path="manage-content/fsp-id-card-policy"
            element={<ManageContentPage contentType="fsp_id_card_policy" />}
          />
          <Route
            path="manage-content/influencer-partner-agreement"
            element={<PlaceholderPage title="Influencer Partner Agreement" />}
          />
          <Route
            path="manage-content/digital-marketing-partner-agreement"
            element={<PlaceholderPage title="Digital Marketing Partner Agreement" />}
          />
          <Route path="payments" element={<PlaceholderPage title="Payments" />} />
          <Route path="settings" element={<PlaceholderPage title="Settings" />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  )
}
