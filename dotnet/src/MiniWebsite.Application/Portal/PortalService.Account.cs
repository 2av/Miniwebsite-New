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
using MiniWebsite.Domain.Common;

namespace MiniWebsite.Application.Portal;

public partial class PortalService
{
    public async Task<ApiResult<KitExplorerDto>> GetKitExplorerAsync(
        string email, string category, int folderId, CancellationToken ct = default)
    {
        var user = await FindUserAsync(email, ct);
        if (user == null) return ApiResult<KitExplorerDto>.Fail("User not found.");
        if (!PortalMenu.Allows(user, PortalMenu.Marketing))
            return ApiResult<KitExplorerDto>.Fail("You do not have access to this page.");
        return await _kits.GetExplorerAsync(category, folderId, ct);
    }
    public async Task<ApiResult<IdCardProfileDto>> GetIdCardAsync(string email, CancellationToken ct = default)
    {
        var user = await FindUserAsync(email, ct);
        if (user == null) return ApiResult<IdCardProfileDto>.Fail("User not found.");
        if (!PortalMenu.Allows(user, PortalMenu.IdCard))
            return ApiResult<IdCardProfileDto>.Fail("You do not have access to this page.");

        var employeeId = user.Id.ToString("D6", CultureInfo.InvariantCulture);
        var idPrefix = "ID: ";
        var prefix = user.AssignedRole?.Prefix;
        var roleName = user.AssignedRole?.RoleName;
        var (roleTitle, roleType) = IdCardLabels.For(prefix, roleName);
        var designation = roleTitle;
        var cardCode = IdCardLabels.CardCode(user.Id);

        // PHP idcard: if phone empty, fall back to any user_details row with same email
        var phone = user.Phone?.Trim() ?? "";
        if (string.IsNullOrEmpty(phone) && !string.IsNullOrWhiteSpace(user.Email))
        {
            var phoneRow = await _db.Users.AsNoTracking()
                .Where(u => u.Email == user.Email && u.Phone != null && u.Phone != "")
                .OrderByDescending(u => u.Id)
                .Select(u => u.Phone)
                .FirstOrDefaultAsync(ct);
            if (!string.IsNullOrWhiteSpace(phoneRow))
                phone = phoneRow.Trim();
        }

        return ApiResult<IdCardProfileDto>.Ok(new IdCardProfileDto(
            user.FullName,
            user.Email,
            string.IsNullOrEmpty(phone) ? null : phone,
            user.Department,
            ToPublicIdCardImageUrl(user.ProfileImage),
            RoleApi(user.LoginRole),
            employeeId,
            idPrefix,
            designation,
            RolePrefix: prefix,
            RoleName: roleName,
            CardCode: cardCode,
            IdentityVerified: IdCardLabels.IdentityVerified(user.OnboardingStage),
            OnboardingStage: user.OnboardingStage,
            AccountStatus: IdCardLabels.AccountStatus(user.Status),
            RoleTitle: roleTitle,
            RoleType: roleType,
            VerifyToken: _verifyTokens.Protect(user.Id)));
    }

    public async Task<ApiResult<PublicIdCardDto>> VerifyIdCardAsync(string cardCode, CancellationToken ct = default)
    {
        if (!_verifyTokens.TryUnprotect(cardCode, out var userId))
            return ApiResult<PublicIdCardDto>.Fail("This ID card could not be verified.");

        var user = await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user == null || !PortalMenu.Allows(user.AssignedRole?.Prefix, PortalMenu.IdCard))
            return ApiResult<PublicIdCardDto>.Fail("This ID card could not be verified.");

        var (roleTitle, roleType) = IdCardLabels.For(user.AssignedRole?.Prefix, user.AssignedRole?.RoleName);
        return ApiResult<PublicIdCardDto>.Ok(new PublicIdCardDto(
            IdCardLabels.CardCode(user.Id),
            user.FullName,
            roleTitle,
            roleType,
            IdCardLabels.AccountStatus(user.Status),
            IdCardLabels.IdentityVerified(user.OnboardingStage),
            ToPublicIdCardImageUrl(user.ProfileImage),
            user.Phone,
            user.Email));
    }

    public async Task<ApiResult<ProfileImageUploadDto>> UploadProfileImageAsync(
        string email,
        Stream fileStream,
        string originalFileName,
        string contentType,
        long contentLength,
        CancellationToken ct = default)
    {
        var user = await FindUserAsync(email, ct);
        if (user == null) return ApiResult<ProfileImageUploadDto>.Fail("User not found.");

        if (fileStream == null || contentLength <= 0)
            return ApiResult<ProfileImageUploadDto>.Fail("No image file selected. Please choose an image to upload.");

        // Allow up to ~2MB raw; PHP compresses to ~250KB — we accept a bit more for uncropped photos
        const long maxBytes = 2_000_000;
        if (contentLength > maxBytes)
            return ApiResult<ProfileImageUploadDto>.Fail("Image is too large. Max size is 2MB.");

        var ctNorm = (contentType ?? "").Split(';')[0].Trim();
        if (string.IsNullOrWhiteSpace(ctNorm) || !AllowedProfileContentTypes.Contains(ctNorm))
            return ApiResult<ProfileImageUploadDto>.Fail("Invalid image type. Use JPG, PNG, GIF, or WebP.");

        var fsDir = "";
        if (!_storage.IsEnabled)
        {
            fsDir = ResolveProfileFsDir();
            if (string.IsNullOrWhiteSpace(fsDir))
                return ApiResult<ProfileImageUploadDto>.Fail("Profile upload path is not configured (App:ProfileUploadsFsPath).");

            try
            {
                Directory.CreateDirectory(fsDir);
            }
            catch (Exception ex)
            {
                return ApiResult<ProfileImageUploadDto>.Fail("Cannot create upload folder: " + ex.Message);
            }
        }

        var ext = Path.GetExtension(originalFileName ?? "").ToLowerInvariant();
        if (ext is not (".jpg" or ".jpeg" or ".png" or ".gif" or ".webp"))
        {
            ext = ctNorm switch
            {
                "image/png" => ".png",
                "image/gif" => ".gif",
                "image/webp" => ".webp",
                _ => ".jpg",
            };
        }

        var uniqueName = $"{Guid.NewGuid():N}_{DateTimeOffset.UtcNow.ToUnixTimeSeconds()}{ext}";
        var relativePrefix = string.IsNullOrWhiteSpace(_app.ProfileUploadsRelativePath)
            ? "assets/upload/profile_image"
            : _app.ProfileUploadsRelativePath.Trim().Trim('/').Replace('\\', '/');
        var useR2 = _storage.IsEnabled;
        var dbPath = useR2
            ? _storage.BuildUserKey(user.UserCode, _storage.ProfilePrefix, uniqueName)
            : $"{relativePrefix}/{uniqueName}";
        var fullPath = useR2 ? "" : Path.Combine(fsDir, uniqueName);

        try
        {
            byte[]? uploadedBytes = null;
            if (useR2)
            {
                using var buffer = new MemoryStream();
                await fileStream.CopyToAsync(buffer, ct);
                uploadedBytes = buffer.ToArray();
                await _storage.UploadAsync(dbPath, uploadedBytes, ctNorm, ct);
            }
            else
            {
                await using var fs = new FileStream(fullPath, FileMode.CreateNew, FileAccess.Write, FileShare.None);
                await fileStream.CopyToAsync(fs, ct);
            }

            var oldRel = user.ProfileImage?.Trim().Replace('\\', '/');
            if (useR2 && _storage.IsUnder(oldRel, _storage.ProfilePrefix))
            {
                try { await _storage.DeleteAsync(oldRel!, ct); } catch { /* ignore */ }
            }
            else if (!string.IsNullOrWhiteSpace(oldRel)
                && oldRel.StartsWith(relativePrefix + "/", StringComparison.OrdinalIgnoreCase))
            {
                var oldName = Path.GetFileName(oldRel);
                if (!string.IsNullOrWhiteSpace(oldName) && !string.IsNullOrWhiteSpace(fsDir))
                {
                    var oldFull = Path.Combine(fsDir, oldName);
                    if (File.Exists(oldFull))
                    {
                        try { File.Delete(oldFull); } catch { /* ignore */ }
                    }
                }
            }

            user.ProfileImage = dbPath;
            user.UpdatedAt = AppClock.Now;
            if (useR2 && uploadedBytes != null)
            {
                var originalName = Path.GetFileName(originalFileName ?? "");
                await _files.TrackAsync(user.Id, new NewUploadedFile(
                    UploadedFileFolder.Profile,
                    UploadedFileDocument.ProfilePhoto,
                    string.IsNullOrWhiteSpace(originalName) ? uniqueName : originalName,
                    uniqueName,
                    dbPath,
                    ctNorm,
                    uploadedBytes.LongLength), ct);
            }
            await _db.SaveChangesAsync(ct);

            var publicUrl = ToPublicProfileUrl(dbPath) ?? "";
            return ApiResult<ProfileImageUploadDto>.Ok(
                new ProfileImageUploadDto(dbPath, publicUrl),
                "Profile image updated successfully! Your new image will be visible immediately.");
        }
        catch (Exception ex)
        {
            if (useR2)
            {
                try { await _storage.DeleteAsync(dbPath, ct); } catch { /* ignore */ }
            }
            else if (!string.IsNullOrWhiteSpace(fullPath) && File.Exists(fullPath))
            {
                try { File.Delete(fullPath); } catch { /* ignore */ }
            }
            return ApiResult<ProfileImageUploadDto>.Fail("Failed to save profile image: " + ex.Message);
        }
    }

    public async Task<ProfileImageContent?> OpenProfileImageAsync(string email, CancellationToken ct = default)
    {
        var user = await FindUserAsync(email, ct);
        if (user == null) return null;
        var stored = user.ProfileImage?.Trim().Replace('\\', '/');
        if (string.IsNullOrWhiteSpace(stored)
            || stored.StartsWith("http://", StringComparison.OrdinalIgnoreCase)
            || stored.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
            return null;

        if (_storage.IsEnabled && _storage.IsUnder(stored, _storage.ProfilePrefix))
        {
            var downloaded = await _storage.DownloadAsync(stored, ct);
            if (downloaded == null || downloaded.Content.Length == 0) return null;
            return new ProfileImageContent(downloaded.Content, ImageContentType(stored, downloaded.ContentType));
        }

        var fullPath = TryResolveProfileFile(stored);
        if (fullPath == null) return null;
        var bytes = await File.ReadAllBytesAsync(fullPath, ct);
        if (bytes.Length == 0) return null;
        return new ProfileImageContent(bytes, ImageContentType(fullPath, null));
    }
}
