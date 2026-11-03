// Sends a plain-text e-mail. Three ways, tried in this order:
//  1. Brevo (free mail service, set BREVO_API_KEY + MAIL_FROM_EMAIL on Render) - used for bulk "Send test"
//  2. The Google "mail helper" (MAIL_RELAY_URL + MAIL_RELAY_SECRET) - used for sign-in codes and reports
//  3. Nothing set (your own computer): the e-mail is printed in the server window instead.
export const sendMail = async ({ to, subject, body }) => {
  const brevoKey = process.env.BREVO_API_KEY;
  const fromEmail = process.env.MAIL_FROM_EMAIL;

  if (brevoKey && fromEmail) {
    const r = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": brevoKey, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        sender: { name: process.env.MAIL_FROM_NAME || "Speed Math Team", email: fromEmail },
        to: [{ email: to }],
        ...(process.env.MAIL_REPLY_TO ? { replyTo: { email: process.env.MAIL_REPLY_TO } } : {}),
        subject,
        textContent: body,
      }),
      signal: AbortSignal.timeout(30000),
    });
    if (!r.ok) {
      const data = await r.json().catch(() => ({}));
      throw new Error(data?.message || `mail service said ${r.status}`);
    }
    return { ok: true };
  }

  const relayUrl = process.env.MAIL_RELAY_URL;
  const relaySecret = process.env.MAIL_RELAY_SECRET;
  if (!relayUrl || !relaySecret) {
    console.log(`\n--- E-MAIL (not sent: no mail helper set) ---\nTo: ${to}\nSubject: ${subject}\n\n${body}\n---------------------------------------------\n`);
    return { ok: true, local: true };
  }
  const r = await fetch(relayUrl, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({
      secret: relaySecret,
      to,
      subject,
      body,
      fromName: process.env.MAIL_FROM_NAME || "Bhanzu Speed Math",
      replyTo: process.env.MAIL_REPLY_TO || "",
    }),
    redirect: "follow",
    signal: AbortSignal.timeout(30000),
  });
  const data = await r.json().catch(() => null);
  if (!data?.ok) throw new Error(data?.error || "mail helper did not accept the e-mail");
  return { ok: true };
};
