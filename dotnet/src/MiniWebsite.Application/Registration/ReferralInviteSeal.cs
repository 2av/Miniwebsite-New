using System.Security.Cryptography;
using System.Text;

namespace MiniWebsite.Application.Registration;

/// <summary>Encrypts the invited email and referral code so the registration link cannot be edited.</summary>
public static class ReferralInviteSeal
{
    public static string Protect(string email, string referralCode, string keyMaterial)
    {
        var plain = Encoding.UTF8.GetBytes(email.Trim().ToLowerInvariant() + "\n" + referralCode.Trim());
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

    public static bool TryOpen(string? token, string keyMaterial, out string email, out string referralCode)
    {
        email = "";
        referralCode = "";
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

            var text = Encoding.UTF8.GetString(plain);
            var split = text.Split('\n', 2);
            if (split.Length != 2 || !split[0].Contains('@') || split[1].Length == 0) return false;
            email = split[0];
            referralCode = split[1];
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
