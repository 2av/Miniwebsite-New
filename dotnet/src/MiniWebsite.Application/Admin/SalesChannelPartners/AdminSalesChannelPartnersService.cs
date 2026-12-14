using System.Globalization;
using Microsoft.Extensions.Options;
using MiniWebsite.Application.Admin.EmailTemplates;
using MiniWebsite.Application.Admin.SalesChannelPartners.Dtos;
using MiniWebsite.Application.Common;
using MiniWebsite.Application.Common.Extensions;
using MiniWebsite.Application.Common.Interfaces;
using MiniWebsite.Application.Common.Models;
using MiniWebsite.Application.Common.Options;
using MiniWebsite.Application.Portal;
using MiniWebsite.Application.Registration;
using MiniWebsite.Domain.Common;
using MiniWebsite.Domain.Entities;
using MiniWebsite.Domain.Enums;

namespace MiniWebsite.Application.Admin.SalesChannelPartners;

public class AdminSalesChannelPartnersService : IAdminSalesChannelPartnersService
{
    /// <summary>Sidebar slug → roles.Prefix.</summary>
    private static readonly (string Slug, string Prefix)[] Partners =
    [
        ("franchisee-partner", RolePrefixes.FranchisePartner),
        ("print-shop-partner", RolePrefixes.PrintShopPartner),
        ("digital-marketing-partner", RolePrefixes.DigitalMarketingPartner),
        ("social-media-partner", RolePrefixes.SocialMediaPartner),
        ("field-sales-partner", RolePrefixes.FieldSalesPartner),
        ("field-sales-team", RolePrefixes.FieldSalesTeam),
    ];

    private readonly IApplicationDbContext _db;
    private readonly IPasswordHasher _passwordHasher;
    private readonly ILibraryEmailSender _mail;
    private readonly IAccountInviteService _invites;
    private readonly AppOptions _app;

    public AdminSalesChannelPartnersService(
        IApplicationDbContext db,
        IPasswordHasher passwordHasher,
        ILibraryEmailSender mail,
        IAccountInviteService invites,
        IOptions<AppOptions> app)
    {
        _db = db;
        _passwordHasher = passwordHasher;
        _mail = mail;
        _invites = invites;
        _app = app.Value;
    }

    public async Task<ApiResult<IReadOnlyList<SalesChannelPartnerRoleDto>>> ListRolesAsync(CancellationToken ct = default)
    {
        var roles = await _db.Roles.AsNoTracking().ToListAsync(ct);
        var result = new List<SalesChannelPartnerRoleDto>();
        foreach (var p in Partners)
        {
            var role = roles.Where(r => string.Equals(r.Prefix, p.Prefix, StringComparison.OrdinalIgnoreCase))
                .OrderBy(r => r.RoleId)
                .FirstOrDefault();
            if (role != null) result.Add(MapRole(p.Slug, role));
        }
        return ApiResult<IReadOnlyList<SalesChannelPartnerRoleDto>>.Ok(result);
    }

    public async Task<ApiResult<SalesChannelPartnersPageDto>> ListAsync(
        string slug, SalesChannelPartnersQuery query, CancellationToken ct = default)
    {
        var (partner, role, error) = await ResolveAsync(slug, ct);
        if (error != null) return ApiResult<SalesChannelPartnersPageDto>.Fail(error);

        query.Page = query.Page < 1 ? 1 : query.Page;
        query.PageSize = query.PageSize is < 1 or > 100 ? 10 : query.PageSize;

        try
        {
            var q = _db.Users.AsNoTracking().Where(u => u.RoleId == role!.RoleId);
            if (!string.IsNullOrWhiteSpace(query.Search))
            {
                var s = query.Search.Trim().ToLower();
                var compact = s.Replace(" ", "");
                q = q.Where(u =>
                    u.Email.Contains(s)
                    || (u.FirstName + " " + u.LastName).Contains(s)
                    || u.UserCode.Contains(compact)
                    || (u.Phone != null && u.Phone.Contains(s))
                    || (u.Address.District != null && u.Address.District.Contains(s))
                    || (u.Address.State != null && u.Address.State.Contains(s)));
            }

            var status = NormalizeStatusFilter(query.Status);
            if (status != null)
                q = q.Where(u => u.Status == status);

            var total = await q.CountAsync(ct);
            var users = await q
                .OrderByDescending(u => u.CreatedAt)
                .ThenByDescending(u => u.Id)
                .Skip((query.Page - 1) * query.PageSize)
                .Take(query.PageSize)
                .ToListAsync(ct);

            var facts = await LoadFactsAsync(users, ct);
            return ApiResult<SalesChannelPartnersPageDto>.Ok(new SalesChannelPartnersPageDto(
                MapRole(partner.Slug, role!),
                users.Select(u => MapRow(u, facts.GetValueOrDefault(u.Id))).ToList(),
                total,
                query.Page,
                query.PageSize));
        }
        catch (Exception ex)
        {
            return ApiResult<SalesChannelPartnersPageDto>.Fail("Unable to load partners: " + ex.Message);
        }
    }

    public async Task<ApiResult<SalesChannelPartnerRowDto>> CreateAsync(
        string slug, CreateSalesChannelPartnerRequest request, CancellationToken ct = default)
    {
        var (partner, role, error) = await ResolveAsync(slug, ct);
        if (error != null) return ApiResult<SalesChannelPartnerRowDto>.Fail(error);

        var firstName = (request.FirstName ?? "").Trim();
        var lastName = (request.LastName ?? "").Trim();
        var email = NormalizeEmail(request.Email);
        var phone = (request.Phone ?? "").Trim();
        var password = request.Password ?? "";
        var prefix = partner.Prefix;

        if (prefix is RolePrefixes.DigitalMarketingPartner or RolePrefixes.FieldSalesPartner or RolePrefixes.FranchisePartner)
            return ApiResult<SalesChannelPartnerRowDto>.Fail("Send a registration link for this role. Do not set a password here.");

        if (firstName.Length == 0) return ApiResult<SalesChannelPartnerRowDto>.Fail("First name is required.");
        if (email.Length == 0 || !email.Contains('@')) return ApiResult<SalesChannelPartnerRowDto>.Fail("A valid email address is required.");

        var autoPassword = string.Equals(prefix, RolePrefixes.FieldSalesTeam, StringComparison.OrdinalIgnoreCase);
        if (autoPassword) password = AccountInviteService.GeneratedPassword();
        else if (password.Length < 6) return ApiResult<SalesChannelPartnerRowDto>.Fail("Password must be at least 6 characters long.");

        var conflict = await FindConflictAsync(null, email, phone, ct);
        if (conflict != null) return ApiResult<SalesChannelPartnerRowDto>.Fail(conflict);

        var hash = _passwordHasher.Hash(password);
        var user = new User
        {
            RoleId = role!.RoleId,
            Email = email,
            Phone = phone,
            FirstName = firstName,
            LastName = lastName,
            Address = new UserAddress
            {
                District = (request.District ?? "").Trim(),
                State = (request.State ?? "").Trim(),
            },
            Password = hash,
            Status = "ACTIVE",
            OnboardingStage = string.Equals(prefix, RolePrefixes.PrintShopPartner, StringComparison.OrdinalIgnoreCase)
                ? OnboardingStage.PaymentDue
                : OnboardingStage.ReadyToSell,
            OnboardingStageAt = AppClock.Now,
            CreatedAt = AppClock.Now,
            UpdatedAt = AppClock.Now,
        };
        _db.Users.Add(user);
        await _db.SaveChangesAsync(ct);

        var message = $"{role.RoleName} added successfully.";
        try
        {
            await SendWelcomeAsync(role, user.FullName, email, prefix, ct);
        }
        catch
        {
            message = $"{role.RoleName} created, but welcome email could not be sent.";
        }

        return ApiResult<SalesChannelPartnerRowDto>.Ok(MapRow(user, null), message);
    }

    public Task<ApiResult> InviteAsync(string slug, string email, int? invitedByUserId, CancellationToken ct = default)
    {
        return InviteCoreAsync(slug, email, invitedByUserId, ct);
    }

    private async Task<ApiResult> InviteCoreAsync(string slug, string email, int? invitedByUserId, CancellationToken ct)
    {
        var (partner, _, error) = await ResolveAsync(slug, ct);
        if (error != null) return ApiResult.Fail(error);
        return await _invites.SendPartnerInviteAsync(email, partner.Prefix, invitedByUserId, ct);
    }

    public async Task<ApiResult<SalesChannelPartnerRowDto>> UpdateAsync(
        string slug, int id, UpdateSalesChannelPartnerRequest request, CancellationToken ct = default)
    {
        var (_, role, error) = await ResolveAsync(slug, ct);
        if (error != null) return ApiResult<SalesChannelPartnerRowDto>.Fail(error);

        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == id && u.RoleId == role!.RoleId, ct);
        if (user == null) return ApiResult<SalesChannelPartnerRowDto>.Fail($"{role!.RoleName} not found");

        var firstName = (request.FirstName ?? "").Trim();
        var lastName = (request.LastName ?? "").Trim();
        var email = NormalizeEmail(request.Email);
        var phone = (request.Phone ?? "").Trim();

        if (firstName.Length == 0) return ApiResult<SalesChannelPartnerRowDto>.Fail("First name is required.");
        if (email.Length == 0 || !email.Contains('@')) return ApiResult<SalesChannelPartnerRowDto>.Fail("A valid email address is required.");

        var conflict = await FindConflictAsync(user.Id, email, phone, ct);
        if (conflict != null) return ApiResult<SalesChannelPartnerRowDto>.Fail(conflict);

        await _db.StageUserEmailChangeAsync(user.Email, email, ct);
        user.FirstName = firstName;
        user.LastName = lastName;
        user.Email = email;
        user.Phone = phone;
        user.Address.District = (request.District ?? "").Trim();
        user.Address.State = (request.State ?? "").Trim();
        user.UpdatedAt = AppClock.Now;
        await _db.SaveChangesAsync(ct);

        return ApiResult<SalesChannelPartnerRowDto>.Ok(MapRow(user, null), $"{role!.RoleName} updated successfully.");
    }

    public async Task<ApiResult<SalesChannelPartnerRowDto>> ToggleStatusAsync(
        string slug, int id, ToggleSalesChannelPartnerStatusRequest request, CancellationToken ct = default)
    {
        var (_, role, error) = await ResolveAsync(slug, ct);
        if (error != null) return ApiResult<SalesChannelPartnerRowDto>.Fail(error);

        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == id && u.RoleId == role!.RoleId, ct);
        if (user == null) return ApiResult<SalesChannelPartnerRowDto>.Fail($"{role!.RoleName} not found");

        var requested = (request.NewStatus ?? "").Trim().ToUpperInvariant();
        user.Status = requested is "ACTIVE" or "INACTIVE"
            ? requested
            : string.Equals(user.Status, "ACTIVE", StringComparison.OrdinalIgnoreCase) ? "INACTIVE" : "ACTIVE";
        user.UpdatedAt = AppClock.Now;
        await _db.SaveChangesAsync(ct);

        return ApiResult<SalesChannelPartnerRowDto>.Ok(MapRow(user, null), "Status updated.");
    }

    public async Task<ApiResult> ResetPasswordAsync(
        string slug, int id, ResetSalesChannelPartnerPasswordRequest request, CancellationToken ct = default)
    {
        var (_, role, error) = await ResolveAsync(slug, ct);
        if (error != null) return ApiResult.Fail(error);

        var password = (request.NewPassword ?? "").Trim();
        if (password.Length < 6)
            return ApiResult.Fail("Please provide a valid password (minimum 6 characters).");

        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == id && u.RoleId == role!.RoleId, ct);
        if (user == null) return ApiResult.Fail($"{role!.RoleName} not found");

        var hash = _passwordHasher.Hash(password);
        user.Password = hash;
        user.UpdatedAt = AppClock.Now;
        await _db.SaveChangesAsync(ct);
        await NotifyPasswordChangedAsync(user, ct);
        return ApiResult.Ok("Password reset successfully.");
    }

    private async Task<((string Slug, string Prefix) Partner, Role? Role, string? Error)> ResolveAsync(
        string slug, CancellationToken ct)
    {
        var key = (slug ?? "").Trim().ToLowerInvariant();
        var partner = Partners.FirstOrDefault(p => p.Slug == key);
        if (partner.Slug == null) return (partner, null, "Unknown sales channel partner type.");

        var role = await _db.Roles.AsNoTracking()
            .Where(r => r.Prefix == partner.Prefix)
            .OrderBy(r => r.RoleId)
            .FirstOrDefaultAsync(ct);
        if (role == null)
            return (partner, null, $"Role with prefix '{partner.Prefix}' is missing in Role Management.");

        return (partner, role, null);
    }

    private async Task<string?> FindConflictAsync(int? excludeId, string email, string phone, CancellationToken ct)
    {
        // Soft-deleted users still hold the unique email index.
        var emailOwner = await _db.Users.IgnoreQueryFilters().AsNoTracking()
            .Where(u => (excludeId == null || u.Id != excludeId) && u.Email == email)
            .Select(u => new { RoleName = u.AssignedRole != null ? u.AssignedRole.RoleName : null })
            .FirstOrDefaultAsync(ct);
        if (emailOwner != null)
            return emailOwner.RoleName != null
                ? $"This email address is already registered as a {emailOwner.RoleName}. Please use a different email."
                : "This email address is already registered. Please use a different email.";

        if (phone.Length == 0) return null;

        var phoneTaken = await _db.Users.AsNoTracking()
            .AnyAsync(u => (excludeId == null || u.Id != excludeId) && u.Phone == phone, ct);
        return phoneTaken ? "This mobile number is already registered. Please use a different mobile number." : null;
    }

    private async Task SendWelcomeAsync(Role role, string name, string email, string prefix, CancellationToken ct)
    {
        var payment = "";
        var next = "Sign in and complete any steps shown in your Dashboard.";
        if (OnboardingAccess.PaysMembership(prefix))
        {
            var payUrl = $"{_app.MembershipPaymentUrl}?email={Uri.EscapeDataString(email)}";
            payment = EmailLibraryMessages.PaymentBlock(payUrl, OnboardingAccess.MembershipFeeLabel(prefix));
            next = "Pay your plan fee, then complete document verification from your Dashboard.";
        }

        await _mail.TrySendAsync(EmailLibraryCatalog.RegistrationWelcome, email, new Dictionary<string, string?>
        {
            ["first_name"] = EmailLibraryMessages.FirstWord(name),
            ["user_type"] = role.RoleName,
            ["next_steps_block"] = EmailLibraryMessages.Paragraph(next),
            ["login_link"] = _app.FranchiseeLoginUrl,
            ["payment_block"] = payment,
        }, ct: ct);
    }

    private Task<bool> NotifyPasswordChangedAsync(User user, CancellationToken ct)
    {
        var when = AppClock.Now;
        return _mail.TrySendAsync(EmailLibraryCatalog.PasswordChanged, user.Email, new Dictionary<string, string?>
        {
            ["first_name"] = string.IsNullOrWhiteSpace(user.FirstName) ? "there" : user.FirstName,
            ["change_date"] = EmailLibraryMessages.Date(when),
            ["change_time"] = EmailLibraryMessages.Time(when),
            ["device_block"] = "",
        }, ct: ct);
    }

    private static SalesChannelPartnerRoleDto MapRole(string slug, Role role) => new(
        slug,
        role.RoleId,
        role.RoleName,
        role.RoleDescription ?? "",
        role.Prefix ?? "",
        role.SalesType ?? "");

    private async Task<Dictionary<int, PartnerRowFacts>> LoadFactsAsync(IReadOnlyList<User> users, CancellationToken ct)
    {
        var map = users.ToDictionary(u => u.Id, _ => PartnerRowFacts.Empty);
        if (users.Count == 0) return map;

        var userIds = users.Select(u => u.Id).ToList();

        var referrerIds = users
            .Where(u => u.Referral.ReferrerUserId != null)
            .Select(u => u.Referral.ReferrerUserId!.Value)
            .Distinct()
            .ToList();
        var referrerCodes = referrerIds.Count == 0
            ? new Dictionary<int, string>()
            : await _db.Users.AsNoTracking()
                .Where(u => referrerIds.Contains(u.Id))
                .ToDictionaryAsync(u => u.Id, u => UserCodeGenerator.FormatDisplay(u.UserCode), ct);

        var referred = await _db.Users.AsNoTracking()
            .Where(u => u.Referral.ReferrerUserId != null && userIds.Contains(u.Referral.ReferrerUserId.Value))
            .Select(u => new { Referrer = u.Referral.ReferrerUserId!.Value, u.Id })
            .ToListAsync(ct);
        var referredByPartner = referred
            .GroupBy(r => r.Referrer)
            .ToDictionary(g => g.Key, g => g.Select(x => x.Id).Distinct().ToList());

        var ownerIds = userIds.Concat(referred.Select(r => r.Id)).Distinct().ToList();
        var cards = await _db.Cards.AsNoTracking()
            .Where(c =>
                (c.UserId != null && ownerIds.Contains(c.UserId.Value))
                || (c.FranchiseeUserId != null && userIds.Contains(c.FranchiseeUserId.Value)))
            .Select(c => new { c.Id, c.UserId, c.FranchiseeUserId })
            .ToListAsync(ct);
        var cardSales = await CardSales.ByCardIdAsync(_db, cards.Select(c => c.Id).ToList(), ct);

        var earnings = await _db.ReferralEarnings.AsNoTracking()
            .Where(r => r.ReferrerUserId != null && userIds.Contains(r.ReferrerUserId.Value))
            .Select(r => new { UserId = r.ReferrerUserId!.Value, r.Amount, r.Status })
            .ToListAsync(ct);
        var earningsByUser = earnings.GroupBy(r => r.UserId).ToDictionary(g => g.Key, g => g.ToList());
        var payouts = await GetPayoutTotalsAsync(userIds, ct);

        var docs = await _db.FranchiseVerifications.AsNoTracking()
            .Where(v => userIds.Contains(v.UserId))
            .OrderByDescending(v => v.Id)
            .Select(v => new { v.UserId, v.Status, v.DocumentPath })
            .ToListAsync(ct);
        var docByUser = new Dictionary<int, (string Status, string? Path)>();
        foreach (var doc in docs)
            docByUser.TryAdd(doc.UserId, (doc.Status, doc.DocumentPath));

        var deals = await (
            from d in _db.UserJoiningDeals.AsNoTracking()
            join j in _db.JoiningDeals.AsNoTracking() on d.JoiningDealId equals j.Id
            where userIds.Contains(d.UserId)
            orderby d.Id descending
            select new
            {
                d.UserId,
                d.StartDate,
                d.ExpiryDate,
                d.InvoiceId,
                Fees = j.Fees,
            }).ToListAsync(ct);
        var dealByUser = new Dictionary<int, (DateTime? Start, DateTime? Expiry, int? InvoiceId, decimal Fees)>();
        foreach (var deal in deals)
        {
            if (!dealByUser.ContainsKey(deal.UserId))
                dealByUser[deal.UserId] = (deal.StartDate, deal.ExpiryDate, deal.InvoiceId, deal.Fees);
        }

        var invoiceIds = dealByUser.Values.Where(d => d.InvoiceId != null).Select(d => d.InvoiceId!.Value).Distinct().ToList();
        var invoices = invoiceIds.Count == 0
            ? []
            : await _db.Invoices.AsNoTracking()
                .Where(i => invoiceIds.Contains(i.Id))
                .Select(i => new { i.Id, i.OriginalAmount, i.PromoDiscount, i.PromoCode, i.PaymentStatus, i.PaymentDate, i.InvoiceDate })
                .ToListAsync(ct);
        var invoiceById = invoices.ToDictionary(i => i.Id);
        var paidPlanInvoices = await _db.Invoices.AsNoTracking()
            .Where(i => i.UserId != null && userIds.Contains(i.UserId.Value) && i.CardId == null
                && (i.PaymentStatus == "Success" || i.PaymentStatus == "Paid"))
            .OrderByDescending(i => i.Id)
            .Select(i => new
            {
                UserId = i.UserId!.Value,
                i.Id,
                i.PaymentType,
                i.ServiceName,
                i.ReferenceNumber,
                i.PaymentDate,
                i.InvoiceDate,
                i.OriginalAmount,
                i.SubTotal,
                i.PromoDiscount,
                i.PromoCode,
                i.PlanName,
            })
            .ToListAsync(ct);
        var paidPlanByUser = new Dictionary<int, (int Id, DateTime PaidOn, decimal Fee, decimal Promo, string? Coupon, string? PlanName)>();
        foreach (var row in paidPlanInvoices)
        {
            if (paidPlanByUser.ContainsKey(row.UserId)) continue;
            if (!IsMembershipInvoice(row.PaymentType, row.ServiceName, row.ReferenceNumber)) continue;
            var fee = row.SubTotal > 0 ? row.SubTotal : row.OriginalAmount;
            paidPlanByUser[row.UserId] = (
                row.Id,
                row.PaymentDate ?? row.InvoiceDate,
                fee,
                row.PromoDiscount,
                row.PromoCode,
                row.PlanName);
        }

        var planMonths = await _db.PricingPlans.AsNoTracking()
            .Select(p => new { p.PlanName, p.ValidityMonths })
            .ToListAsync(ct);
        var monthsByPlan = new Dictionary<string, int?>(StringComparer.OrdinalIgnoreCase);
        foreach (var plan in planMonths)
        {
            if (!string.IsNullOrWhiteSpace(plan.PlanName))
                monthsByPlan.TryAdd(plan.PlanName.Trim(), plan.ValidityMonths);
        }

        var ownedInvoices = await _db.Invoices.AsNoTracking()
            .Where(i => i.UserId != null && userIds.Contains(i.UserId.Value))
            .Select(i => new { UserId = i.UserId!.Value, i.Id })
            .ToListAsync(ct);

        foreach (var user in users)
        {
            var referralSource = "Direct";
            if (user.Referral.ReferrerUserId is { } referrerId
                && referrerCodes.TryGetValue(referrerId, out var code)
                && !string.IsNullOrWhiteSpace(code))
                referralSource = code;
            else if (!string.IsNullOrWhiteSpace(user.Referral.ReferredBy))
                referralSource = "Ref: " + user.Referral.ReferredBy.Trim();

            referredByPartner.TryGetValue(user.Id, out var referredIds);
            referredIds ??= [];
            var soldCards = cards
                .Where(c => c.UserId is int ownerId
                            && referredIds.Contains(ownerId)
                            && CardSales.For(cardSales, c.Id).Paid
                            && CardSales.For(cardSales, c.Id).PaidOn != null)
                .ToList();
            var totalSales = soldCards.Select(c => c.UserId).Distinct().Count();
            var totalSalesAmount = soldCards.Sum(c => CardSales.For(cardSales, c.Id).Amount ?? 0);
            var dbCount = cards.Count(c =>
                c.UserId == user.Id
                || c.FranchiseeUserId == user.Id
                || (c.UserId is { } ownerId && referredIds.Contains(ownerId)));

            earningsByUser.TryGetValue(user.Id, out var userEarnings);
            userEarnings ??= [];
            var earningTotal = userEarnings.Sum(e => e.Amount);
            var rejected = userEarnings.Count(e => string.Equals(e.Status, "Rejected", StringComparison.OrdinalIgnoreCase));
            var commission = earningTotal <= 0
                ? "Not Eligible"
                : userEarnings.Count > 0 && rejected == userEarnings.Count
                    ? "Rejected"
                    : "Eligible";

            var documentStatus = "Not Submitted";
            var documentTone = "neutral";
            string? pan = null, front = null, back = null;
            if (docByUser.TryGetValue(user.Id, out var doc))
            {
                documentStatus = MapDocumentStatus(doc.Status);
                documentTone = MapDocumentTone(documentStatus);
                (pan, front, back) = SplitDocuments(doc.Path);
            }

            var dateCreated = "";
            var expiry = "";
            var payment = "Unpaid";
            var planStatus = "InActive";
            decimal fees = 0;
            decimal promo = 0;
            var coupon = "";
            int? invoiceId = null;
            if (dealByUser.TryGetValue(user.Id, out var deal))
            {
                dateCreated = FormatDay(deal.Start);
                expiry = FormatDay(deal.Expiry);
                fees = deal.Fees;
                invoiceId = deal.InvoiceId;
                planStatus = deal.Expiry is { Year: > 1 } planExpiry && planExpiry.Date < AppClock.Today
                    ? "Expired on " + planExpiry.ToString("dd MMM yyyy", CultureInfo.InvariantCulture)
                    : "Active";
                if (deal.InvoiceId is int id && invoiceById.TryGetValue(id, out var invoice))
                {
                    fees = invoice.OriginalAmount;
                    promo = invoice.PromoDiscount;
                    coupon = invoice.PromoCode ?? "";
                    if (IsRejected(invoice.PaymentStatus))
                        payment = "Rejected";
                    else if (IsPaid(invoice.PaymentStatus))
                    {
                        var paidOn = invoice.PaymentDate ?? invoice.InvoiceDate;
                        payment = "Paid on " + paidOn.ToString("dd MMM yyyy", CultureInfo.InvariantCulture);
                    }
                }
            }

            if (!payment.StartsWith("Paid", StringComparison.OrdinalIgnoreCase)
                && !payment.Equals("Rejected", StringComparison.OrdinalIgnoreCase)
                && paidPlanByUser.TryGetValue(user.Id, out var paidPlan))
            {
                invoiceId = paidPlan.Id;
                fees = paidPlan.Fee;
                promo = paidPlan.Promo;
                coupon = paidPlan.Coupon ?? "";
                payment = "Paid on " + paidPlan.PaidOn.ToString("dd MMM yyyy", CultureInfo.InvariantCulture);
                dateCreated = FormatDay(paidPlan.PaidOn);
                int? validityMonths = null;
                if (!string.IsNullOrWhiteSpace(paidPlan.PlanName))
                    monthsByPlan.TryGetValue(paidPlan.PlanName.Trim(), out validityMonths);
                if (validityMonths is > 0)
                {
                    var planExpiry = paidPlan.PaidOn.Date.AddMonths(validityMonths.Value);
                    expiry = FormatDay(planExpiry);
                    planStatus = planExpiry.Date < AppClock.Today
                        ? "Expired on " + planExpiry.ToString("dd MMM yyyy", CultureInfo.InvariantCulture)
                        : "Active";
                }
                else
                {
                    expiry = "Lifetime";
                    planStatus = "Active";
                }
            }

            payouts.TryGetValue(user.Id, out var payout);
            var payoutStatus = BuildPayoutStatus(earningTotal, payout.Paid, payout.Last, userEarnings.Count, rejected);
            var partnerInvoiceId = ownedInvoices
                .Where(i => i.UserId == user.Id && i.Id != invoiceId)
                .Select(i => (int?)i.Id)
                .DefaultIfEmpty()
                .Max();

            var refund = user.RefundStatus;
            if (string.IsNullOrWhiteSpace(refund) || refund.Equals("None", StringComparison.OrdinalIgnoreCase))
                refund = "";

            map[user.Id] = new PartnerRowFacts(
                referralSource,
                dateCreated,
                expiry,
                payment,
                fees,
                FormatMoney(fees, true),
                promo,
                FormatMoney(promo, true),
                coupon,
                invoiceId,
                dbCount,
                documentStatus,
                documentTone,
                PublicDoc(pan),
                PublicDoc(front),
                PublicDoc(back),
                referredIds.Count,
                earningTotal,
                FormatMoney(earningTotal, false),
                commission,
                refund,
                planStatus,
                PlanPaymentLabel(payment),
                payoutStatus,
                partnerInvoiceId,
                totalSales,
                totalSalesAmount,
                FormatMoney(totalSalesAmount, true));
        }

        return map;
    }

    private string? PublicDoc(string? stored)
    {
        if (string.IsNullOrWhiteSpace(stored)) return null;
        var path = stored.Trim().Replace('\\', '/');
        if (path.StartsWith("http://", StringComparison.OrdinalIgnoreCase)
            || path.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
            return path;
        var baseUrl = (_app.SiteBaseUrl ?? "").TrimEnd('/');
        return string.IsNullOrWhiteSpace(baseUrl) ? path : baseUrl + "/" + path.TrimStart('/');
    }

    private static (string? Pan, string? Front, string? Back) SplitDocuments(string? documentPath)
    {
        if (string.IsNullOrWhiteSpace(documentPath)) return (null, null, null);
        var parts = documentPath.Split('|');
        string? At(int i) => parts.Length > i && !string.IsNullOrWhiteSpace(parts[i]) ? parts[i].Trim() : null;
        return (At(0), At(1), At(2));
    }

    private static string MapDocumentStatus(string? status) => (status ?? "").Trim().ToLowerInvariant() switch
    {
        "submitted" or "pending review" => "Submitted for Verification",
        "under review" => "Under Review",
        "approved" or "verified" => "Approved",
        "resubmission" or "resubmission required" or "resubmit" or "correction required" => "Correction Required",
        "rejected" => "Rejected",
        _ => "Not Submitted",
    };

    private static string MapDocumentTone(string label) => label switch
    {
        "Approved" => "ok",
        "Rejected" => "danger",
        "Submitted for Verification" or "Under Review" or "Correction Required" => "warn",
        _ => "neutral",
    };

    private static bool IsPaid(string? status) =>
        status != null && status.Trim().ToLowerInvariant() is "success" or "paid";

    /// <summary>Membership checkout stores the plan payment on the invoice, not on a joining deal.</summary>
    private static bool IsMembershipInvoice(string? paymentType, string? serviceName, string? reference)
    {
        var type = (paymentType ?? "").Trim();
        if (type.Equals(PlanCommissionValues.CategoryMembership, StringComparison.OrdinalIgnoreCase)
            || type.Equals(PlanCommissionValues.CategoryFranchise, StringComparison.OrdinalIgnoreCase)
            || type.Equals("franchisee", StringComparison.OrdinalIgnoreCase))
            return true;
        if (reference != null && reference.StartsWith("FRAN", StringComparison.OrdinalIgnoreCase))
            return true;
        return (serviceName ?? "").Trim() is "Franchisee Partner Plan Fees"
            or "Digital Marketing Partner Plan Fees"
            or "Field Sales Partner Plan Fees"
            or "Print Shop Partner Plan Fees"
            or "Membership Plan Fees"
            or "Franchisee Registration Fees"
            or "Franchisee Registration"
            or "DM Membership fees"
            or "Membership fees";
    }

    private static string FormatDay(DateTime? value) =>
        value is { Year: > 1 } date ? date.ToString("dd MMM yyyy", CultureInfo.InvariantCulture) : "";

    private static string FormatMoney(decimal amount, bool decimals)
    {
        var culture = CultureInfo.GetCultureInfo("en-IN");
        var text = decimals
            ? amount.ToString("N2", culture)
            : Math.Round(amount, 0).ToString("N0", culture);
        return "₹ " + text;
    }

    private static string FormatUserStatus(string? status)
    {
        if (string.Equals(status, "ACTIVE", StringComparison.OrdinalIgnoreCase)
            || string.Equals(status, "Active", StringComparison.OrdinalIgnoreCase))
            return "Active";
        return "InActive";
    }

    private static SalesChannelPartnerRowDto MapRow(User u, PartnerRowFacts? facts)
    {
        var status = (u.Status ?? "ACTIVE").ToUpperInvariant();
        var extra = facts ?? PartnerRowFacts.Empty;
        var joined = u.CreatedAt.Year < 2 ? "" : u.CreatedAt.ToString("dd MMM yyyy", CultureInfo.InvariantCulture);
        return new SalesChannelPartnerRowDto(
            u.Id,
            UserCodeGenerator.FormatDisplay(u.UserCode),
            u.FirstName,
            u.LastName,
            u.FullName,
            u.Email,
            u.Phone ?? "",
            u.Address.District ?? "",
            u.Address.State ?? "",
            status,
            status == "ACTIVE" ? "ok" : "danger",
            u.CreatedAt.Year < 2 ? "—" : u.CreatedAt.ToString("dd MMM yyyy", CultureInfo.InvariantCulture),
            joined,
            extra.ReferralSource,
            extra.DateCreatedDisplay,
            extra.ExpiryDateDisplay,
            FormatUserStatus(status),
            extra.UserPaymentStatus,
            extra.JoiningFees,
            extra.JoiningFeesDisplay,
            extra.PromoDiscount,
            extra.PromoDiscountDisplay,
            extra.CouponCode,
            extra.InvoiceId,
            extra.DbCount,
            extra.DocumentStatus,
            extra.DocumentStatusTone,
            extra.PanDocumentUrl,
            extra.FrontDocumentUrl,
            extra.BackDocumentUrl,
            extra.TotalReferred,
            extra.TotalReferralEarning,
            extra.TotalReferralEarningDisplay,
            extra.CommissionStatus,
            extra.RefundStatus,
            extra.PlanStatus,
            extra.PlanPaymentStatus,
            extra.PayoutStatus,
            extra.PartnerInvoiceId,
            extra.TotalSales,
            extra.TotalSalesAmount,
            extra.TotalSalesAmountDisplay);
    }

    private sealed record PartnerRowFacts(
        string ReferralSource,
        string DateCreatedDisplay,
        string ExpiryDateDisplay,
        string UserPaymentStatus,
        decimal JoiningFees,
        string JoiningFeesDisplay,
        decimal PromoDiscount,
        string PromoDiscountDisplay,
        string CouponCode,
        int? InvoiceId,
        int DbCount,
        string DocumentStatus,
        string DocumentStatusTone,
        string? PanDocumentUrl,
        string? FrontDocumentUrl,
        string? BackDocumentUrl,
        int TotalReferred,
        decimal TotalReferralEarning,
        string TotalReferralEarningDisplay,
        string CommissionStatus,
        string RefundStatus,
        string PlanStatus,
        string PlanPaymentStatus,
        string PayoutStatus,
        int? PartnerInvoiceId,
        int TotalSales,
        decimal TotalSalesAmount,
        string TotalSalesAmountDisplay)
    {
        public static PartnerRowFacts Empty { get; } = new(
            "Direct", "", "", "Unpaid", 0, "₹ 0.00", 0, "₹ 0.00", "", null, 0,
            "Not Submitted", "neutral", null, null, null, 0, 0, "₹ 0", "Not Eligible", "",
            "InActive", "Pending", "Pending", null, 0, 0, "₹ 0.00");
    }

    private async Task<Dictionary<int, (decimal Paid, DateTime? Last)>> GetPayoutTotalsAsync(
        IReadOnlyList<int> userIds, CancellationToken ct)
    {
        var map = new Dictionary<int, (decimal Paid, DateTime? Last)>();
        if (userIds.Count == 0) return map;
        try
        {
            var rows = await (
                from p in _db.ReferralPayments.AsNoTracking()
                join e in _db.ReferralEarnings.AsNoTracking() on p.ReferralEarningId equals e.Id
                where e.ReferrerUserId != null && userIds.Contains(e.ReferrerUserId.Value)
                group p by e.ReferrerUserId!.Value into g
                select new { UserId = g.Key, Paid = g.Sum(x => x.Amount), Last = g.Max(x => (DateTime?)x.PaymentDate) })
                .ToListAsync(ct);
            foreach (var row in rows)
                map[row.UserId] = (row.Paid, row.Last);
        }
        catch
        {
            // referral_payments may be missing in some environments
        }

        return map;
    }

    private static bool IsRejected(string? status) =>
        status != null && status.Trim().Equals("Rejected", StringComparison.OrdinalIgnoreCase);

    private static string PlanPaymentLabel(string payment)
    {
        if (payment.StartsWith("Paid", StringComparison.OrdinalIgnoreCase)) return payment;
        if (payment.Equals("Rejected", StringComparison.OrdinalIgnoreCase)) return "Rejected";
        return "Pending";
    }

    private static string BuildPayoutStatus(decimal earned, decimal paid, DateTime? paidOn, int earningCount, int rejectedCount)
    {
        if (earned > 0 && paid >= earned)
        {
            var date = paidOn?.ToString("dd MMM yyyy", CultureInfo.InvariantCulture)
                       ?? AppClock.Now.ToString("dd MMM yyyy", CultureInfo.InvariantCulture);
            return "Paid on " + date;
        }

        if (earningCount > 0 && rejectedCount == earningCount && paid <= 0)
            return "Rejected";

        return "Pending";
    }

    private static string? NormalizeStatusFilter(string? value)
    {
        if (string.IsNullOrWhiteSpace(value) || value.Equals("all", StringComparison.OrdinalIgnoreCase))
            return null;
        var v = value.Trim().ToUpperInvariant();
        return v is "ACTIVE" or "INACTIVE" ? v : null;
    }

    private static string NormalizeEmail(string? email) => (email ?? "").Trim().ToLowerInvariant();
}
