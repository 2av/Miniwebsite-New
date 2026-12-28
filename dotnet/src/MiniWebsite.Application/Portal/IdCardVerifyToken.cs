using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Options;
using MiniWebsite.Application.Common.Options;

namespace MiniWebsite.Application.Portal;

public interface IIdCardVerifyTokenService
{
    string Protect(int userId);
    bool TryUnprotect(string? token, out int userId);
}

/// <summary>
/// Turns a user id into an opaque URL token. A plain card serial cannot be opened or guessed from the next number.
/// </summary>
public sealed class IdCardVerifyTokenService : IIdCardVerifyTokenService
{
    private readonly byte[] _key;

    public IdCardVerifyTokenService(IOptions<AppOptions> app, IOptions<JwtOptions> jwt)
    {
        var secret = FirstNonEmpty(app.Value.IdCardVerifyKey, jwt.Value.Key);
        _key = string.IsNullOrWhiteSpace(secret)
            ? []
            : SHA256.HashData(Encoding.UTF8.GetBytes("sharebizz-id-card|" + secret.Trim()));
    }

    public string Protect(int userId)
    {
        if (userId <= 0 || _key.Length == 0)
            throw new InvalidOperationException("ID card verify key is not configured.");

        Span<byte> nonce = stackalloc byte[12];
        HMACSHA256.HashData(_key, Encoding.UTF8.GetBytes("id-card-nonce:" + userId)).AsSpan(0, 12).CopyTo(nonce);

        Span<byte> plain = stackalloc byte[4];
        BitConverter.TryWriteBytes(plain, userId);
        Span<byte> cipher = stackalloc byte[4];
        Span<byte> tag = stackalloc byte[16];
        using var aes = new AesGcm(_key, 16);
        aes.Encrypt(nonce, plain, cipher, tag);

        var packed = new byte[32];
        nonce.CopyTo(packed);
        cipher.CopyTo(packed.AsSpan(12));
        tag.CopyTo(packed.AsSpan(16));
        return Base64Url(packed);
    }

    public bool TryUnprotect(string? token, out int userId)
    {
        userId = 0;
        if (_key.Length == 0 || string.IsNullOrWhiteSpace(token)) return false;
        if (IdCardLabels.TryParseCardCode(token, out _)) return false;

        byte[] packed;
        try
        {
            packed = FromBase64Url(token.Trim());
        }
        catch (FormatException)
        {
            return false;
        }

        if (packed.Length != 32) return false;

        var nonce = packed.AsSpan(0, 12);
        var cipher = packed.AsSpan(12, 4);
        var tag = packed.AsSpan(16, 16);
        Span<byte> plain = stackalloc byte[4];
        try
        {
            using var aes = new AesGcm(_key, 16);
            aes.Decrypt(nonce, cipher, tag, plain);
        }
        catch (CryptographicException)
        {
            return false;
        }

        userId = BitConverter.ToInt32(plain);
        return userId > 0;
    }

    private static string? FirstNonEmpty(params string?[] values) =>
        values.FirstOrDefault(v => !string.IsNullOrWhiteSpace(v));

    private static string Base64Url(byte[] bytes) =>
        Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    private static byte[] FromBase64Url(string value)
    {
        var padded = value.Replace('-', '+').Replace('_', '/');
        padded = padded.PadRight(padded.Length + (4 - padded.Length % 4) % 4, '=');
        return Convert.FromBase64String(padded);
    }
}
