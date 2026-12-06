// Emails sent through the Google Workspace Apps Script: the private reading link, after a free
// reading (to people who gave their email) and after a purchase (to the address used at checkout).
// Each email has a styled HTML version and a plain-text version for mail apps that don't show HTML.
import { BUSINESS } from '../shared/business';
import type { Env } from './env';
import { sendToGoogle } from './google';

const PRIVATE_NOTE = 'Keep this link private: anyone who has it can see your reading. You can delete your reading anytime from the same page.';

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function textFooter(unsubscribeUrl?: string): string {
  return ['', PRIVATE_NOTE, '', `${BUSINESS.name}, ${BUSINESS.legalName}`, BUSINESS.postalAddress, unsubscribeUrl ? `Unsubscribe from our emails: ${unsubscribeUrl}` : '']
    .filter((l, i, a) => l !== '' || a[i - 1] !== '')
    .join('\n');
}

interface EmailContent {
  /** Hidden preview line shown after the subject in most inboxes. */
  preheader: string;
  eyebrow: string;
  /** Heading, with the last words in the italic accent. */
  heading: [string, string];
  paragraphs: string[];
  /** Optional checklist under the paragraphs. */
  list?: string[];
  button: string;
  link: string;
  unsubscribeUrl?: string;
}

const SERIF = "Georgia, 'Times New Roman', serif";
const SANS = "'Helvetica Neue', Helvetica, Arial, sans-serif";

/** A table-based layout with inline styles, which is what mail apps (Gmail, Outlook, Apple Mail) render reliably. */
function renderHtml(c: EmailContent): string {
  const origin = new URL(c.link).origin;
  const p = (t: string) => `<p style="margin:0 0 16px;font-family:${SANS};font-size:16px;line-height:1.6;color:#3d2f5c;">${esc(t)}</p>`;
  const list = c.list?.length
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:4px 0 20px;">${c.list
        .map(
          (t) =>
            `<tr><td width="26" valign="top" style="padding:5px 0;font-family:${SANS};font-size:15px;color:#c9962f;">&#10022;</td><td style="padding:5px 0;font-family:${SANS};font-size:15px;line-height:1.5;color:#3d2f5c;">${esc(t)}</td></tr>`,
        )
        .join('')}</table>`
    : '';
  const unsubscribe = c.unsubscribeUrl
    ? `<br><a href="${esc(c.unsubscribeUrl)}" style="color:#8a7cae;text-decoration:underline;">Unsubscribe from our emails</a>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light only">
<title>${esc(c.heading.join(' '))}</title>
</head>
<body style="margin:0;padding:0;background:#efe9fb;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#efe9fb;font-size:1px;line-height:1px;">${esc(c.preheader)}</div>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:#efe9fb;">
<tr><td align="center" style="padding:32px 16px;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:560px;">
    <tr><td align="center" style="padding:0 0 20px;">
      <a href="${esc(origin)}/" style="text-decoration:none;"><img src="${esc(origin)}/images/palm-readings-ai-logo-420.png" width="180" height="77" alt="${esc(BUSINESS.name)}" style="display:block;border:0;width:180px;height:auto;"></a>
    </td></tr>
    <tr><td style="background:#ffffff;border-radius:20px;border:1px solid #e2d8f5;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
        <tr><td style="height:6px;line-height:6px;font-size:0;background:#f2bc6b;background-image:linear-gradient(90deg,#7a4fd0,#f2bc6b);border-radius:20px 20px 0 0;">&nbsp;</td></tr>
        <tr><td style="padding:36px 36px 12px;">
          <p style="margin:0 0 10px;font-family:${SANS};font-size:12px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:#a8781f;">${esc(c.eyebrow)}</p>
          <h1 style="margin:0 0 20px;font-family:${SERIF};font-size:30px;line-height:1.25;font-weight:normal;color:#1a0b2e;">${esc(c.heading[0])} <em style="color:#7a4fd0;">${esc(c.heading[1])}</em></h1>
          ${c.paragraphs.map(p).join('\n          ')}
          ${list}
        </td></tr>
        <tr><td align="center" style="padding:8px 36px 32px;">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0">
            <tr><td align="center" bgcolor="#f2bc6b" style="border-radius:999px;background:#f2bc6b;">
              <a href="${esc(c.link)}" style="display:inline-block;padding:15px 34px;font-family:${SANS};font-size:17px;font-weight:bold;color:#1a0b2e;text-decoration:none;border-radius:999px;">${esc(c.button)} &rarr;</a>
            </td></tr>
          </table>
          <p style="margin:18px 0 0;font-family:${SANS};font-size:13px;line-height:1.5;color:#8a7cae;">Or copy this link into your browser:<br><a href="${esc(c.link)}" style="color:#7a4fd0;word-break:break-all;">${esc(c.link)}</a></p>
        </td></tr>
        <tr><td style="padding:18px 36px 28px;border-top:1px solid #efe9fb;">
          <p style="margin:0;font-family:${SANS};font-size:13px;line-height:1.55;color:#6b5d8c;">&#128274; ${esc(PRIVATE_NOTE)}</p>
        </td></tr>
      </table>
    </td></tr>
    <tr><td align="center" style="padding:22px 12px 0;font-family:${SANS};font-size:12px;line-height:1.6;color:#8a7cae;">
      ${esc(BUSINESS.name)}, ${esc(BUSINESS.legalName)}<br>${esc(BUSINESS.postalAddress)}<br>
      <a href="mailto:${esc(BUSINESS.email)}" style="color:#8a7cae;text-decoration:underline;">${esc(BUSINESS.email)}</a>${unsubscribe}
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;
}

/** After a free reading, to someone who gave their email (and agreed to marketing emails). */
export function sendFreeReadingEmail(env: Env, to: string, link: string, unsubscribeUrl: string) {
  return sendToGoogle(env, 'email', {
    to,
    subject: 'Your palm reading is ready',
    body: [
      'Thank you for your reading. Here is your private link:',
      link,
      '',
      'Your free reading shows your life at a glance and what each of your hands shows. Whenever you like, you can unlock the full reading (your timeline, love and marriage, career, money and more) from the same link.',
      textFooter(unsubscribeUrl),
    ].join('\n'),
    htmlBody: renderHtml({
      preheader: 'Your private link is inside. Open it anytime to see what your hands show.',
      eyebrow: 'Your free reading',
      heading: ['Your palm reading is', 'ready'],
      paragraphs: [
        'Thank you for your reading. It’s saved at your own private link, so you can come back to it anytime.',
        'Your free reading shows your life at a glance and what each of your hands shows. Whenever you like, you can unlock the full reading from the same page:',
      ],
      list: ['Your life timeline', 'Love and marriage', 'Career and money', 'Your life path, reflection and mantra'],
      button: 'Open your reading',
      link,
      unsubscribeUrl,
    }),
  });
}

/** After a purchase, to the email used at checkout. Transactional: no marketing consent needed. */
export function sendPaidReadingEmail(env: Env, to: string, link: string) {
  return sendToGoogle(env, 'email', {
    to,
    subject: 'Your full palm reading',
    body: ['Thank you for your purchase. Your full palm reading is at this private link:', link, textFooter()].join('\n'),
    htmlBody: renderHtml({
      preheader: 'Thank you for your purchase. Your full reading is ready at your private link.',
      eyebrow: 'Your full reading',
      heading: ['Thank you. Your full reading is', 'unlocked'],
      paragraphs: [
        'Every section of your reading is written from your own lines, with your timeline and the paths that fit you. It’s saved at your private link, so you can come back to it, or save it as a PDF, anytime.',
      ],
      button: 'Read your full reading',
      link,
    }),
  });
}
