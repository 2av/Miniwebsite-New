using System.Globalization;
using Microsoft.Extensions.Logging;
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
    public async Task<ApiResult<VerificationStatusDto>> GetVerificationAsync(string email, CancellationToken ct = default)
    {
        var me = await GetMeAsync(email, ct);
        if (!me.Success || me.Data == null) return ApiResult<VerificationStatusDto>.Fail(me.Message ?? "User not found.");
        if (!OnboardingAccess.Allows(
                me.Data.RolePrefix,
                me.Data.OnboardingStage,
                me.Data.ReferralEligibleAt,
                PortalMenu.Verification,
                AppClock.Now,
                me.Data.DocumentVerificationEligibleAt))
            return ApiResult<VerificationStatusDto>.Fail("You do not have access to this page.");

        var agreementPaid = OnboardingAccess.DocumentsOpen(
            me.Data.RolePrefix, me.Data.OnboardingStage, me.Data.ReferralEligibleAt, AppClock.Now);

        var status = "pending";
        string? message = null;
        string? pan = null, front = null, back = null, gstDoc = null, agreementDoc = null;
        string? remarks = null, reviewedAt = null, reviewedBy = null;
        var accepted = false;
        var isLocked = false;

        var profile = await _db.Users.AsNoTracking()
            .Where(u => u.Id == me.Data.UserId)
            .Select(u => new
            {
                u.Address.Gst,
                u.Address.AddressLine,
                u.Address.Address2,
                u.Address.District,
                u.Address.City,
                u.Address.State,
                u.Address.Country,
                u.Address.Pincode,
            })
            .FirstOrDefaultAsync(ct);
        var bank = await _db.UserBankDetails.AsNoTracking()
            .FirstOrDefaultAsync(b => b.UserId == me.Data.UserId, ct);
        var gstNumber = profile?.Gst?.Trim();
        string? panNumber = null, panName = null, acceptedAt = null;
        DateTime? rowSubmittedAt = null, rowReviewedAt = null;

        try
        {
            var row = await _db.FranchiseVerifications.AsNoTracking()
                .Where(v => v.UserId == me.Data.UserId)
                .OrderByDescending(v => v.Id)
                .FirstOrDefaultAsync(ct);

            if (row != null)
            {
                status = string.IsNullOrWhiteSpace(row.Status) ? "pending" : row.Status.Trim();
                var docs = ParseVerificationDocs(row.DocumentPath);
                pan = docs.Pan;
                front = docs.Front;
                back = docs.Back;
                gstDoc = docs.Gst;
                agreementDoc = docs.Agreement;
                accepted = docs.Accepted;
                remarks = row.AdminRemarks;
                reviewedAt = FormatDateTime(row.ReviewedAt);
                reviewedBy = row.ReviewedBy;
                panNumber = row.PanNumber;
                panName = row.PanFullName;
                acceptedAt = FormatDateTime(row.AcceptedAt);
                rowSubmittedAt = row.SubmittedAt;
                rowReviewedAt = row.ReviewedAt;
                isLocked = VerificationLocked(status);
            }
        }
        catch
        {
            status = "pending";
        }

        message = status.ToLowerInvariant() switch
        {
            "approved" or "verified" => "Congratulations! Your verification has been approved successfully.",
            "rejected" => "Your verification was not approved. Please review the remarks and submit the corrected details.",
            "resubmission" or "resubmission required" or "correction required" or "resubmit" =>
                "Your submitted information requires correction. Please review the remarks provided by the ShareBizz verification team and resubmit the required details.",
            "under review" => "Your verification is under review. Our team will update your status once the review is complete.",
            "submitted" or "pending review" =>
                "Your verification details have been submitted successfully! Our team will review the submitted information and update your verification status accordingly.",
            _ => "Complete your verification details to activate your account for all eligible features, including payouts, commissions and partner benefits.",
        };

        var canSubmit = agreementPaid && !isLocked
            && !string.Equals(status, "approved", StringComparison.OrdinalIgnoreCase)
            && !string.Equals(status, "verified", StringComparison.OrdinalIgnoreCase);
        var agreement = PartnerAgreementFor(me.Data.RolePrefix);
        var accountNumber = bank?.AccountNumber;
        if (isLocked && !string.IsNullOrWhiteSpace(accountNumber))
            accountNumber = MaskAccount(accountNumber);
        var historyEvents = await _db.VerificationReviewEvents.AsNoTracking()
            .Where(e => e.UserId == me.Data.UserId)
            .ToListAsync(ct);
        var history = VerificationHistory.Build(
            historyEvents,
            rowSubmittedAt,
            rowReviewedAt,
            status,
            remarks,
            reviewedBy,
            ToVerificationPublicUrl);

        return ApiResult<VerificationStatusDto>.Ok(new VerificationStatusDto(
            status,
            message,
            canSubmit,
            agreementPaid,
            isLocked,
            ToVerificationPublicUrl(pan),
            ToVerificationPublicUrl(front),
            ToVerificationPublicUrl(back),
            remarks,
            reviewedAt,
            reviewedBy,
            ToVerificationPublicUrl(gstDoc),
            ToVerificationPublicUrl(agreementDoc),
            gstNumber,
            bank?.BankName,
            bank?.AccountHolderName,
            accountNumber,
            bank?.IfscCode,
            bank?.UpiId,
            bank?.UpiName,
            accepted,
            panNumber,
            panName,
            profile?.AddressLine,
            profile?.Address2,
            profile?.District,
            profile?.City,
            profile?.State,
            string.IsNullOrWhiteSpace(profile?.Country) ? "India" : profile!.Country,
            profile?.Pincode,
            agreement.Title,
            agreement.ContentType,
            PartnerAgreementVersion,
            PartnerAgreementEffectiveDate,
            acceptedAt,
            history));
    }

    public async Task<ApiResult<VerificationStatusDto>> SubmitVerificationAsync(
        SubmitVerificationRequest request, CancellationToken ct = default)
    {
        var email = (request.Email ?? "").Trim();
        if (string.IsNullOrWhiteSpace(email))
            return ApiResult<VerificationStatusDto>.Fail("Email is required.");

        var current = await GetVerificationAsync(email, ct);
        if (!current.Success || current.Data == null)
            return ApiResult<VerificationStatusDto>.Fail(current.Message ?? "Unable to load verification.");
        if (!current.Data.AgreementPaid)
            return ApiResult<VerificationStatusDto>.Fail("Document verification is not open yet.");
        if (current.Data.IsLocked)
            return ApiResult<VerificationStatusDto>.Fail("Documents are locked and cannot be changed.");

        var formError = ValidateVerificationForm(request);
        if (formError != null)
            return ApiResult<VerificationStatusDto>.Fail(formError);

        var panNumber = request.PanNumber!.Trim().ToUpperInvariant();
        var panName = request.PanFullName!.Trim();
        var gstNumber = (request.GstNumber ?? "").Trim().ToUpperInvariant();
        var hasGst = gstNumber.Length > 0;
        var accountNumber = request.AccountNumber!.Trim();
        var confirmAccount = (request.ConfirmAccountNumber ?? "").Trim();
        if (!string.Equals(accountNumber, confirmAccount, StringComparison.Ordinal))
            return ApiResult<VerificationStatusDto>.Fail("Confirm Account Number must match the Account Number.");

        var user = await FindUserAsync(email, ct);
        if (user == null)
            return ApiResult<VerificationStatusDto>.Fail("Unable to save verification: no account found for this email.");

        var existingBank = await _db.UserBankDetails.AsNoTracking()
            .FirstOrDefaultAsync(b => b.UserId == user.Id, ct);
        if (accountNumber.Contains('X'))
        {
            var storedAccount = existingBank?.AccountNumber?.Trim() ?? "";
            if (storedAccount.Length == 0 || !string.Equals(MaskAccount(storedAccount), accountNumber, StringComparison.Ordinal))
                return ApiResult<VerificationStatusDto>.Fail("Enter the account number again.");
            accountNumber = storedAccount;
        }
        else if (!accountNumber.All(char.IsDigit) || accountNumber.Length is < 9 or > 18)
        {
            return ApiResult<VerificationStatusDto>.Fail("Account number should be 9 to 18 digits.");
        }

        var hasUpload = !string.IsNullOrWhiteSpace(request.PanCardBase64)
            || !string.IsNullOrWhiteSpace(request.AadhaarFrontBase64)
            || !string.IsNullOrWhiteSpace(request.AadhaarBackBase64)
            || !string.IsNullOrWhiteSpace(request.GstCertificateBase64)
            || !string.IsNullOrWhiteSpace(request.AgreementBase64);
        if (hasUpload && !_storage.IsEnabled)
            return ApiResult<VerificationStatusDto>.Fail("Cloudflare storage is not configured.");

        VerificationSave? panFile = null, frontFile = null, backFile = null, gstFile = null, agreementFile = null;
        try
        {
            panFile = await SaveVerificationImageAsync(user.UserCode, request.PanCardBase64, "pan", UploadedFileDocument.Pan, ct);
            frontFile = await SaveVerificationImageAsync(user.UserCode, request.AadhaarFrontBase64, "aadhaar_front", UploadedFileDocument.AadhaarFront, ct);
            backFile = await SaveVerificationImageAsync(user.UserCode, request.AadhaarBackBase64, "aadhaar_back", UploadedFileDocument.AadhaarBack, ct);
            gstFile = hasGst
                ? await SaveVerificationImageAsync(user.UserCode, request.GstCertificateBase64, "gst", UploadedFileDocument.GstCertificate, ct)
                : null;
            agreementFile = await SaveVerificationImageAsync(user.UserCode, request.AgreementBase64, "agreement", UploadedFileDocument.Agreement, ct);
        }
        catch (Exception ex)
        {
            return ApiResult<VerificationStatusDto>.Fail(ex.Message);
        }

        var storedDocs = await LoadStoredVerificationDocsAsync(email, ct);
        var finalPan = panFile?.Stored ?? storedDocs.Pan ?? "";
        var finalFront = frontFile?.Stored ?? storedDocs.Front ?? "";
        var finalBack = backFile?.Stored ?? storedDocs.Back ?? "";
        var finalGstDoc = gstFile?.Stored ?? storedDocs.Gst ?? "";
        var finalAgreement = agreementFile?.Stored ?? storedDocs.Agreement ?? "";

        try
        {
            user.Address.AddressLine = request.AddressLine!.Trim();
            user.Address.Address2 = request.Area!.Trim();
            user.Address.District = request.District!.Trim();
            user.Address.City = request.City!.Trim();
            user.Address.State = request.State!.Trim();
            user.Address.Country = string.IsNullOrWhiteSpace(request.Country) ? "India" : request.Country.Trim();
            user.Address.Pincode = request.Pincode!.Trim();
            user.Address.Gst = gstNumber;
            user.UpdatedAt = AppClock.Now;
            await SaveVerificationBankAsync(user.Id, request, accountNumber, ct);

            var entity = await _db.FranchiseVerifications
                .FirstOrDefaultAsync(v => v.UserId == user.Id, ct);
            var now = AppClock.Now;
            var docPath = EncodeVerificationDocs(finalPan, finalFront, finalBack, finalGstDoc, finalAgreement, true);
            OnboardingAccess.MarkDocumentsSubmitted(user, now);
            foreach (var uploaded in new[] { panFile, frontFile, backFile, gstFile, agreementFile })
            {
                if (uploaded?.Tracked is { } tracked)
                    await _files.TrackAsync(user.Id, tracked, ct);
            }

            if (entity != null)
            {
                entity.DocumentPath = docPath;
                entity.Status = "submitted";
                entity.PanNumber = panNumber;
                entity.PanFullName = panName;
                entity.AgreementVersion = PartnerAgreementVersion;
                entity.AcceptedAt = now;
                entity.SubmittedAt = now;
                entity.UpdatedAt = now;
                entity.AdminRemarks = null;
                entity.ReviewedAt = null;
                entity.ReviewedBy = null;
            }
            else
            {
                entity = new Domain.Entities.FranchiseVerification
                {
                    UserId = user.Id,
                    DocumentPath = docPath,
                    Status = "submitted",
                    PanNumber = panNumber,
                    PanFullName = panName,
                    AgreementVersion = PartnerAgreementVersion,
                    AcceptedAt = now,
                    SubmittedAt = now,
                    CreatedAt = now,
                    UpdatedAt = now,
                };
                _db.FranchiseVerifications.Add(entity);
            }

            _db.VerificationReviewEvents.Add(new Domain.Entities.VerificationReviewEvent
            {
                UserId = user.Id,
                Kind = "submitted",
                ActorEmail = user.Email,
                ActorName = user.FullName,
                CreatedAt = now,
            });

            await _db.SaveChangesAsync(ct);
            await NotifyDocumentsReceivedAsync(user, ct);
        }
        catch (Exception ex)
        {
            _log.LogError(ex, "Verification submit failed for {Email}", email);
            return ApiResult<VerificationStatusDto>.Fail(
                "Something went wrong while submitting your verification details. Please check your information and try again.");
        }

        var refreshed = await GetVerificationAsync(email, ct);
        if (!refreshed.Success || refreshed.Data == null)
            return ApiResult<VerificationStatusDto>.Ok(
                current.Data with { Status = "submitted", Message = VerificationSubmittedMessage, CanSubmit = false, IsLocked = true },
                VerificationSubmittedMessage);

        return ApiResult<VerificationStatusDto>.Ok(refreshed.Data, VerificationSubmittedMessage);
    }

    private async Task<VerificationDocs> LoadStoredVerificationDocsAsync(string email, CancellationToken ct)
    {
        var user = await FindUserAsync(email, ct);
        if (user == null) return new(null, null, null, null, null, false);
        var row = await _db.FranchiseVerifications.AsNoTracking()
            .Where(v => v.UserId == user.Id)
            .OrderByDescending(v => v.Id)
            .FirstOrDefaultAsync(ct);
        return ParseVerificationDocs(row?.DocumentPath);
    }

    private string? ToVerificationPublicUrl(string? filename)
    {
        if (string.IsNullOrWhiteSpace(filename)) return null;
        var stored = filename.Trim().Replace('\\', '/');
        if (stored.StartsWith("http://", StringComparison.OrdinalIgnoreCase)
            || stored.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
            return stored;
        if (_storage.IsEnabled && _storage.IsUnder(stored, _storage.VerificationPrefix))
            return _storage.PublicUrl(stored) ?? _storage.VerificationReadUrl(stored);

        var name = Path.GetFileName(stored);
        if (string.IsNullOrWhiteSpace(name)) return null;
        var prefix = string.IsNullOrWhiteSpace(_app.VerificationUploadsRelativePath)
            ? "assets/upload/verification"
            : _app.VerificationUploadsRelativePath.Trim().Trim('/').Replace('\\', '/');
        var baseUrl = (_app.SiteBaseUrl ?? "").TrimEnd('/');
        if (string.IsNullOrWhiteSpace(baseUrl)) return "/" + prefix + "/" + name;
        return baseUrl + "/" + prefix + "/" + name;
    }

    public async Task<ApiResult<VerificationStatusDto>> UploadVerificationDocumentAsync(
        string email,
        string kind,
        Stream file,
        string fileName,
        string contentType,
        long length,
        CancellationToken ct = default)
    {
        email = (email ?? "").Trim();
        if (string.IsNullOrWhiteSpace(email))
            return ApiResult<VerificationStatusDto>.Fail("Email is required.");
        if (!_storage.IsEnabled)
            return ApiResult<VerificationStatusDto>.Fail("Cloudflare storage is not configured.");
        if (file == null || length <= 0)
            return ApiResult<VerificationStatusDto>.Fail("No document selected.");
        if (length > 2_500_000)
            return ApiResult<VerificationStatusDto>.Fail("Image is too large (max ~2.5MB).");

        var slot = (kind ?? "").Trim().ToLowerInvariant();
        var storedKind = slot switch
        {
            "pan" => "pan",
            "front" => "aadhaar_front",
            "back" => "aadhaar_back",
            "gst" => "gst",
            "agreement" => "agreement",
            _ => "",
        };
        var document = slot switch
        {
            "pan" => UploadedFileDocument.Pan,
            "front" => UploadedFileDocument.AadhaarFront,
            "back" => UploadedFileDocument.AadhaarBack,
            "gst" => UploadedFileDocument.GstCertificate,
            "agreement" => UploadedFileDocument.Agreement,
            _ => "",
        };
        if (storedKind.Length == 0)
            return ApiResult<VerificationStatusDto>.Fail("Unknown document.");

        var type = (contentType ?? "").Split(';')[0].Trim().ToLowerInvariant();
        var ext = Path.GetExtension(fileName ?? "").ToLowerInvariant();
        if (type is not ("image/jpeg" or "image/jpg" or "image/png" or "image/gif" or "image/webp")
            && ext is not (".jpg" or ".jpeg" or ".png" or ".gif" or ".webp"))
            return ApiResult<VerificationStatusDto>.Fail("Please choose an image file (JPG, PNG, GIF, or WebP).");
        if (ext is not (".jpg" or ".jpeg" or ".png" or ".gif" or ".webp"))
        {
            ext = type switch
            {
                "image/png" => ".png",
                "image/gif" => ".gif",
                "image/webp" => ".webp",
                _ => ".jpg",
            };
        }
        if (!type.StartsWith("image/", StringComparison.Ordinal))
        {
            type = ext switch
            {
                ".png" => "image/png",
                ".gif" => "image/gif",
                ".webp" => "image/webp",
                _ => "image/jpeg",
            };
        }

        var user = await FindUserAsync(email, ct);
        if (user == null)
            return ApiResult<VerificationStatusDto>.Fail("User not found.");
        if (!PortalMenu.Allows(user, PortalMenu.Verification))
            return ApiResult<VerificationStatusDto>.Fail("You do not have access to this page.");

        var current = await GetVerificationAsync(email, ct);
        if (!current.Success || current.Data == null)
            return ApiResult<VerificationStatusDto>.Fail(current.Message ?? "Unable to load verification.");
        if (current.Data.IsLocked)
            return ApiResult<VerificationStatusDto>.Fail("Documents are approved and cannot be changed.");

        using var buffer = new MemoryStream();
        await file.CopyToAsync(buffer, ct);
        var bytes = buffer.ToArray();
        if (bytes.Length == 0 || bytes.Length > 2_500_000)
            return ApiResult<VerificationStatusDto>.Fail("Image is too large (max ~2.5MB).");

        var stamp = AppClock.Now.ToString("yyMMddHHmmss", CultureInfo.InvariantCulture);
        var storedName = $"{stamp}_{storedKind}{ext}";
        var key = _storage.BuildUserKey(user.UserCode, _storage.VerificationPrefix, storedName);
        try
        {
            await _storage.UploadAsync(key, bytes, type, ct);
        }
        catch (Exception ex)
        {
            return ApiResult<VerificationStatusDto>.Fail("Unable to upload document: " + ex.Message);
        }

        var docs = await LoadStoredVerificationDocsAsync(email, ct);
        var docPath = EncodeVerificationDocs(
            slot == "pan" ? key : docs.Pan ?? "",
            slot == "front" ? key : docs.Front ?? "",
            slot == "back" ? key : docs.Back ?? "",
            slot == "gst" ? key : docs.Gst ?? "",
            slot == "agreement" ? key : docs.Agreement ?? "",
            docs.Accepted);

        var now = AppClock.Now;
        var entity = await _db.FranchiseVerifications.FirstOrDefaultAsync(v => v.UserId == user.Id, ct);
        if (entity == null)
        {
            entity = new Domain.Entities.FranchiseVerification
            {
                UserId = user.Id,
                Status = "pending",
                CreatedAt = now,
            };
            _db.FranchiseVerifications.Add(entity);
        }
        entity.DocumentPath = docPath;
        entity.UpdatedAt = now;

        var original = Path.GetFileName(fileName ?? "");
        await _files.TrackAsync(user.Id, new NewUploadedFile(
            UploadedFileFolder.Verification,
            document,
            string.IsNullOrWhiteSpace(original) ? storedName : original,
            storedName,
            key,
            type,
            bytes.LongLength), ct);

        try
        {
            await _db.SaveChangesAsync(ct);
        }
        catch (Exception ex)
        {
            try { await _storage.DeleteAsync(key, ct); } catch { /* the database row was not saved */ }
            return ApiResult<VerificationStatusDto>.Fail("Unable to save document: " + ex.Message);
        }

        return await GetVerificationAsync(email, ct);
    }

    public async Task<ApiResult<VerificationStatusDto>> SendVerificationCommentAsync(
        string email,
        string? comment,
        Stream? file,
        string? fileName,
        string? contentType,
        long length,
        CancellationToken ct = default)
    {
        email = (email ?? "").Trim();
        if (string.IsNullOrWhiteSpace(email))
            return ApiResult<VerificationStatusDto>.Fail("Email is required.");

        var text = (comment ?? "").Trim();
        if (text.Length > 2000)
            return ApiResult<VerificationStatusDto>.Fail("Comment is too long.");
        var hasFile = file != null && length > 0;
        if (text.Length == 0 && !hasFile)
            return ApiResult<VerificationStatusDto>.Fail("Enter a comment or attach a file.");

        var user = await FindUserAsync(email, ct);
        if (user == null)
            return ApiResult<VerificationStatusDto>.Fail("User not found.");

        var current = await GetVerificationAsync(email, ct);
        if (!current.Success || current.Data == null)
            return ApiResult<VerificationStatusDto>.Fail(current.Message ?? "Unable to load verification.");
        var statusKey = (current.Data.Status ?? "").Trim().ToLowerInvariant();
        if (statusKey is "approved" or "verified")
            return ApiResult<VerificationStatusDto>.Fail("Comments are closed after verification is approved.");

        string? storedKey = null;
        string? storedName = null;
        if (hasFile)
        {
            if (!_storage.IsEnabled)
                return ApiResult<VerificationStatusDto>.Fail("Cloudflare storage is not configured.");
            if (length > 2_500_000)
                return ApiResult<VerificationStatusDto>.Fail("Attachment is too large (max ~2.5MB).");

            var type = (contentType ?? "").Split(';')[0].Trim().ToLowerInvariant();
            var ext = Path.GetExtension(fileName ?? "").ToLowerInvariant();
            var image = type is "image/jpeg" or "image/jpg" or "image/png" or "image/gif" or "image/webp"
                || ext is ".jpg" or ".jpeg" or ".png" or ".gif" or ".webp";
            var pdf = type == "application/pdf" || ext == ".pdf";
            if (!image && !pdf)
                return ApiResult<VerificationStatusDto>.Fail("Please attach an image or PDF (JPG, PNG, GIF, WebP, or PDF).");
            if (ext is not (".jpg" or ".jpeg" or ".png" or ".gif" or ".webp" or ".pdf"))
            {
                ext = type switch
                {
                    "image/png" => ".png",
                    "image/gif" => ".gif",
                    "image/webp" => ".webp",
                    "application/pdf" => ".pdf",
                    _ => ".jpg",
                };
            }
            if (pdf) type = "application/pdf";
            else if (!type.StartsWith("image/", StringComparison.Ordinal))
            {
                type = ext switch
                {
                    ".png" => "image/png",
                    ".gif" => "image/gif",
                    ".webp" => "image/webp",
                    _ => "image/jpeg",
                };
            }

            using var buffer = new MemoryStream();
            await file!.CopyToAsync(buffer, ct);
            var bytes = buffer.ToArray();
            if (bytes.Length == 0 || bytes.Length > 2_500_000)
                return ApiResult<VerificationStatusDto>.Fail("Attachment is too large (max ~2.5MB).");

            var stamp = AppClock.Now.ToString("yyMMddHHmmss", CultureInfo.InvariantCulture);
            storedName = $"{stamp}_comment{ext}";
            storedKey = _storage.BuildUserKey(user.UserCode, _storage.VerificationPrefix, storedName);
            try
            {
                await _storage.UploadAsync(storedKey, bytes, type, ct);
            }
            catch (Exception ex)
            {
                return ApiResult<VerificationStatusDto>.Fail("Unable to upload attachment: " + ex.Message);
            }

            var original = Path.GetFileName(fileName ?? "");
            await _files.TrackAsync(user.Id, new NewUploadedFile(
                UploadedFileFolder.Verification,
                UploadedFileDocument.VerificationComment,
                string.IsNullOrWhiteSpace(original) ? storedName : original,
                storedName,
                storedKey,
                type,
                bytes.LongLength), ct);
        }

        _db.VerificationReviewEvents.Add(new Domain.Entities.VerificationReviewEvent
        {
            UserId = user.Id,
            Kind = "comment",
            Comment = text.Length == 0 ? null : text,
            ActorEmail = user.Email,
            ActorName = user.FullName,
            AttachmentPath = storedKey,
            AttachmentName = string.IsNullOrWhiteSpace(fileName) ? storedName : Path.GetFileName(fileName),
            CreatedAt = AppClock.Now,
        });

        try
        {
            await _db.SaveChangesAsync(ct);
        }
        catch (Exception ex)
        {
            if (!string.IsNullOrWhiteSpace(storedKey))
            {
                try { await _storage.DeleteAsync(storedKey, ct); } catch { /* the comment was not saved */ }
            }
            _log.LogError(ex, "Verification comment failed for {Email}", email);
            return ApiResult<VerificationStatusDto>.Fail("Unable to send the comment. Please try again.");
        }

        return await GetVerificationAsync(email, ct);
    }

    public async Task<ApiResult<VerificationStatusDto>> DeleteVerificationDocumentAsync(
        string email, string kind, CancellationToken ct = default)
    {
        email = (email ?? "").Trim();
        if (string.IsNullOrWhiteSpace(email))
            return ApiResult<VerificationStatusDto>.Fail("Email is required.");

        var slot = (kind ?? "").Trim().ToLowerInvariant();
        var document = slot switch
        {
            "pan" => UploadedFileDocument.Pan,
            "front" => UploadedFileDocument.AadhaarFront,
            "back" => UploadedFileDocument.AadhaarBack,
            "gst" => UploadedFileDocument.GstCertificate,
            "agreement" => UploadedFileDocument.Agreement,
            _ => "",
        };
        if (document.Length == 0)
            return ApiResult<VerificationStatusDto>.Fail("Unknown document.");

        var user = await FindUserAsync(email, ct);
        if (user == null)
            return ApiResult<VerificationStatusDto>.Fail("User not found.");
        if (!PortalMenu.Allows(user, PortalMenu.Verification))
            return ApiResult<VerificationStatusDto>.Fail("You do not have access to this page.");

        var current = await GetVerificationAsync(email, ct);
        if (!current.Success || current.Data == null)
            return ApiResult<VerificationStatusDto>.Fail(current.Message ?? "Unable to load verification.");
        if (current.Data.IsLocked)
            return ApiResult<VerificationStatusDto>.Fail("Documents are approved and cannot be changed.");

        var docs = await LoadStoredVerificationDocsAsync(email, ct);
        var key = slot switch
        {
            "pan" => docs.Pan,
            "front" => docs.Front,
            "back" => docs.Back,
            "gst" => docs.Gst,
            "agreement" => docs.Agreement,
            _ => null,
        };

        var entity = await _db.FranchiseVerifications.FirstOrDefaultAsync(v => v.UserId == user.Id, ct);
        if (entity != null)
        {
            entity.DocumentPath = EncodeVerificationDocs(
                slot == "pan" ? "" : docs.Pan ?? "",
                slot == "front" ? "" : docs.Front ?? "",
                slot == "back" ? "" : docs.Back ?? "",
                slot == "gst" ? "" : docs.Gst ?? "",
                slot == "agreement" ? "" : docs.Agreement ?? "",
                docs.Accepted);
            entity.UpdatedAt = AppClock.Now;
        }

        if (!string.IsNullOrWhiteSpace(key))
        {
            var tracked = await _db.UploadedFiles
                .Where(f => f.UserId == user.Id && f.ObjectKey == key)
                .ToListAsync(ct);
            _db.UploadedFiles.RemoveRange(tracked);
        }

        await _db.SaveChangesAsync(ct);

        if (!string.IsNullOrWhiteSpace(key) && _storage.IsEnabled && _storage.IsUnder(key, _storage.VerificationPrefix))
        {
            try { await _storage.DeleteAsync(key, ct); } catch { /* the form no longer points at this file */ }
        }

        return await GetVerificationAsync(email, ct);
    }

    private readonly record struct VerificationSave(string Stored, NewUploadedFile? Tracked);

    private async Task<VerificationSave?> SaveVerificationImageAsync(
        string userCode, string? base64OrDataUrl, string kind, string document, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(base64OrDataUrl)) return null;
        var raw = base64OrDataUrl.Trim();
        var comma = raw.IndexOf(',');
        if (raw.StartsWith("data:", StringComparison.OrdinalIgnoreCase) && comma > 0)
            raw = raw[(comma + 1)..];

        byte[] bytes;
        try
        {
            bytes = Convert.FromBase64String(raw);
        }
        catch
        {
            throw new InvalidOperationException($"Invalid image data for {kind}.");
        }

        if (bytes.Length == 0) return null;
        if (bytes.Length > 2_500_000)
            throw new InvalidOperationException($"{kind} image is too large (max ~2.5MB).");

        var stamp = AppClock.Now.ToString("yyMMddHHmmss", CultureInfo.InvariantCulture);
        var fileName = $"{stamp}_{kind}.jpg";
        var key = _storage.BuildUserKey(userCode, _storage.VerificationPrefix, fileName);
        await _storage.UploadAsync(key, bytes, "image/jpeg", ct);
        return new VerificationSave(key, new NewUploadedFile(
            UploadedFileFolder.Verification,
            document,
            fileName,
            fileName,
            key,
            "image/jpeg",
            bytes.LongLength));
    }
}
