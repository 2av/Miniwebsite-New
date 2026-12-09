# Project review

Standing review for MiniWebsite / ShareBizz. When asked to check structure, speed, architecture, or to grade the project, read this file first and follow **How to run a review**. The target is **10/10**. A score under 9 is not a finished run: improve that area in the same run. Do not change product behavior unless the user explicitly asks for a behavior change.

Reviewed: **2026-12-09** (referral row, FAQ service, and session tests)
Scope: `dotnet/` API, `user-web/`, `admin-web/`
Target: **10/10** on every area. Pass mark: **9**.
Overall: **7.7 / 10** — still under the pass mark. Every area is under 9, so the next run must keep improving.

## Target and pass mark

- Keep every area at **10/10**. That is the standard, not a bonus.
- **9 is the pass mark.** If the overall score or any single area is under 9, the review is unfinished.
- In that same run, improve the areas under 9. Start with the lowest score. Follow **Safe improvement order**. One run may not reach 10; keep going through safe items, then re-score and record what is still under 9.
- Each improvement must keep API fields, status strings, routes, and what the user sees the same. If the only way to raise a score would change behavior, skip that edit, write why, and take the next safe item for that area.
- After the edits, score again from the code and update this file.

## Scorecard

| # | Area | Score | What this means today |
|---|------|------:|------------------------|
| 1 | Architecture compliance | 8.0 | Layers are intact. Admin FAQs ask a store for rows, and Infrastructure runs that query. The other services still compose database queries. |
| 2 | Dependency direction | 8.5 | Projects point the right way. Application does not reference Entity Framework, and the context exposes `IEntitySet<T>`. Services still write the queries. |
| 3 | Responsibility clarity | 8.0 | The public card loads in one file and renders in another. Customer dialogs and payout jobs each have their own file. `PublicCardView` still draws every card section. |
| 4 | State and logic handling | 7.5 | Portal reads, including verification, customers, and the id card, use React Query for 30 seconds. The public card, payments, and the profile editor still fetch in effects. |
| 5 | Performance | 8.0 | Routes are split, JSON is compressed, and portal reads stay fresh for 30 seconds. Referral loads card sales, orders, paid users, and the partner invoice in one query. Earnings, users, cards, payments, and the bank row are still separate reads. |
| 6 | Testable | 7.0 | A full referral row, the FAQ service on SQLite, and the session gate have tests. Payout, checkout, and most other database services still do not. The session test stubs the browser; nobody clicked a logged-in page. |
| 7 | Code readability | 8.5 | The editor page, public card loader, and payout entry are small. `PublicCardView` is still about 1,000 lines. |
| 8 | Error handling | 6.5 | Verification submit and OTP email failures are logged, and the message shown to the user is unchanged. Many storage `catch` blocks still drop the error. |
| 9 | Reusability | 8.0 | Both web apps read one API envelope. Admin lists share the pager, the filter search, the 350ms search commit, `FormField`, and the empty and error table rows. Each screen still draws its own columns. Sign-in stays different: the portal logs out, and admin refreshes once. |
| 10 | Maintainability | 7.0 | Menu gating and referral labels are pinned by tests, and the editor page is small enough to change. Payout and checkout services are still hard to change safely. |

Average of the ten scores: **7.70**, reported as **7.7 / 10**.

## How to run a review

1. Read this file, then inspect the current tree. Do not trust an old scorecard if the code has moved.
2. Check all three apps: `dotnet/src`, `user-web/src`, `admin-web/src`. Ignore `node_modules`, `bin`, `obj`, and `dotnet/artifacts`.
3. Score each area below from 0 to 10 using the rubric. Use halves (6.5) when the code sits between two bands. Overall is the average, shown to one decimal.
4. Ground every score in files you opened: line counts, project references, query shape, tests, and frontend data loading. Do not grade from the folder names alone.
5. List only issues that affect structure or speed. Mark each one **safe** (behavior stays the same) or **risky** (needs tests first).
6. If the overall score or any area is under 9, improve before stopping. Score first, then edit. Use **Safe improvement order**, lowest scores first. Re-check the flows that each edit touches. Leave product behavior the same.
7. Re-score from the code after the edits. Replace the scorecard, the evidence, and the dated findings. Append one row to **History**. Keep older rows. If anything is still under 9, say which areas and what safe work is left.

### Rubric

| Score | Meaning |
|------:|---------|
| 9–10 | Consistent, small units, measured, safe to change. |
| 7–8 | Direction is right. A few known exceptions. |
| 5–6 | Works, but size, coupling, or repeated work will slow the next change. |
| 3–4 | Structure fights the work. Bugs hide easily. |
| 0–2 | No reliable boundary. Change is guesswork. |

### What to inspect

**Architecture compliance**

- `dotnet/src` projects match Api → Application → Domain, with Infrastructure implementing Application ports.
- Controllers stay thin. Use cases live in Application. Persistence stays in Infrastructure.
- `user-web/src/features` and `admin-web/src/features` own screens. Shared UI stays in `shared/` or `components/`.
- A file over ~400 lines that mixes unrelated jobs is a deduction.

**Dependency direction**

- Domain references nothing in this solution.
- Application may reference Domain and Shared. It should not reference Infrastructure or ASP.NET.
- Application referencing `Microsoft.EntityFrameworkCore` or exposing `DbSet<T>` is a deduction (`IApplicationDbContext`).
- A frontend feature may import `shared`. It should not import another feature's internals unless that sharing is deliberate and small.

**Responsibility clarity**

- One service or page, one reason to change.
- Flag the largest non-migration files. Current hotspots are listed under Evidence.

**State and logic handling**

- Business rules that must stay stable belong in Domain or a small pure helper (`ReferralCommissionRules`, `OnboardingAccess`, `PayoutWorkflow`), not copied into SQL strings and React.
- Server state on the web should go through one cache (admin already uses React Query). Duplicate `useEffect` fetches are a deduction.
- Status strings must match `dotnet/docs/STATUS-VALUES.md`.

**Performance**

- Count sequential database calls on dashboard, referral, checkout, and public card reads.
- Prefer `AsNoTracking`, projected `Select`, SQL paging, and existing indexes. `Take(500)` after loading a wide row is a cap, not a design.
- Both routers should code-split heavy pages. Admin must not ship CKEditor on first load of every screen.
- API should compress JSON responses. Startup migrate-and-seed must not block request time beyond process start.

**Testable**

- Pure rules have unit tests. A service that takes `IApplicationDbContext` is hard to test without a database; that lowers the score until a seam or integration test exists.
- Frontends currently have no test runner. Score stays low until a critical flow has a test.

**Code readability**

- Nullable on, DTOs beside the use case, names match the business word in STATUS-VALUES.
- Deduct for 1,000-line pages, mixed Pascal/camel response unwrapping, and status compares that ignore the documented spelling.

**Error handling**

- Unhandled exceptions hit `ExceptionHandlingMiddleware`, log with Serilog, and hide stack traces outside Development.
- Expected failures return `ApiResult.Fail` with a message the UI can show.
- Deduct for empty `catch (Exception)` and for treating HTTP 403 like a logged-out session.

**Reusability**

- Shared envelope, HTTP client, table/form primitives, and domain calculators.
- Deduct when a new admin CRUD page copies another page instead of a shared list/form shell, or when user-web and admin-web drift on the same API contract.

**Maintainability**

- A new person can find the use case from the URL, then the service, then the entity.
- Deduct when the only way to know a rule is to read a 2,000-line service, and when there is no test to pin the rule down.

## Evidence (2026-12-09, after the testable pass)

- `PortalService.BuildRows` is the same loop the referral page used to run in place. `ReferralRowTests` locks one paid profile row (name, `CUSTOMER`, formatted db id, Eligible, Pending, payable 1180, partner invoice 9 Approved) and one rejected row with no user (Rejected, payable 59). The partner invoice is the referrer’s, so the rejected row keeps invoice 9 as well. The rows are built in memory. The referral database reads are still untested.
- `FaqServiceTests` runs `AdminManageFaqsService` against SQLite. The store uses `FaqStore.PageQuery`, the same filter and page the production store uses. Create trims the question, strips the HTML preview, saves status `active`, and returns `FAQ added successfully!`. Page type `nope` returns `Invalid page type`. Page 0 and page size 0 become page 1 and size 10. A missing id returns `FAQ not found`. This is not the full `ApplicationDbContext`.
- user-web `session.test.ts` stubs `localStorage` and `window`. A token that expires in an hour stays signed in. An expired token and a missing session both assign `/login?session=expired` and clear storage. Vitest reports 11 passed across the envelope, portal rules, and session files. No logged-in page was clicked.
- The filtered unit run is 2 passed (`ReferralRowTests`, `FaqServiceTests`). The two older failures were not part of this run and were not changed: the 45-day referral lock date, and a PNG data URL in invoice HTML.

Layers, from the project files:

- `MiniWebsite.Api` references Application and Infrastructure. That composition root is correct.
- `MiniWebsite.Infrastructure` references Application and Domain.
- `MiniWebsite.Application` references Domain and Shared. It does not reference Entity Framework. `IApplicationDbContext` exposes `IEntitySet<T>`. Infrastructure owns the database sets and runs each query.
- `MiniWebsite.Domain` has no project references. Entities are mostly data holders. Stable rules that do exist (`ReferralCommissionRules`, `PayoutWorkflowStatus`, `UserCodeGenerator`, `OnboardingStage`) are the right place for logic.

Largest hand-written files (migrations excluded):

| Lines | File | Issue |
|------:|------|--------|
| 2387 | `user-web/src/features/website/ProfileEditorPage.tsx` | Editor, uploads, and layout in one page. Not split this pass. |
| 1623 | `user-web/src/features/public-card/PublicCardPage.tsx` | Public card rendering |
| 1224 | `user-web/src/features/portal/CustomerManagerPage.tsx` | CRM UI |
| 1141 | `dotnet/src/MiniWebsite.Application/Portal/PayoutAcceptanceService.cs` | Payout workflow |
| 1126 | `admin-web/src/features/sales-channel-partners/SalesChannelPartnerPage.tsx` | Admin screen |
| 902 | `dotnet/src/MiniWebsite.Application/Website/WebsiteService.cs` | Card builder use cases |
| 581 | `dotnet/src/MiniWebsite.Application/Portal/PortalService.cs` | Account “me” plus shared helpers. Referral, invoices, verification, account files, and customers are separate partials. |

What changed, and how it was checked:

- Admin filter drawers share `FilterSearch` and `FormField`. The 350ms search commit is `useDebouncedPageSearch`, and it still resets the page only when the trimmed text changes. Manage users and manage cards keep their own search commit, because that one also resets the page when the search text has not changed. Empty and error table lines share `TableMessageRow`, including the extra horizontal padding where a screen already had it. Column headers, row cells, and sign-in are unchanged. admin-web `tsc -b` passed. The logged-in lists were not clicked.

- User-web and admin-web now share one reader for `Success` / `success`, message, data, and errors. Each app still attaches its own token, and a failed call still shows the same message as before. Admin list screens share `ListPager` and `listPageCount`. Button labels stay `Prev` or `Previous`, and the summary text is unchanged. user-web `tsc -b` and its 8 unit tests passed. admin-web `tsc -b` passed. The logged-in list screens were not clicked.

- The referral page used to read invoices four times (card sale, order facts, paid users, and the partner invoice). Those filters now run as one query, and the page splits the rows in memory. Totals, status words, and the 500 cap are unchanged. The account read loads the franchise agreement flag and the downloadable invoice id in one query, using the same predicates as before. `CardSalesTests` locks which invoice wins for a card, and that paid-user words stay case-sensitive (`Success` and `Paid` only). That run passed, 8 tests. The API process that is already running still has the previous binaries until it is restarted.

- Verification, the customer list, and the id card profile load through React Query with the same 30 second fresh window as the other portal reads. Search, save, and the id card canvas still behave as before. A failed customer search keeps the previous list. user-web `tsc -b` succeeded. These screens were not clicked, because they need a login.

- `PublicCardPage` loads the card. `PublicCardView` draws it. Customer add, follow-up, and WhatsApp share are separate dialogs. Payout acceptance is split into due dates, partner actions, invoices, and workflow. The methods and markup were moved unchanged. user-web `tsc -b` and the Application project build both succeeded. The public card and customer screens were not clicked, because the card needs a live slug and the customer page needs a login.

- Admin FAQs no longer compose the database query. `IFaqStore` returns the page, the row, and the save. `FaqStore` keeps the same filter, sort, and paging. A unit test locks page type, status, search, and sort order. The public site still reads FAQs through the context.

- Each profile editor dialog lives in `user-web/src/features/website/editorDialogs/`. `ProfileEditorDialogs.tsx` only chooses the dialog and saves. The dialog markup was moved unchanged. `tsc -b` for user-web succeeded. Opening a dialog still needs a logged-in editor session, so the screen itself was not clicked.

- Application no longer references Entity Framework. `IApplicationDbContext` returns `IEntitySet<T>`, and Infrastructure runs `AsNoTracking`, `IgnoreQueryFilters`, `Include`, async materialization, and add/remove on the real database sets. A SQLite test locks filters, no-tracking, include, nested `Any`, and sums. The unit run is 74 passed, 2 failed. Both failures were already in the tree: the 45-day referral lock date, and a PNG data URL in invoice HTML. The API process that was already running still has the previous binaries until it is restarted.

- Both routers load feature pages with `React.lazy`. Layouts catch that load so the shell stays up. Production builds put the public card, profile editor, and customer manager in their own chunks. Admin’s CKEditor chunk is about 974 KB and is no longer in the first script. The user entry bundle is still about 434 KB because the portal shell loads with the first page.
- `Program.cs` compresses JSON with Brotli and gzip, including HTTPS. The application project builds.
- User dashboard, billing invoices, referral, and invoice history/detail use React Query with a 30 second fresh window. Same URLs and the same field mapping. Home, login, and Refer and Earn render in the browser. Admin login renders. Logged-in portal data was not clicked, because that needs an account.
- Earnings, referred users, cards, payments, the bank row, and payout due dates are still separate referral reads. Checkout was not merged. The row decision is locked in memory. Those database reads are still untested.
- `ProfileEditorPage` was not split. It embeds the public card and a long set of dialogs. Moving that without a click-through of the editor can change the screen.
- New tests: `CouponValuesTests` (expired vs stored status) and `PortalMappingTests` (fee labels, onboarding words, partner review menu). The run is 57 passed, 2 failed. Both failures were already in the tree and were not touched: `Db_profile_payment_sets_a_45_day_referral_lock` expects a date the current lock rule does not produce, and `Db_profile_invoice_uses_the_sale_and_company_records` expects a PNG data URL in invoice HTML. The test host on this machine has no .NET 9 runtime; the run used roll-forward onto the installed runtime. user-web now has a Vitest runner. A clicked logged-in browser flow is still missing.
- `ExceptionHandlingMiddleware` is unchanged. `user-web` still treats HTTP 403 like a logged-out session. Changing that would change who gets sent to login.

## Safe improvement order

Use this list whenever a score is under 9. Do these without changing API fields, status strings, routes, or what the user sees. Add a characterization check before splitting a service that has no tests. Skip an item that would change behavior and continue with the next one.

1. **Code-split routes** in `user-web` and `admin-web`. Done 2026-12-08. CKEditor loads with the editor screens only.
2. **Turn on response compression** for JSON in the API. Done 2026-12-08.
3. **Use React Query** for user-web portal reads. Done for dashboard, referral, billing, invoices, kit, self invoice, verification, customers, and the id card. The public card, payment pages, and the profile editor still fetch in effects.
4. **Collapse referral and “me” reads** into fewer queries with projections. Done 2026-12-09 for the four referral invoice reads and the two franchise invoice reads. `CardSales.FromRows` keeps the paid-invoice choice, and a unit test locks it. Earnings, users, cards, payments, bank, and payout due dates are still separate. Keep the 500 cap until the page already pages.
5. **Split files by moving methods unchanged.** Done for the portal service, the profile editor, the public card loader, the customer dialogs, and payout acceptance. `PublicCardView` still draws every card section in one file.
6. **Tests.** Done 2026-12-09 for one full referral row in memory, the FAQ service on SQLite, and the session gate with a stubbed window. Coupon status, portal fees, referral labels, the user menu, and profile field rules were already covered. Still needed before payout or checkout edits: a test that locks those database writes. A clicked logged-in browser flow is still missing.
7. **Keep Entity Framework in Infrastructure.** Done 2026-12-08. Application no longer references the package. The same query calls, including filters, `Include`, and a nested `Any`, run through Infrastructure. Services still compose those queries. Moving a referral, payout, or checkout query into its own Infrastructure method still needs a characterization test first.

Still under 9 on every area. Next run should start with error handling (the lowest score), then a payout or checkout characterization test, then the public card, payment, and editor fetches, and the long card view.

## History

| Date | Overall | Note |
|------|--------:|------|
| 2026-12-08 | 5.9 | First scored review. Structure is layered; speed and file size are the main gaps. No code changes in this pass. |
| 2026-12-08 | 6.4 | Code-split both apps, compressed JSON, cached four user portal reads, split `PortalService`, added coupon and portal mapping tests. Every area is still under 9. |
| 2026-12-08 | 6.9 | Tested referral labels and the user menu, cached kit and self-invoice reads, split the profile editor, and log verification and OTP failures. Every area is still under 9. |
| 2026-12-08 | 7.1 | Application no longer references Entity Framework. Queries still live in the services, so dependency direction is 8.5. Other areas were not re-walked. |
| 2026-12-08 | 7.2 | Each profile editor dialog is its own file. The editor page still chooses which one opens. Public card, customer manager, and payout files are still large. |
| 2026-12-08 | 7.3 | Admin FAQs load and save through `IFaqStore`. Infrastructure owns that query. The other services still compose their own queries. |
| 2026-12-08 | 7.4 | Public card loading, customer dialogs, and payout jobs are separate files. The card view still draws every section. |
| 2026-12-08 | 7.4 | Verification, customers, and the id card read through React Query. The overall stays 7.4. Public card, payment, and editor fetches are still effects. |
| 2026-12-09 | 7.5 | Referral invoice reads are one query, and the franchise agreement check shares that invoice read. Earnings, users, cards, payments, and the bank row are still separate. |
| 2026-12-09 | 7.6 | Both web apps share the API envelope reader. Admin lists share one pager. Tables, filters, and forms are still copied per screen. |
| 2026-12-09 | 7.6 | Admin filters, form labels, and empty table rows share one implementation. The overall stays 7.6. Each list still draws its own columns. |
| 2026-12-09 | 7.7 | A referral row, the FAQ service on SQLite, and the session gate now have tests. Payout, checkout, and a clicked logged-in page still do not. |
