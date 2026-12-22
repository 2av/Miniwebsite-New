using System.Security.Cryptography;
using System.Text;

namespace MiniWebsite.Application.Portal;

/// <summary>Encrypts a referral offer code so the discount cannot be edited in the registration link.</summary>
public static class ReferralOfferSeal
{
    public static string Protect(string code, string keyMaterial)
    {
        var plain = Encoding.UTF8.GetBytes((code ?? "").Trim().ToUpperInvariant());
        var nonce = RandomNumberGenerator.GetBytes(12);
        var cipher = new byte[plain.Length];
        var tag = new byte[16];
        using (var aes = new AesGcm(Key(keyMaterial), tag.Length))
            aes.Encrypt(nonce, plain, cipher, tag);

        var packed = new byte[nonce.Length + tag.Length + cipher.Length];
        Buffer.BlockCopy(nonce, 0, packed, 0, nonce.Length);
        Buffer.BlockCopy(tag, 0, packed, nonce.Length, tag.Length);
        Buffer.BlockCopy(cipher, 0, packed, nonce.Length + tag.Length, cipher.Length);
        return Base64Url(packed);
    }

    public static bool TryOpen(string? token, string keyMaterial, out string code)
    {
        code = "";
        if (string.IsNullOrWhiteSpace(token)) return false;
        try
        {
            var packed = FromBase64Url(token.Trim());
            if (packed.Length < 12 + 16 + 1) return false;
            var nonce = packed.AsSpan(0, 12);
            var tag = packed.AsSpan(12, 16);
            var cipher = packed.AsSpan(28);
            var plain = new byte[cipher.Length];
            using (var aes = new AesGcm(Key(keyMaterial), 16))
                aes.Decrypt(nonce, cipher, tag, plain);

            var text = Encoding.UTF8.GetString(plain).Trim().ToUpperInvariant();
            if (text.Length == 0 || text.Length > 16) return false;
            code = text;
            return true;
        }
        catch (CryptographicException)
        {
            return false;
        }
        catch (FormatException)
        {
            return false;
        }
    }

    private static byte[] Key(string keyMaterial) =>
        SHA256.HashData(Encoding.UTF8.GetBytes(keyMaterial ?? ""));

    private static string Base64Url(byte[] bytes) =>
        Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    private static byte[] FromBase64Url(string token)
    {
        var padded = token.Replace('-', '+').Replace('_', '/');
        padded = padded.PadRight(padded.Length + (4 - padded.Length % 4) % 4, '=');
        return Convert.FromBase64String(padded);
    }
}
