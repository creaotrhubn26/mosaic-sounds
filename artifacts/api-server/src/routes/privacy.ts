import { Router } from "express";

const router = Router();

// Legal pages served at /api/privacy and /api/terms (linked from the app's paywall and
// Settings, and to be entered in App Store Connect / Google Play Console).
//
// The provider's identity is configured per deployment so it never has to be hard-coded:
//   LEGAL_ENTITY_NAME   defaults to "Creatorhub AS"
//   LEGAL_ORG_NUMBER    Norwegian organisation number (org.nr.)
//   LEGAL_ADDRESS       postal address
//   LEGAL_CONTACT_EMAIL defaults to support@mosaicbeats.app
// Missing values render as a visible red placeholder so an incomplete page is obvious.

const LAST_UPDATED = "2 December 2026";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function configured(name: string, placeholder: string): string {
  const value = process.env[name]?.trim();
  return value ? escapeHtml(value) : `<span class="missing">[${placeholder}]</span>`;
}

function legalEntity() {
  const email = escapeHtml(process.env.LEGAL_CONTACT_EMAIL?.trim() || "support@mosaicbeats.app");
  return {
    name: escapeHtml(process.env.LEGAL_ENTITY_NAME?.trim() || "Creatorhub AS"),
    orgNumber: configured("LEGAL_ORG_NUMBER", "organisation number"),
    address: configured("LEGAL_ADDRESS", "postal address"),
    email,
    emailLink: `<a href="mailto:${email}">${email}</a>`,
  };
}

function renderPage(title: string, body: string, otherLink: { href: string; label: string }): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title} — Mosaic Beats</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { background: #0F0708; color: #FAF0E6; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; padding: 40px 24px; max-width: 760px; margin: 0 auto; line-height: 1.7; }
    h1 { color: #D4A017; font-size: 28px; margin-bottom: 8px; }
    .sub { color: #6B5F5A; font-size: 13px; margin-bottom: 36px; }
    h2 { color: #C8102E; font-size: 17px; margin: 32px 0 10px; }
    h3 { color: #FAF0E6; font-size: 15px; margin: 18px 0 6px; }
    p { color: #d4c5b5; font-size: 15px; margin-bottom: 12px; }
    ul { color: #d4c5b5; font-size: 15px; padding-left: 20px; margin-bottom: 12px; }
    li { margin-bottom: 6px; }
    a { color: #D4A017; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 12px; font-size: 14px; color: #d4c5b5; }
    th, td { text-align: left; vertical-align: top; padding: 8px 6px; border-bottom: 1px solid #2a1517; }
    th { color: #FAF0E6; font-weight: 600; }
    .missing { color: #C8102E; font-weight: 700; }
    .footer { margin-top: 48px; padding-top: 24px; border-top: 1px solid #1A0B0C; color: #6B5F5A; font-size: 13px; }
  </style>
</head>
<body>
${body}
  <div class="footer">
    <p><a href="${otherLink.href}">${otherLink.label}</a></p>
  </div>
</body>
</html>`;
}

function privacyPolicyHtml(): string {
  const e = legalEntity();
  return renderPage(
    "Privacy Policy",
    `
  <h1>Privacy Policy</h1>
  <p class="sub">Mosaic Beats · Last updated: ${LAST_UPDATED}</p>

  <p>This policy explains what personal data the Mosaic Beats app, DJ Dashboard and related services ("Mosaic Beats", "we") process, why, and what rights you have under the EU General Data Protection Regulation (GDPR) as applied in Norway through the Personal Data Act (personopplysningsloven).</p>

  <h2>1. Who is responsible</h2>
  <p>The data controller is ${e.name}, organisation number ${e.orgNumber}, ${e.address}. Contact us about privacy at ${e.emailLink}.</p>

  <h2>2. What we collect and why</h2>
  <table>
    <tr><th>Data</th><th>Purpose</th><th>Legal basis (GDPR)</th></tr>
    <tr>
      <td><strong>Account data</strong> — if you choose to sign in: your name, email address (with Sign in with Apple this may be an Apple relay address) and, for Google, your profile picture. Signing in is optional.</td>
      <td>Create and secure your account; sync your plans across devices.</td>
      <td>Contract, art. 6(1)(b).</td>
    </tr>
    <tr>
      <td><strong>Your plans</strong> — event type, event date, names you enter (for example the couple's names), cultures, languages, vibe settings, playlist sets, DJ notes, liked/avoided songs, custom songs and moments, search history.</td>
      <td>Provide the planning features and music recommendations.</td>
      <td>Contract, art. 6(1)(b). See section 3 for cultural and religious choices.</td>
    </tr>
    <tr>
      <td><strong>Device ID</strong> — a random identifier created by the app, used even when you are not signed in.</td>
      <td>Store your plans on our server without an account and merge them into your account if you sign in.</td>
      <td>Contract, art. 6(1)(b).</td>
    </tr>
    <tr>
      <td><strong>Push token</strong> — a notification address for your device.</td>
      <td>Notify you of guest song requests and event reminders.</td>
      <td>Consent, art. 6(1)(a), given through your device's notification permission. You can withdraw it in your device settings.</td>
    </tr>
    <tr>
      <td><strong>Guest song requests</strong> — the name a guest types and the requested song.</td>
      <td>Deliver requests from guests to the event host.</td>
      <td>Legitimate interest, art. 6(1)(f), in running the guest request feature the host has turned on.</td>
    </tr>
    <tr>
      <td><strong>Connected services</strong> — if you connect YouTube: an encrypted access token and your channel's ID, name and picture. If you connect Spotify: an encrypted access token, your Spotify user ID and display name. When you search Spotify or Apple Music to import a song, only the search words are sent.</td>
      <td>Create playlists and import music at your request.</td>
      <td>Contract, art. 6(1)(b).</td>
    </tr>
    <tr>
      <td><strong>Purchases</strong> — an anonymous purchase ID and your subscription status. Payment details are handled by Apple or Google; we never see them.</td>
      <td>Unlock paid features and restore purchases.</td>
      <td>Contract, art. 6(1)(b).</td>
    </tr>
    <tr>
      <td><strong>Technical logs</strong> — requests to our server, including IP address, time and the address requested.</td>
      <td>Operate, secure and debug the service.</td>
      <td>Legitimate interest, art. 6(1)(f).</td>
    </tr>
  </table>
  <p>We do not use advertising, we do not sell personal data, and the app contains no third-party analytics or tracking SDKs.</p>

  <h2>3. Cultural and religious choices</h2>
  <p>Some choices you can make, for example selecting a Nikkah, a Sikh ceremony or a particular cultural background, may reveal your religious beliefs or ethnic origin, which are special categories of personal data under GDPR art. 9. These choices are always optional. We use them only to recommend music for your event, never for any other profiling, and never share them for advertising.</p>
  <p>We process them only with your explicit consent (art. 9(2)(a)). The app asks for it in a separate step before you can choose cultures or a culture-specific event type (Mehendi, Sangeet, Nikkah). If you do not consent, you can still use Mosaic Beats with general song suggestions. We store when you consented or declined, and which version of the request you answered, so that we can document your consent.</p>
  <p>You can withdraw your consent at any time in <strong>Settings → Legal → Cultural &amp; religious personalisation</strong>. Your cultural choices are then deleted from the app and from our servers, and culture-specific event types are changed to Wedding. Withdrawal does not affect processing that took place before it.</p>

  <h2>4. Who we share data with</h2>
  <p>We use the following service providers (data processors or independent services) to run Mosaic Beats:</p>
  <ul>
    <li><strong>Clerk</strong> (USA) — sign-in and account management.</li>
    <li><strong>Netlify</strong> (USA) and our PostgreSQL database provider — hosting of our website and server, and storage of synced data.</li>
    <li><strong>Anthropic</strong> (USA) — AI ranking of your event's moments and song suggestions per culture, using the Claude model. Only used if you have consented to cultural personalisation (section 3). We send your selected cultures, music languages, event type and app language, together with the app's standard moments and candidate songs from our catalogue; no names, email addresses, device IDs or your own notes. See <a href="https://www.anthropic.com/legal/privacy">Anthropic's Privacy Policy</a>.</li>
    <li><strong>RevenueCat</strong> (USA) — in-app purchase management. See the <a href="https://www.revenuecat.com/privacy">RevenueCat Privacy Policy</a>.</li>
    <li><strong>Expo</strong> (USA) — delivery of push notifications.</li>
    <li><strong>Apple</strong> — 30-second song previews and album artwork are fetched from Apple Music / iTunes. Our server only sends song titles and artist names; your device then loads the audio and images directly from Apple, which means Apple receives your IP address. See <a href="https://www.apple.com/legal/privacy/">Apple's Privacy Policy</a>.</li>
    <li><strong>Google / YouTube</strong> — music videos are played through YouTube's embedded player (privacy-enhanced mode), and YouTube features use the YouTube API Services (section 5). See the <a href="https://policies.google.com/privacy">Google Privacy Policy</a>.</li>
    <li><strong>Spotify</strong> (Sweden) — song search when you import a song (search words only), and, if you connect your Spotify account, creating playlists from your sets. See the <a href="https://www.spotify.com/legal/privacy-policy/">Spotify Privacy Policy</a>.</li>
  </ul>
  <p>Several of these providers are located in or process data in the USA. Such transfers are based on the EU–US Data Privacy Framework where the provider is certified, and otherwise on the European Commission's standard contractual clauses (GDPR art. 46). We may also disclose data where required by law.</p>

  <h2>5. YouTube API Services</h2>
  <p>Mosaic Beats uses YouTube API Services. By using the YouTube features you agree to be bound by the <a href="https://www.youtube.com/t/terms">YouTube Terms of Service</a>, and Google's processing is governed by the <a href="https://policies.google.com/privacy">Google Privacy Policy</a>.</p>
  <p>If you connect your YouTube account, we access your channel's ID, name and picture and the ability to create playlists on your channel. We use this access only to show which channel is connected and to create playlists you ask for. We store the access token encrypted and never share it.</p>
  <p>Mosaic Beats' use and transfer of information received from Google APIs adheres to the <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>, including the Limited Use requirements.</p>
  <p>You can disconnect at any time by deleting your account in the app, or by revoking access on <a href="https://security.google.com/settings/security/permissions">Google's security settings page</a>.</p>

  <h2>6. How long we keep data</h2>
  <ul>
    <li><strong>Account and synced plans</strong>: until you delete your account. Deletion removes them from our database immediately; copies may remain in our providers' backups for a limited period until they are overwritten.</li>
    <li><strong>Anonymous device data</strong> (when you are not signed in): kept while you use the app. Contact us to have it deleted.</li>
    <li><strong>Guest song requests</strong>: deleted automatically after 24 hours. Only the event host can see them.</li>
    <li><strong>Spotify and YouTube connections</strong>: until you disconnect them or delete your account.</li>
    <li><strong>Push tokens</strong>: until you delete your account or ask us to delete them; they stop working when you uninstall the app.</li>
    <li><strong>Technical logs</strong>: kept for a limited period according to our hosting provider's log retention.</li>
    <li>Data stored locally on your device stays there until you delete the app or its data.</li>
  </ul>

  <h2>7. Deleting your account</h2>
  <p>You can delete your account at any time in the app under <strong>Settings → Account → Delete account</strong>. This permanently deletes your account, your synced data on all your devices and the YouTube and Spotify connections, and resets the app on that device. You can also ask us to delete your data by emailing ${e.emailLink}. Deleting your account does not cancel a subscription; cancel that in your App Store or Google Play account settings.</p>

  <h2>8. Your rights</h2>
  <p>You have the right to access, correct and delete your personal data, to restrict or object to our processing, to data portability, and to withdraw consent at any time without affecting processing carried out before the withdrawal. Contact us at ${e.emailLink} to use these rights; we will answer within one month.</p>
  <p>You also have the right to complain to the Norwegian Data Protection Authority, <a href="https://www.datatilsynet.no">Datatilsynet</a>, or to the data protection authority where you live.</p>

  <h2>9. Security</h2>
  <p>Data is transferred over encrypted connections (HTTPS). Sign-in sessions are managed by Clerk, and YouTube access tokens are encrypted at rest.</p>

  <h2>10. Children</h2>
  <p>Mosaic Beats is not directed at children under 13, and we do not knowingly collect personal data from them. If you believe a child has given us personal data, contact us and we will delete it.</p>

  <h2>11. Changes</h2>
  <p>We will update this policy when our processing changes and show the date of the latest version at the top. Material changes will be announced in the app.</p>

  <h2>12. Contact</h2>
  <p>${e.name}, ${e.address} · ${e.emailLink}</p>
`,
    { href: "./terms", label: "Terms of Use" },
  );
}

function termsHtml(): string {
  const e = legalEntity();
  return renderPage(
    "Terms of Use",
    `
  <h1>Terms of Use</h1>
  <p class="sub">Mosaic Beats · Last updated: ${LAST_UPDATED}</p>

  <h2>1. About these terms</h2>
  <p>These terms apply to your use of the Mosaic Beats app, DJ Dashboard and related services ("Mosaic Beats"), provided by ${e.name}, organisation number ${e.orgNumber}, ${e.address} ("we"). By using Mosaic Beats you accept these terms. Our <a href="./privacy">Privacy Policy</a> explains how we handle personal data.</p>

  <h2>2. The service</h2>
  <p>Mosaic Beats is a planning tool that helps you choose music for weddings and other events. Song suggestions, AI suggestions, tempo, energy and similar information are provided as guidance and may contain errors.</p>
  <p>Mosaic Beats does not sell, license or distribute music. Song previews are provided by Apple Music, and videos are played through YouTube; both are subject to those services' own terms.</p>

  <h2>3. Playing music at your event</h2>
  <p>Using Mosaic Beats does not give you any right to play music in public. Playing recorded music at a wedding, party, corporate event or other public or semi-public gathering may require licences from collective management organisations (in Norway, for example TONO and Gramo). Obtaining any such licences is the responsibility of the event organiser, venue or DJ.</p>

  <h2>4. Your account</h2>
  <p>You can use Mosaic Beats without an account, or sign in with Google to sync across devices. You must be at least 13 years old to use Mosaic Beats, and you need a parent's or guardian's permission to make purchases if you are under 18. Keep your Google account secure; you are responsible for activity under your account.</p>
  <p>You can delete your account at any time under <strong>Settings → Account → Delete account</strong>.</p>

  <h2>5. Purchases and subscriptions</h2>
  <ul>
    <li>Paid features (Mosaic Beats Pro and the Wedding Pack) are sold through the Apple App Store or Google Play, and payment is charged to your Apple ID or Google Play account when you confirm the purchase.</li>
    <li>Subscriptions renew automatically for the same period and price unless you cancel at least 24 hours before the end of the current period. Your account is charged for renewal within 24 hours before the period ends. Prices and billing periods are shown in the app before you buy.</li>
    <li>You can manage and cancel subscriptions in your App Store or Google Play account settings. Deleting the app or your Mosaic Beats account does not cancel a subscription.</li>
    <li>Refunds are handled by Apple or Google under their refund policies.</li>
    <li>Nothing in these terms limits the rights you have as a consumer under mandatory law, including the Norwegian Consumer Purchases Act (forbrukerkjøpsloven) and the Cancellation Act (angrerettloven).</li>
  </ul>

  <h2>6. Third-party services</h2>
  <p>Some features rely on services we do not control: YouTube, Apple Music, Spotify, Google sign-in and others. Your use of them is governed by their own terms. By using the YouTube features you agree to be bound by the <a href="https://www.youtube.com/t/terms">YouTube Terms of Service</a>. Those services may change or stop working, and we are not responsible for their content or availability.</p>
  <p>Song titles, artist names, album artwork, logos and trademarks belong to their respective owners. Mosaic Beats is not affiliated with or endorsed by them.</p>

  <h2>7. Your content</h2>
  <p>You keep ownership of the content you add, such as playlist names, notes, custom songs and moments. You give us permission to store and process it only as needed to provide Mosaic Beats to you. Guests who send song requests are responsible for what they write, and hosts can delete requests.</p>

  <h2>8. Acceptable use</h2>
  <p>Do not use Mosaic Beats to break the law, infringe others' rights, send offensive or harassing content through guest requests, interfere with or attempt to gain unauthorised access to our systems, or scrape or resell the service or its data.</p>

  <h2>9. Our rights</h2>
  <p>Mosaic Beats, including its design, software, curated song database and branding, belongs to us or our licensors. You receive a personal, non-transferable right to use the app for its intended purpose.</p>

  <h2>10. Liability</h2>
  <p>We work to keep Mosaic Beats available and accurate, but the service is provided as it is and as available. To the extent permitted by law, we are not liable for indirect losses, or for losses caused by third-party services, music licensing at your event, or errors in song information. This does not limit liability that cannot be limited by law, including liability for gross negligence or intent, or your mandatory rights as a consumer.</p>

  <h2>11. Suspension and termination</h2>
  <p>You can stop using Mosaic Beats and delete your account at any time. We may suspend or terminate access if you seriously or repeatedly breach these terms. If we discontinue Mosaic Beats, we will give reasonable notice in the app.</p>

  <h2>12. App Store terms</h2>
  <p>If you downloaded Mosaic Beats from the Apple App Store: these terms are between you and us, not Apple. Apple is not responsible for the app, its content, maintenance or support, or for handling any claims relating to it, including product liability, legal compliance or intellectual property claims. If the app fails to conform to an applicable warranty, you may notify Apple, and Apple will refund the purchase price, if any; Apple has no other warranty obligation. You must comply with applicable third-party terms when using the app, and you confirm that you are not located in a country subject to a US government embargo and are not on any US government list of prohibited or restricted parties. Apple and its subsidiaries are third-party beneficiaries of these terms and may enforce them against you. Apple's <a href="https://www.apple.com/legal/internet-services/itunes/dev/stdeula/">Standard End User License Agreement</a> applies to the extent it does not conflict with these terms.</p>

  <h2>13. Changes to these terms</h2>
  <p>We may update these terms, for example when we add features or when the law changes. We will show the date of the latest version at the top and announce material changes in the app before they take effect.</p>

  <h2>14. Governing law and disputes</h2>
  <p>These terms are governed by Norwegian law. If we disagree, contact us first so we can try to solve it. Consumers can also get help from the Norwegian Consumer Council (Forbrukerrådet), and may bring the case before the Consumer Disputes Commission (Forbrukerklageutvalget) or the courts. Mandatory consumer protection rules of your country of residence and your right to bring proceedings at your home court are not affected.</p>

  <h2>15. Contact</h2>
  <p>${e.name}, ${e.address} · ${e.emailLink}</p>
`,
    { href: "./privacy", label: "Privacy Policy" },
  );
}

router.get("/privacy", (_req, res) => {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.send(privacyPolicyHtml());
});

router.get("/terms", (_req, res) => {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.send(termsHtml());
});

export default router;
