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
    public async Task<ApiResult<IReadOnlyList<InvoiceListItemDto>>> ListInvoicesForCardAsync(
        string email, int cardId, CancellationToken ct = default)
    {
        if (cardId <= 0) return ApiResult<IReadOnlyList<InvoiceListItemDto>>.Fail("Invalid card id.");
        var userId = await _db.FindUserIdAsync(email, ct);

        var owns = userId != null && await _db.Cards.AsNoTracking()
            .AnyAsync(c =>
                c.Id == cardId
                && (c.UserId == userId || c.FranchiseeUserId == userId), ct);
        if (!owns) return ApiResult<IReadOnlyList<InvoiceListItemDto>>.Fail("Access denied.");

        var rows = await _db.Invoices.AsNoTracking()
            .Where(i => i.CardId == cardId)
            .OrderByDescending(i => i.Id)
            .Select(i => new
            {
                i.Id,
                i.InvoiceNumber,
                i.InvoiceDate,
                Amount = i.TotalAmount,
                Status = i.PaymentType ?? "",
            })
            .ToListAsync(ct);

        IReadOnlyList<InvoiceListItemDto> list = rows.Select(r => new InvoiceListItemDto(
            r.Id, r.InvoiceNumber, FormatDate(r.InvoiceDate), r.Amount, r.Status)).ToList();
        return ApiResult<IReadOnlyList<InvoiceListItemDto>>.Ok(list);
    }

    public async Task<ApiResult<InvoiceDetailDto>> GetInvoiceAsync(string email, int invoiceId, CancellationToken ct = default)
    {
        var row = await _db.Invoices.AsNoTracking()
            .FirstOrDefaultAsync(i => i.Id == invoiceId, ct);

        if (row == null) return ApiResult<InvoiceDetailDto>.Fail("Invoice not found.");

        var userId = await _db.FindUserIdAsync(email, ct);
        var allowed = userId != null && row.UserId == userId;
        if (!allowed)
        {
            var cardOk = userId != null && row.CardId is > 0 && await _db.Cards.AsNoTracking()
                .AnyAsync(c =>
                    c.Id == row.CardId.Value
                    && (c.UserId == userId || c.FranchiseeUserId == userId), ct);
            if (!cardOk) return ApiResult<InvoiceDetailDto>.Fail("Access denied.");
        }

        return ApiResult<InvoiceDetailDto>.Ok(new InvoiceDetailDto(
            row.Id, row.InvoiceNumber, FormatDate(row.InvoiceDate),
            row.BillingName, row.UserEmail, row.BillingContact, row.ServiceName,
            row.TotalAmount, row.BillingGstNumber, "Use /html endpoint to download printable invoice."));
    }

    public async Task<ApiResult<BillingInvoicesDto>> GetBillingInvoicesAsync(string email, CancellationToken ct = default)
    {
        var userId = await _db.FindUserIdAsync(email, ct);
        if (userId == null) return ApiResult<BillingInvoicesDto>.Fail("User not found.");
        var emailKey = email.Trim().ToLowerInvariant();

        var rows = await _db.Invoices.AsNoTracking()
            .Where(i => i.UserId == userId || i.BillingEmail.ToLower() == emailKey)
            .OrderByDescending(i => i.InvoiceDate)
            .ThenByDescending(i => i.Id)
            .ToListAsync(ct);

        var membership = rows
            .Where(i => i.UserId == userId || string.Equals(i.BillingEmail, emailKey, StringComparison.OrdinalIgnoreCase))
            .Where(IsMembershipInvoice)
            .Select(i =>
            {
                var when = i.InvoiceDate.Year > 1 ? i.InvoiceDate : i.CreatedAt ?? AppClock.Now;
                var plan = FirstText(i.PlanName, i.ServiceName, "Membership");
                var validity = (i.PlanValidity ?? "").Trim();
                if (validity.Length > 0 && !plan.Contains(validity, StringComparison.OrdinalIgnoreCase))
                    plan = plan + " – " + validity;
                return new MembershipInvoiceRowDto(
                    i.Id,
                    when.Year,
                    i.InvoiceNumber,
                    FormatDate(when) ?? "",
                    plan,
                    i.TotalAmount,
                    MembershipPaymentLabel(i.PaymentStatus));
            })
            .ToList();

        var self = rows
            .Where(i => i.UserId == userId && i.PaymentType == ReferralCommissionRules.PaymentType)
            .Select(i =>
            {
                var status = string.IsNullOrWhiteSpace(i.PayoutStatus) ? i.PaymentStatus : i.PayoutStatus;
                if (!PayoutWorkflowStatus.ShownToPartner(status)) return null;
                var doc = ReferralCommissionInvoiceFactory.Read(i.CommissionSnapshot);
                var when = i.InvoiceDate.Year > 1 ? i.InvoiceDate : i.CreatedAt ?? AppClock.Now;
                return new SelfInvoiceRowDto(
                    i.Id,
                    i.InvoiceNumber,
                    doc?.InvoiceDate ?? FormatDate(when) ?? "",
                    doc?.EarningsPeriod ?? i.ServiceDescription ?? "",
                    doc?.FinancialYear ?? "",
                    doc?.NetPayable ?? i.FinalAmount,
                    status ?? "");
            })
            .Where(row => row != null)
            .Cast<SelfInvoiceRowDto>()
            .ToList();

        return ApiResult<BillingInvoicesDto>.Ok(new BillingInvoicesDto(membership, self));
    }

    private static bool IsMembershipInvoice(Invoice invoice)
    {
        if (string.Equals(invoice.PaymentType, ReferralCommissionRules.PaymentType, StringComparison.Ordinal))
            return false;
        if (string.Equals(invoice.PaymentType, PlanCommissionValues.CategoryDbProfile, StringComparison.OrdinalIgnoreCase))
            return false;
        if (string.Equals(invoice.PaymentType, PlanCommissionValues.CategoryMembership, StringComparison.OrdinalIgnoreCase)
            || string.Equals(invoice.PaymentType, "franchisee", StringComparison.OrdinalIgnoreCase))
            return true;

        var service = (invoice.ServiceName ?? "").Trim();
        if (service is "Franchisee Registration Fees" or "Franchisee Registration"
            or "DM Membership fees" or "Franchisee Partner Plan Fees"
            or "Digital Marketing Partner Plan Fees" or "Field Sales Partner Plan Fees"
            or "Print Shop Partner Plan Fees" or "Membership Plan Fees" or "Membership fees")
            return true;

        return (invoice.ReferenceNumber ?? "").StartsWith("FRAN", StringComparison.OrdinalIgnoreCase);
    }

    private static string MembershipPaymentLabel(string? status) => (status ?? "").Trim().ToLowerInvariant() switch
    {
        "success" or "paid" => "Paid",
        "failed" => "Failed",
        "refunded" => "Refunded",
        "rejected" => "Rejected",
        _ => "Pending",
    };

    private static string FirstText(params string?[] values)
    {
        foreach (var value in values)
        {
            var text = (value ?? "").Trim();
            if (text.Length > 0) return text;
        }
        return "";
    }

    public async Task<ApiResult<InvoiceHtmlResult>> GetInvoiceHtmlAsync(string email, int invoiceId, CancellationToken ct = default)
    {
        var detail = await GetInvoiceAsync(email, invoiceId, ct);
        if (!detail.Success) return ApiResult<InvoiceHtmlResult>.Fail(detail.Message ?? "Access denied.");
        return await _invoices.GetInvoiceHtmlByIdAsync(invoiceId, ct);
    }

    public async Task<ApiResult<InvoiceHtmlResult>> GetFranchiseInvoiceHtmlAsync(string email, CancellationToken ct = default)
    {
        var user = await FindUserAsync(email, ct);
        if (user == null) return ApiResult<InvoiceHtmlResult>.Fail("User not found.");
        if (user.LoginRole != UserRole.Franchisee)
            return ApiResult<InvoiceHtmlResult>.Fail("Franchisee invoice is only available for franchisee accounts.");

        var (_, invoiceId) = await FranchiseInvoiceFactsAsync(user.Id, email, ct);
        if (!invoiceId.HasValue)
            return ApiResult<InvoiceHtmlResult>.Fail("Invoice will be available only after franchise agreement payment verification.");

        return await _invoices.GetInvoiceHtmlByIdAsync(invoiceId.Value, ct);
    }
}
