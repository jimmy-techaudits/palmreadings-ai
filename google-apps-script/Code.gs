/**
 * Palm Readings AI: sends the website's emails from your Google Workspace account.
 *
 * The website calls this web app to:
 *   - email each contact form message to hello@palmreadings.ai (Reply goes to the visitor);
 *   - email private reading links (after a free reading, to people who gave their email, and after a purchase).
 * It stores nothing: messages, subscribers and everything else are kept in the website's database and
 * shown on the admin page (palmreadings.ai/admin/).
 *
 * Setup (also in the README, "Email through Google Workspace"):
 *   1. Signed in as hello@palmreadings.ai, go to script.google.com and click New project. Name it "Palm Readings AI email".
 *   2. Replace the code in Code.gs with this file and save.
 *   3. Project Settings (gear) > Script properties > Add script property:
 *        SECRET = a long random string (the same value goes in GOOGLE_SCRIPT_SECRET on the website).
 *      Optional: CONTACT_TO = where contact messages go (default hello@palmreadings.ai).
 *      Optional: FROM_ALIAS = a "Send mail as" alias to send from, if this account isn't hello@ itself.
 *   4. Deploy > New deployment > type "Web app". Execute as: Me. Who has access: Anyone. Deploy and
 *      authorize. Copy the web app URL into GOOGLE_SCRIPT_URL on the website.
 *   5. After editing this code later: Deploy > Manage deployments > edit (pencil) > Version: New version > Deploy.
 */

const DEFAULT_TO = 'hello@palmreadings.ai';

function doPost(e) {
  let data;
  try {
    data = JSON.parse(e.postData.contents);
  } catch (err) {
    return reply({ ok: false, error: 'Invalid JSON' });
  }

  const props = PropertiesService.getScriptProperties();
  const secret = props.getProperty('SECRET');
  if (!secret || data.secret !== secret) return reply({ ok: false, error: 'Unauthorized' });

  try {
    if (data.action === 'contact') {
      sendContactEmail(data, props.getProperty('CONTACT_TO') || DEFAULT_TO, props.getProperty('FROM_ALIAS'));
    } else if (data.action === 'email') {
      send(clean(data.to, 200), clean(data.subject, 200), clean(data.body, 10000), null, props.getProperty('FROM_ALIAS'), clean(data.htmlBody, 100000));
    } else {
      return reply({ ok: false, error: 'Unknown action' });
    }
  } catch (err) {
    console.error(err);
    return reply({ ok: false, error: String(err) });
  }
  return reply({ ok: true });
}

function sendContactEmail(data, to, alias) {
  const subject = '[palmreadings.ai] ' + clean(data.subject || 'Website inquiry', 150);
  const body =
    'New message from the palmreadings.ai contact form.\n\n' +
    'From: ' + clean(data.name, 100) + ' <' + clean(data.email, 200) + '>\n' +
    'Subject: ' + clean(data.subject, 150) + '\n\n' +
    clean(data.message, 5000) +
    '\n\nReply to this email to answer them directly. All messages are also on the admin page: https://palmreadings.ai/admin/#messages';
  send(to, subject, body, clean(data.email, 200), alias);
}

/** body is the plain-text version; htmlBody (optional) is the styled version most mail apps show. */
function send(to, subject, body, replyTo, alias, htmlBody) {
  const options = { name: 'Palm Readings AI' };
  if (replyTo) options.replyTo = replyTo;
  if (htmlBody) options.htmlBody = htmlBody;
  if (alias) {
    options.from = alias;
    GmailApp.sendEmail(to, subject, body, options);
  } else {
    MailApp.sendEmail(Object.assign({ to: to, subject: subject, body: body }, options));
  }
}

function clean(value, max) {
  return String(value === undefined || value === null ? '' : value).slice(0, max);
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
