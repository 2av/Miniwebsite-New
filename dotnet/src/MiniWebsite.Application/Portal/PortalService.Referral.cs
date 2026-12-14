using System.Globalization;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Options;
using MiniWebsite.Application.Admin.EmailTemplates;
using MiniWebsite.Application.Admin.Invoices;
using MiniWebsite.Application.Admin.KitManagement;
using MiniWebsite.Application.Admin.KitManagement.Dtos;
using MiniWebsite.Application.Common;
using MiniWebsite.Application.Common.Extensions;
using MiniWebsite.Application.Common.Interfaces;
using MiniWebsite.Application.Common.Models;
using MiniWebsite.Application.Common.Options;
using MiniWebsite.Application.Portal.Dtos;
using MiniWebsite.Application.Uploads;
using MiniWebsite.Domain.Entities;
using MiniWebsite.Domain.Enums;
using MiniWebsite.Domain.Common;

namespace MiniWebsite.Application.Portal;

public partial class PortalService
{
    public async Task<ApiResult<ReferralPageDto>> GetReferralAsync(string email, CancellationToken ct = default)
    {
        var user = await FindUserAsync(email, ct);
        if (user == null) return ApiResult<ReferralPageDto>.Fail("User not found.");
        if (!PortalMenu.AllowsReferralArea(user))
            return ApiResult<ReferralPageDto>.Fail("You do not have access to this page.");
        await _payouts.EnsureDueAsync(user.Id, ct);

        var isTeam = PortalMenu.IsSalesDetails(user.AssignedRole?.Prefix);

        var earnings = await _db.ReferralEarnings.AsNoTracking()
            .Where(re => re.ReferrerUserId == user.Id)
            .ToListAsync(ct);

        var pendingAmount = earnings.Where(e => e.Status == "Pending").Sum(e => e.Amount);
        var totalEarning = earnings.Sum(e => e.Amount);

        var referredIdsFromUsers = await _db.Users.AsNoTracking()
            .Where(u => u.Referral.ReferrerUserId == user.Id)
            .Select(u => u.Id)
            .ToListAsync(ct);

        var allReferredKeys = earnings
            .Select(e => ReferredKey.From(e.ReferredUserId, e.ReferredEmail))
            .Where(k => k.UserId != null || k.Email.Length > 0)
            .Concat(referredIdsFromUsers.Select(id => ReferredKey.From(id, null)))
            .Distinct()
            .Take(500)
            .ToList();

        var allReferredIds = allReferredKeys
            .Where(k => k.UserId != null)
            .Select(k => k.UserId!.Value)
            .ToList();

        var userById = allReferredIds.Count == 0
            ? new Dictionary<int, Domain.Entities.User>()
            : await _db.Users.AsNoTracking()
                .Where(u => allReferredIds.Contains(u.Id))
                .ToDictionaryAsync(u => u.Id, ct);

        var cards = allReferredIds.Count == 0
            ? new List<Domain.Entities.Card>()
            : await _db.Cards.AsNoTracking()
                .Where(c => c.UserId != null && allReferredIds.Contains(c.UserId.Value))
                .OrderByDescending(c => c.Id)
                .ToListAsync(ct);

        var cardByUser = new Dictionary<int, Domain.Entities.Card>();
        foreach (var c in cards)
            cardByUser.TryAdd(c.UserId!.Value, c);

        var linkedInvoiceIds = earnings.Where(e => e.InvoiceId != null).Select(e => e.InvoiceId!.Value).Distinct().ToList();
        var cardIds = cards.Select(c => c.Id).ToList();
        var invoiceRows = await _db.Invoices.AsNoTracking()
            .Where(i =>
                i.UserId == user.Id
                || (i.CardId != null && cardIds.Contains(i.CardId.Value))
                || (i.UserId != null && allReferredIds.Contains(i.UserId.Value))
                || linkedInvoiceIds.Contains(i.Id))
            .Select(i => new
            {
                i.Id,
                i.UserId,
                i.CardId,
                i.InvoiceDate,
                i.ServiceName,
                i.PlanName,
                i.PaymentStatus,
                i.PaymentDate,
                i.TotalAmount,
            })
            .ToListAsync(ct);

        var cardSales = CardSales.FromRows(invoiceRows
            .Where(i => i.CardId != null && cardIds.Contains(i.CardId.Value))
            .Select(i => new InvoiceSaleRow(i.CardId!.Value, i.Id, i.PaymentStatus, i.PaymentDate, i.TotalAmount)));
        var orderFacts = invoiceRows
            .Where(i =>
                (i.UserId != null && allReferredIds.Contains(i.UserId.Value))
                || linkedInvoiceIds.Contains(i.Id))
            .Select(i => new ReferralOrderFact(
                i.Id,
                i.UserId,
                i.InvoiceDate,
                i.ServiceName,
                i.PlanName,
                i.PaymentStatus))
            .ToList();
        var ordersByUser = orderFacts
            .Where(i => i.UserId != null)
            .GroupBy(i => i.UserId!.Value)
            .ToDictionary(g => g.Key, g => g.Select(i => (i.Id, i.InvoiceDate)).ToList());
        var orderById = orderFacts.ToDictionary(i => i.Id);

        var earningIds = earnings.Select(e => e.Id).ToList();
        var paymentRows = earningIds.Count == 0
            ? []
            : await _db.ReferralPayments.AsNoTracking()
                .Where(p => earningIds.Contains(p.ReferralEarningId))
                .Select(p => new { p.ReferralEarningId, p.Amount, p.PaymentDate })
                .ToListAsync(ct);
        var paymentsByEarning = paymentRows
            .GroupBy(p => p.ReferralEarningId)
            .ToDictionary(g => g.Key, g => (Paid: g.Sum(x => x.Amount), Last: (DateTime?)g.Max(x => x.PaymentDate)));

        var paidCardIds = invoiceRows
            .Where(i => i.CardId != null && CardSales.ExactPaid(i.PaymentStatus))
            .Select(i => i.CardId!.Value)
            .ToHashSet();
        var paidCardUsers = cards
            .Where(c => c.UserId != null && paidCardIds.Contains(c.Id))
            .Select(c => c.UserId!.Value)
            .ToHashSet();
        var partnerInvoices = invoiceRows
            .Where(i => i.UserId == user.Id)
            .Select(i => new PartnerInvoicePick(i.Id, i.PaymentStatus))
            .ToList();

        var earningByReferred = earnings
            .GroupBy(e => ReferredKey.From(e.ReferredUserId, e.ReferredEmail))
            .ToDictionary(g => g.Key, g => g.OrderByDescending(x => x.Id).First());

        var referredRows = BuildRows(
            user,
            allReferredKeys,
            userById,
            cardByUser,
            earningByReferred,
            cardSales,
            paymentsByEarning,
            ordersByUser,
            orderById,
            paidCardUsers,
            earnings,
            partnerInvoices);

        referredRows = referredRows
            .OrderByDescending(r => r.ReferralId)
            .ThenByDescending(r => TryParseDate(r.ReferralDate) ?? DateTime.MinValue)
            .ToList();

        var totalSales = 0;
        var totalMwCreated = 0;
        if (isTeam)
        {
            totalSales = referredRows
                .Where(r => !string.IsNullOrWhiteSpace(r.UserEmail)
                            && string.Equals(r.DPaymentStatus, "Success", StringComparison.OrdinalIgnoreCase))
                .Select(r => r.UserEmail!.Trim().ToLowerInvariant())
                .Distinct()
                .Count();

            totalMwCreated = referredRows.Count(r => r.CardId is > 0);
        }

        var bankEntity = await _db.UserBankDetails.AsNoTracking()
            .FirstOrDefaultAsync(b => b.UserId == user.Id, ct);

        var bank = bankEntity == null
            ? null
            : new BankSql
            {
                BankName = bankEntity.BankName,
                AccountHolder = bankEntity.AccountHolderName,
                AccountNumber = bankEntity.AccountNumber,
                IfscCode = bankEntity.IfscCode,
                UpiId = bankEntity.UpiId,
                UpiName = bankEntity.UpiName,
            };

        var bankComplete = !string.IsNullOrWhiteSpace(bank?.BankName)
            && !string.IsNullOrWhiteSpace(bank?.AccountHolder)
            && !string.IsNullOrWhiteSpace(bank?.AccountNumber)
            && !string.IsNullOrWhiteSpace(bank?.IfscCode)
            && !string.IsNullOrWhiteSpace(bank?.UpiId)
            && !string.IsNullOrWhiteSpace(bank?.UpiName);

        var registered = referredRows.Where(r => r.UserId is > 0).ToList();
        var successfulReferrals = registered.Count(r => r.CustomerPaid);
        var pendingReferrals = registered.Count - successfulReferrals;
        var eligibleCommission = registered
            .Where(r => r.CustomerPaid && r.CommissionStatus == "Eligible")
            .Sum(r => r.Amount);

        var code = user.Referral.ReferralCode ?? "";
        var link = string.IsNullOrWhiteSpace(code) ? "" : $"/registration/customer?ref={code}";
        var role = RoleApi(user.LoginRole);
        var pageTitle = isTeam ? "Sales Details" : "Referral Details";

        var referredUsers = referredRows.Select(MapReferredUserRow).ToList();
        var legacyEarnings = referredRows
            .Where(r => r.ReferralId > 0)
            .Select(e => new ReferralEarningRowDto(
                e.ReferralId,
                e.ReferredEmail,
                e.Status,
                e.Amount,
                FormatDate(e.ReferralDate),
                e.Status))
            .ToList();

        return ApiResult<ReferralPageDto>.Ok(new ReferralPageDto(
            role,
            isTeam,
            pageTitle,
            code,
            link,
            pendingAmount,
            totalEarning,
            registered.Count,
            totalSales,
            totalMwCreated,
            bankComplete,
            new BankDetailsDto(
                bank?.BankName, bank?.AccountHolder, bank?.AccountNumber,
                bank?.IfscCode, bank?.UpiId, bank?.UpiName),
            referredUsers,
            legacyEarnings,
            successfulReferrals,
            pendingReferrals,
            eligibleCommission));
    }

    internal sealed record PartnerInvoicePick(int Id, string? PaymentStatus);

    internal static List<ReferredUserSql> BuildRows(
        User referrer,
        IReadOnlyList<ReferredKey> keys,
        IReadOnlyDictionary<int, User> userById,
        IReadOnlyDictionary<int, Card> cardByUser,
        IReadOnlyDictionary<ReferredKey, ReferralEarning> earningByReferred,
        IReadOnlyDictionary<int, CardSale> cardSales,
        IReadOnlyDictionary<int, (decimal Paid, DateTime? Last)> paymentsByEarning,
        IReadOnlyDictionary<int, List<(int Id, DateTime InvoiceDate)>> ordersByUser,
        IReadOnlyDictionary<int, ReferralOrderFact> orderById,
        IReadOnlySet<int> paidCardUsers,
        IReadOnlyList<ReferralEarning> earnings,
        IReadOnlyList<PartnerInvoicePick> partnerInvoices)
    {
        var referredRows = new List<ReferredUserSql>();
        foreach (var key in keys)
        {
            User? ud = null;
            Card? dc = null;
            if (key.UserId is int referredId)
            {
                userById.TryGetValue(referredId, out ud);
                cardByUser.TryGetValue(referredId, out dc);
            }
            earningByReferred.TryGetValue(key, out var re);
            var sale = dc == null ? CardSale.Unpaid : CardSales.For(cardSales, dc.Id);
            var amount = re?.Amount ?? 0;
            paymentsByEarning.TryGetValue(re?.Id ?? 0, out var pay);

            ReferralOrderFact? order = null;
            if (re != null)
            {
                var candidates = re.ReferredUserId is int orderUserId
                    ? ordersByUser.GetValueOrDefault(orderUserId) ?? []
                    : [];
                var orderId = ReferralOrderMatching.ResolveInvoiceId(re.InvoiceId, re.ReferralDate, candidates);
                if (orderId is int resolvedId)
                    orderById.TryGetValue(resolvedId, out order);
            }

            var customerPaid = sale.Paid
                || (ud != null && paidCardUsers.Contains(ud.Id))
                || (order != null && CardSales.IsPaid(order.PaymentStatus))
                || string.Equals(re?.Status, "Paid", StringComparison.OrdinalIgnoreCase)
                || pay.Paid > 0;
            var isRejected = string.Equals(re?.Status, "Rejected", StringComparison.OrdinalIgnoreCase);
            var referralLocked = !OnboardingAccess.ReferralUnlocked(
                referrer.AssignedRole?.Prefix, OnboardingAccess.EffectiveReferralEligibleAt(referrer), AppClock.Now);
            var commission = isRejected
                ? "Rejected"
                : amount <= 0 || !customerPaid || referralLocked
                    ? "Not Eligible"
                    : "Eligible";
            var pending = Math.Max(0, amount - pay.Paid);
            var isPaid = string.Equals(re?.Status, "Paid", StringComparison.OrdinalIgnoreCase)
                         || (amount > 0 && pending <= 0);
            string payout;
            if (isRejected && pay.Paid <= 0)
                payout = "Rejected";
            else if (isPaid)
            {
                var paidOn = re?.PaymentDate ?? (pay.Paid > 0 ? pay.Last : null);
                payout = "Paid on " + (paidOn ?? AppClock.Now).ToString("dd MMM yyyy", CultureInfo.InvariantCulture);
            }
            else
                payout = "Pending";

            var commissionGst = decimal.Round(amount * 0.18m, 2, MidpointRounding.AwayFromZero);
            var priorFy = re == null
                ? 0m
                : earnings
                    .Where(other => other.Id != re.Id && other.Amount > 0 && other.Status != "Rejected")
                    .Where(other =>
                    {
                        var saleDay = DateOnly.FromDateTime(re.ReferralDate);
                        var (fyStart, fyEnd) = ReferralCommissionRules.FinancialYearRange(saleDay);
                        var otherDay = DateOnly.FromDateTime(other.ReferralDate);
                        if (otherDay < fyStart || otherDay > fyEnd) return false;
                        return other.ReferralDate < re.ReferralDate
                            || (other.ReferralDate == re.ReferralDate && other.Id < re.Id);
                    })
                    .Sum(other => other.Amount);
            var tds = ReferralCommissionRules.TdsFor(priorFy, amount);
            var partnerInvoice = partnerInvoices
                .Where(i => i.Id != order?.Id)
                .OrderByDescending(i => i.Id)
                .FirstOrDefault();
            var (approval, _) = PartnerInvoiceApproval(partnerInvoice?.PaymentStatus, partnerInvoice != null);
            var dbId = dc == null
                ? ""
                : UserCodeGenerator.FormatDbId(string.IsNullOrWhiteSpace(dc.DbCode) ? dc.Slug : dc.DbCode);

            referredRows.Add(new ReferredUserSql
            {
                ReferralId = re?.Id ?? 0,
                ReferredEmail = re?.ReferredEmail ?? ud?.Email,
                ReferralDate = (re?.ReferralDate ?? ud?.CreatedAt)?.ToString("o", CultureInfo.InvariantCulture),
                Amount = amount,
                Status = re?.Status ?? "Pending",
                PaymentDate = re?.PaymentDate?.ToString("o", CultureInfo.InvariantCulture),
                IsCollaboration = re?.IsCollaboration ?? "NO",
                UserId = ud?.Id,
                ReferredUserCode = ud == null ? "" : UserCodeGenerator.FormatDisplay(ud.UserCode),
                ReferredRole = ud == null ? null : RoleApi(ud.LoginRole),
                UserEmail = ud?.Email,
                UserContact = ud?.Phone,
                UserName = ud?.FullName,
                JoinedOn = ud?.CreatedAt,
                CardId = dc?.Id,
                DbId = dbId,
                CardStatus = dc?.CardStatus,
                CardUploadedDate = dc?.CreatedAt?.ToString("o", CultureInfo.InvariantCulture),
                CardValidityDate = dc?.ValidityDate?.ToString("o", CultureInfo.InvariantCulture),
                ComplimentaryEnabled = dc?.ComplimentaryEnabled,
                DPaymentStatus = dc == null ? null : sale.Paid ? "Success" : sale.Status,
                DPaymentDate = dc == null ? null : sale.PaidOn?.ToString("o", CultureInfo.InvariantCulture),
                FUserEmail = dc?.FranchiseeEmail,
                OrderDescription = order == null ? "" : DescribeOrder(order.ServiceName, order.PlanName),
                CustomerPaid = customerPaid,
                CommissionStatus = commission,
                PayableAmount = amount + commissionGst - tds,
                PartnerInvoiceId = partnerInvoice?.Id,
                PartnerInvoiceApproval = approval,
                SbPayoutStatus = payout,
            });
        }

        return referredRows;
    }

    public async Task<ApiResult> SaveBankDetailsAsync(SaveBankDetailsRequest request, CancellationToken ct = default)
    {
        var email = request.Email.Trim().ToLowerInvariant();
        var bankUser = await FindUserAsync(email, ct);
        if (bankUser == null) return ApiResult.Fail("No account found for this email.");
        if (!PortalMenu.AllowsReferralArea(bankUser.AssignedRole?.Prefix))
            return ApiResult.Fail("You do not have access to this page.");

        if (string.IsNullOrWhiteSpace(request.BankName) || string.IsNullOrWhiteSpace(request.AccountHolder)
            || string.IsNullOrWhiteSpace(request.AccountNumber) || string.IsNullOrWhiteSpace(request.IfscCode)
            || string.IsNullOrWhiteSpace(request.UpiId) || string.IsNullOrWhiteSpace(request.UpiName))
            return ApiResult.Fail("All fields are mandatory. Please fill all the required fields.");

        var userId = await _db.Users.AsNoTracking()
            .Where(u => u.Email == email)
            .Select(u => (int?)u.Id)
            .FirstOrDefaultAsync(ct);
        if (userId == null)
            return ApiResult.Fail("No account found for this email.");

        var entity = await _db.UserBankDetails.FirstOrDefaultAsync(b => b.UserId == userId, ct);
        var now = AppClock.Now;

        if (entity != null)
        {
            entity.BankName = request.BankName.Trim();
            entity.AccountHolderName = request.AccountHolder.Trim();
            entity.AccountNumber = request.AccountNumber.Trim();
            entity.IfscCode = request.IfscCode.Trim();
            entity.UpiId = request.UpiId.Trim();
            entity.UpiName = request.UpiName.Trim();
            entity.UpdatedAt = now;
            await _db.SaveChangesAsync(ct);
            return ApiResult.Ok("Bank details updated successfully!");
        }

        _db.UserBankDetails.Add(new Domain.Entities.UserBankDetails
        {
            UserId = userId.Value,
            BankName = request.BankName.Trim(),
            AccountHolderName = request.AccountHolder.Trim(),
            AccountNumber = request.AccountNumber.Trim(),
            IfscCode = request.IfscCode.Trim(),
            UpiId = request.UpiId.Trim(),
            UpiName = request.UpiName.Trim(),
            CreatedAt = now,
            UpdatedAt = now,
        });
        await _db.SaveChangesAsync(ct);
        return ApiResult.Ok("Bank details saved successfully!");
    }
}
