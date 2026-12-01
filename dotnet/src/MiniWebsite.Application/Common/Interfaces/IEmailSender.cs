namespace MiniWebsite.Application.Common.Interfaces;

public interface IEmailSender
{
    Task SendAsync(string toEmail, string subject, string htmlBody, CancellationToken cancellationToken = default);

    /// <summary>
    /// <paramref name="replyToMailbox"/> is a configured mailbox name, such as Support or Billing.
    /// The message is sent from noreply.
    /// </summary>
    Task SendAsync(string toEmail, string subject, string htmlBody, string replyToMailbox, CancellationToken cancellationToken = default);

    /// <summary>Sends from <paramref name="fromMailbox"/> and sets Reply-To to <paramref name="replyToMailbox"/>.</summary>
    Task SendAsync(
        string toEmail,
        string subject,
        string htmlBody,
        string fromMailbox,
        string replyToMailbox,
        CancellationToken cancellationToken = default);
}
