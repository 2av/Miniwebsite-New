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
    public async Task<ApiResult<CustomerTrackerPageDto>> ListCustomersAsync(
        string ownerEmail, string? search = null, string? list = null, CancellationToken ct = default)
    {
        var user = await FindUserAsync(ownerEmail, ct);
        if (user == null) return ApiResult<CustomerTrackerPageDto>.Fail("User not found.");
        if (!PortalMenu.Allows(user, PortalMenu.Customers))
            return ApiResult<CustomerTrackerPageDto>.Fail("You do not have access to this page.");

        var referralList = string.Equals(list, "referral", StringComparison.OrdinalIgnoreCase);
        if (referralList)
            await ReferralCustomerStore.SyncRegisteredAsync(_db, user, ct);

        var role = RoleApi(user.LoginRole);
        var collaboration = user.Referral.CollaborationEnabled;
        var canTeam = user.LoginRole is UserRole.Team or UserRole.Franchisee
            || (user.LoginRole == UserRole.Customer && collaboration);
        var variant = canTeam ? "team" : "customer";
        var showApproachedFor = variant == "team" && user.LoginRole != UserRole.Franchisee;

        try
        {
            var q = search?.Trim() ?? "";
            var customersQuery = _db.Customers.AsNoTracking()
                .Where(c => c.OwnerUserId == user.Id && c.OwnerRole == role);
            if (referralList)
                customersQuery = customersQuery.Where(c => c.Source == ReferralCustomerStore.Source);
            else if (string.Equals(list, "business", StringComparison.OrdinalIgnoreCase))
                customersQuery = customersQuery.Where(c => c.Source != ReferralCustomerStore.Source);

            if (!string.IsNullOrEmpty(q))
            {
                var like = q.ToLowerInvariant();
                customersQuery = customersQuery.Where(c =>
                    c.CustomerName.ToLower().Contains(like)
                    || c.PhoneNumber.ToLower().Contains(like)
                    || (c.EmailId != null && c.EmailId.ToLower().Contains(like))
                    || (c.CompanyName != null && c.CompanyName.ToLower().Contains(like))
                    || c.Source.ToLower().Contains(like)
                    || (c.Website != null && c.Website.ToLower().Contains(like))
                    || (c.AddressLine1 != null && c.AddressLine1.ToLower().Contains(like))
                    || (c.AreaCity != null && c.AreaCity.ToLower().Contains(like))
                    || (c.Comments != null && c.Comments.ToLower().Contains(like))
                    || (c.LabelTag != null && c.LabelTag.ToLower().Contains(like))
                    || c.Status.ToLower().Contains(like)
                    || (c.BusinessType != null && c.BusinessType.ToLower().Contains(like))
                    || (c.ApproachedFor != null && c.ApproachedFor.ToLower().Contains(like))
                    || (c.FollowupMethod != null && c.FollowupMethod.ToLower().Contains(like)));
            }

            var rows = await customersQuery
                .OrderByDescending(c => c.Id)
                .Take(500)
                .Select(c => new
                {
                    c.Id,
                    c.CustomerName,
                    c.PhoneNumber,
                    c.EmailId,
                    c.CompanyName,
                    c.Website,
                    c.AddressLine1,
                    c.AreaCity,
                    c.Comments,
                    c.LabelTag,
                    c.Source,
                    c.Status,
                    c.BusinessType,
                    c.ApproachedFor,
                    c.FollowupMethod,
                    c.CreatedAt,
                    c.UpdatedAt,
                    c.LastSharedAt,
                    LastFollowupAt = c.Followups
                        .Where(f => f.OwnerUserId == c.OwnerUserId && f.OwnerRole == c.OwnerRole)
                        .Select(f => (DateTime?)f.FollowupDatetime)
                        .Max(),
                })
                .ToListAsync(ct);

            var businessTypes = await LoadBusinessTypeOptionsAsync(ct);

            return ApiResult<CustomerTrackerPageDto>.Ok(new CustomerTrackerPageDto(
                variant,
                showApproachedFor,
                role,
                user.Id,
                businessTypes,
                rows.Select(r => MapCustomerRow(
                    r.Id, r.CustomerName, r.PhoneNumber, r.EmailId, r.CompanyName, r.Website,
                    r.AddressLine1, r.AreaCity, r.Comments, r.LabelTag, r.Source, r.Status,
                    r.BusinessType, r.ApproachedFor, r.FollowupMethod,
                    r.CreatedAt, r.UpdatedAt, r.LastSharedAt, r.LastFollowupAt)).ToList()));
        }
        catch (Exception ex)
        {
            return ApiResult<CustomerTrackerPageDto>.Fail("Unable to load customers: " + ex.Message);
        }
    }

    public async Task<ApiResult<CustomerManagerRowDto>> SaveCustomerAsync(SaveCustomerRequest request, CancellationToken ct = default)
    {
        var user = await FindUserAsync(request.OwnerEmail, ct);
        if (user == null) return ApiResult<CustomerManagerRowDto>.Fail("User not found.");
        if (!PortalMenu.Allows(user, PortalMenu.Customers))
            return ApiResult<CustomerManagerRowDto>.Fail("You do not have access to this page.");

        var name = (request.CustomerName ?? "").Trim();
        var phone = PhoneDigits(request.PhoneNumber ?? "");
        if (string.IsNullOrWhiteSpace(name))
            return ApiResult<CustomerManagerRowDto>.Fail("Customer name is required.");
        if (string.IsNullOrWhiteSpace(phone) || phone.Length > 12)
            return ApiResult<CustomerManagerRowDto>.Fail("Valid phone number is required (max 12 digits).");

        var role = RoleApi(user.LoginRole);
        var collaboration = user.Referral.CollaborationEnabled;
        var isTeam = user.LoginRole is UserRole.Team or UserRole.Franchisee
            || (user.LoginRole == UserRole.Customer && collaboration);
        var showApproachedFor = isTeam && user.LoginRole != UserRole.Franchisee;

        var label = Limit((request.LabelTag ?? "").Trim(), 18);
        var source = Limit(string.IsNullOrWhiteSpace(request.Source) ? "Direct" : request.Source.Trim(), 18);
        var status = Limit(string.IsNullOrWhiteSpace(request.Status) ? "Followup required" : request.Status.Trim(), 40);
        var businessType = isTeam ? Limit((request.BusinessType ?? "").Trim(), 150) : "";
        var approachedFor = showApproachedFor ? Limit((request.ApproachedFor ?? "").Trim(), 150) : "";
        var followupMethod = isTeam ? Limit((request.FollowupMethod ?? "").Trim(), 150) : "";
        var emailId = (request.EmailId ?? "").Trim();
        var company = (request.CompanyName ?? "").Trim();
        var website = (request.Website ?? "").Trim();
        var line1 = (request.AddressLine1 ?? "").Trim();
        var areaCity = (request.AreaCity ?? "").Trim();
        var comments = (request.Comments ?? "").Trim();

        try
        {
            if (request.Id is > 0)
            {
                var entity = await _db.Customers.FirstOrDefaultAsync(
                    c => c.Id == request.Id.Value && c.OwnerUserId == user.Id && c.OwnerRole == role, ct);
                if (entity == null)
                    return ApiResult<CustomerManagerRowDto>.Fail("Customer not found.");

                if (!isTeam)
                {
                    entity.CustomerName = name;
                    entity.PhoneNumber = phone;
                }

                entity.LabelTag = label;
                entity.EmailId = emailId;
                entity.CompanyName = company;
                entity.Website = website;
                entity.Source = source;
                entity.Status = status;
                entity.AddressLine1 = line1;
                entity.AreaCity = areaCity;
                entity.Comments = comments;
                entity.BusinessType = businessType;
                entity.ApproachedFor = approachedFor;
                entity.FollowupMethod = followupMethod;
                entity.UpdatedAt = AppClock.Now;
            }
            else
            {
                _db.Customers.Add(new Domain.Entities.Customer
                {
                    OwnerUserId = user.Id,
                    OwnerRole = role,
                    CustomerName = name,
                    LabelTag = label,
                    PhoneNumber = phone,
                    EmailId = emailId,
                    CompanyName = company,
                    Website = website,
                    AddressLine1 = line1,
                    AreaCity = areaCity,
                    Comments = comments,
                    Source = source,
                    Status = status,
                    BusinessType = businessType,
                    ApproachedFor = approachedFor,
                    FollowupMethod = followupMethod,
                    CreatedAt = AppClock.Now,
                    UpdatedAt = AppClock.Now,
                });
            }

            await _db.SaveChangesAsync(ct);

            var page = await ListCustomersAsync(request.OwnerEmail, null, null, ct);
            var row = page.Data?.Customers.FirstOrDefault(c =>
                request.Id is > 0 ? c.Id == request.Id.Value : c.CustomerName == name && c.PhoneNumber == phone);
            return ApiResult<CustomerManagerRowDto>.Ok(
                row ?? new CustomerManagerRowDto(
                    request.Id ?? 0, name, phone, emailId, company, website, line1, areaCity,
                    MergeAddress(line1, areaCity), comments, label is { Length: > 0 } ? label : "Regular",
                    source, status, businessType, approachedFor, followupMethod, null, null, null),
                request.Id is > 0 ? "Customer updated." : "Customer saved.");
        }
        catch (Exception ex)
        {
            return ApiResult<CustomerManagerRowDto>.Fail("Unable to save customer: " + ex.Message);
        }
    }

    public async Task<ApiResult> DeleteCustomerAsync(string ownerEmail, int id, CancellationToken ct = default)
    {
        var user = await FindUserAsync(ownerEmail, ct);
        if (user == null) return ApiResult.Fail("User not found.");
        if (!PortalMenu.Allows(user, PortalMenu.Customers))
            return ApiResult.Fail("You do not have access to this page.");
        var role = RoleApi(user.LoginRole);
        try
        {
            var entity = await _db.Customers.FirstOrDefaultAsync(
                c => c.Id == id && c.OwnerUserId == user.Id && c.OwnerRole == role, ct);
            if (entity == null) return ApiResult.Fail("Customer not found.");

            var followups = await _db.CustomerFollowups
                .Where(f => f.CustomerId == id && f.OwnerUserId == user.Id && f.OwnerRole == role)
                .ToListAsync(ct);
            _db.CustomerFollowups.RemoveRange(followups);
            _db.Customers.Remove(entity);
            await _db.SaveChangesAsync(ct);
            return ApiResult.Ok("Customer deleted.");
        }
        catch (Exception ex)
        {
            return ApiResult.Fail("Unable to delete: " + ex.Message);
        }
    }

    public async Task<ApiResult<IReadOnlyList<CustomerFollowupRowDto>>> ListFollowupsAsync(
        string ownerEmail, int customerId, CancellationToken ct = default)
    {
        var user = await FindUserAsync(ownerEmail, ct);
        if (user == null) return ApiResult<IReadOnlyList<CustomerFollowupRowDto>>.Fail("User not found.");
        if (!PortalMenu.Allows(user, PortalMenu.Customers))
            return ApiResult<IReadOnlyList<CustomerFollowupRowDto>>.Fail("You do not have access to this page.");
        var role = RoleApi(user.LoginRole);
        try
        {
            var rows = await _db.CustomerFollowups.AsNoTracking()
                .Where(f => f.CustomerId == customerId && f.OwnerUserId == user.Id && f.OwnerRole == role)
                .OrderByDescending(f => f.FollowupDatetime)
                .ThenByDescending(f => f.Id)
                .Select(f => new
                {
                    f.Id,
                    f.FollowupDatetime,
                    f.FollowupMethod,
                    f.FollowupStatus,
                    f.Comments,
                })
                .ToListAsync(ct);

            IReadOnlyList<CustomerFollowupRowDto> list = rows.Select(r => new CustomerFollowupRowDto(
                r.Id,
                FormatDateTime(r.FollowupDatetime),
                r.FollowupMethod ?? "",
                r.FollowupStatus ?? "",
                r.Comments)).ToList();
            return ApiResult<IReadOnlyList<CustomerFollowupRowDto>>.Ok(list);
        }
        catch (Exception ex)
        {
            return ApiResult<IReadOnlyList<CustomerFollowupRowDto>>.Fail("Unable to load followups: " + ex.Message);
        }
    }

    public async Task<ApiResult> AddFollowupAsync(AddFollowupRequest request, CancellationToken ct = default)
    {
        var user = await FindUserAsync(request.OwnerEmail, ct);
        if (user == null) return ApiResult.Fail("User not found.");
        if (!PortalMenu.Allows(user, PortalMenu.Customers))
            return ApiResult.Fail("You do not have access to this page.");

        var methods = new[] { "Call", "Visited", "WhatsApp", "Email" };
        var statuses = new[] { "Followup required", "Phone Busy/Not Picked", "Important", "Joined", "Interested", "Not Interested" };
        var method = (request.FollowupMethod ?? "").Trim();
        var status = (request.FollowupStatus ?? "").Trim();
        if (string.IsNullOrWhiteSpace(request.FollowupDatetime) || !methods.Contains(method) || !statuses.Contains(status))
            return ApiResult.Fail("Please fill Date & Time, Followup Method, and Status.");

        if (!DateTime.TryParse(request.FollowupDatetime, CultureInfo.InvariantCulture, DateTimeStyles.AssumeLocal, out var dt)
            && !DateTime.TryParse(request.FollowupDatetime, out dt))
            return ApiResult.Fail("Invalid follow-up date/time.");

        var role = RoleApi(user.LoginRole);
        var comments = (request.FollowupComments ?? "").Trim();
        try
        {
            var customer = await _db.Customers.FirstOrDefaultAsync(
                c => c.Id == request.CustomerId && c.OwnerUserId == user.Id && c.OwnerRole == role, ct);
            if (customer == null) return ApiResult.Fail("Customer not found.");

            _db.CustomerFollowups.Add(new Domain.Entities.CustomerFollowup
            {
                CustomerId = request.CustomerId,
                OwnerUserId = user.Id,
                OwnerRole = role,
                FollowupDatetime = dt,
                FollowupMethod = method,
                FollowupStatus = status,
                Comments = comments,
                CreatedAt = AppClock.Now,
            });

            customer.Status = status;
            customer.FollowupMethod = method;
            customer.Comments = comments;
            customer.UpdatedAt = AppClock.Now;

            await _db.SaveChangesAsync(ct);
            return ApiResult.Ok("Followup added successfully.");
        }
        catch (Exception ex)
        {
            return ApiResult.Fail("Unable to add followup: " + ex.Message);
        }
    }

    public async Task<ApiResult> RecordLastSharedAsync(string ownerEmail, int customerId, CancellationToken ct = default)
    {
        var user = await FindUserAsync(ownerEmail, ct);
        if (user == null) return ApiResult.Fail("User not found.");
        if (!PortalMenu.Allows(user, PortalMenu.Customers))
            return ApiResult.Fail("You do not have access to this page.");
        var role = RoleApi(user.LoginRole);
        try
        {
            var customer = await _db.Customers.FirstOrDefaultAsync(
                c => c.Id == customerId && c.OwnerUserId == user.Id && c.OwnerRole == role, ct);
            if (customer == null) return ApiResult.Fail("Customer not found.");
            customer.LastSharedAt = AppClock.Now;
            await _db.SaveChangesAsync(ct);
            return ApiResult.Ok("ok");
        }
        catch (Exception ex)
        {
            return ApiResult.Fail(ex.Message);
        }
    }

    private async Task<IReadOnlyList<string>> LoadBusinessTypeOptionsAsync(CancellationToken ct)
    {
        var fallback = new List<string> { "Retail", "Wholesale", "Service", "Online", "Manufacturing", "Other" };
        try
        {
            var list = await _db.ProductCategories.AsNoTracking()
                .Where(c => c.IsActive && c.BusinessCategory != null && c.BusinessCategory != "")
                .Select(c => c.BusinessCategory!)
                .Distinct()
                .OrderBy(n => n)
                .Take(200)
                .ToListAsync(ct);
            return list.Count > 0 ? list : fallback;
        }
        catch
        {
            return fallback;
        }
    }

    private static CustomerManagerRowDto MapCustomerRow(
        int id,
        string? customerName,
        string? phoneNumber,
        string? emailId,
        string? companyName,
        string? website,
        string? addressLine1,
        string? areaCity,
        string? comments,
        string? labelTag,
        string? source,
        string? status,
        string? businessType,
        string? approachedFor,
        string? followupMethod,
        DateTime createdAt,
        DateTime? updatedAt,
        DateTime? lastSharedAt,
        DateTime? lastFollowupAt)
    {
        var a1 = (addressLine1 ?? "").Trim();
        var ac = (areaCity ?? "").Trim();
        var label = string.IsNullOrWhiteSpace(labelTag) ? "Regular" : labelTag.Trim();
        var lastUpdated = lastFollowupAt.HasValue
            ? FormatDateTime(lastFollowupAt)
            : FormatDateTime(updatedAt);
        return new CustomerManagerRowDto(
            id,
            customerName ?? "",
            phoneNumber ?? "",
            string.IsNullOrWhiteSpace(emailId) ? null : emailId,
            string.IsNullOrWhiteSpace(companyName) ? null : companyName,
            string.IsNullOrWhiteSpace(website) ? null : website,
            string.IsNullOrWhiteSpace(a1) ? null : a1,
            string.IsNullOrWhiteSpace(ac) ? null : ac,
            MergeAddress(a1, ac),
            comments,
            label,
            string.IsNullOrWhiteSpace(source) ? "Direct" : source!,
            string.IsNullOrWhiteSpace(status) ? "Followup required" : status!,
            string.IsNullOrWhiteSpace(businessType) ? null : businessType,
            string.IsNullOrWhiteSpace(approachedFor) ? null : approachedFor,
            string.IsNullOrWhiteSpace(followupMethod) ? null : followupMethod,
            FormatDate(createdAt),
            FormatDateTime(lastSharedAt) ?? "-",
            lastUpdated ?? "-");
    }

    private static string? MergeAddress(string? a1, string? ac)
    {
        a1 = (a1 ?? "").Trim();
        ac = (ac ?? "").Trim();
        var merged = (a1 + ((a1 != "" && ac != "") ? ", " : "") + ac).Trim();
        return string.IsNullOrEmpty(merged) ? null : merged;
    }

    private static string PhoneDigits(string v) =>
        new string(v.Where(char.IsDigit).ToArray());

    private static string Limit(string v, int max) =>
        v.Length <= max ? v : v[..max];

    private static string? FormatDateTime(DateTime? value)
    {
        if (value is not { } d || d.Year < 2) return null;
        return d.ToString("dd MMM yyyy HH:mm", CultureInfo.InvariantCulture);
    }

    private static string? FormatDateTime(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw) || raw.StartsWith("0000", StringComparison.Ordinal)) return null;
        return DateTime.TryParse(raw, CultureInfo.InvariantCulture, DateTimeStyles.AssumeLocal, out var dt)
            ? dt.ToString("dd MMM yyyy HH:mm", CultureInfo.InvariantCulture)
            : raw;
    }

}
