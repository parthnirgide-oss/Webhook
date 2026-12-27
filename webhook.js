import fs from 'fs';
import crypto from 'crypto';

const FILE_PATH = '/tmp/emails.json';

function readEmails() {
  try {
    return JSON.parse(fs.readFileSync(FILE_PATH, 'utf8'));
  } catch {
    return [];
  }
}

// Optional: verify the request genuinely came from Mailgun
// To enable: add MAILGUN_WEBHOOK_SIGNING_KEY to Vercel Environment Variables
function verifyMailgunSignature(payload) {
  const signingKey = process.env.MAILGUN_WEBHOOK_SIGNING_KEY;
  if (!signingKey) return true; // skip verification if key not set yet

  const { timestamp, token, signature } = payload || {};
  if (!timestamp || !token || !signature) return false;

  const encoded = crypto
    .createHmac('sha256', signingKey)
    .update(timestamp.toString().concat(token))
    .digest('hex');

  return encoded === signature;
}

export default function handler(req, res) {
  // CORS headers so your local inbox.html can fetch this endpoint
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();

  // Receive incoming email from Mailgun
  if (req.method === 'POST') {
    const payload = req.body || {};

    if (!verifyMailgunSignature(payload)) {
      return res.status(403).json({ error: 'Invalid Mailgun signature' });
    }

    const emails = readEmails();

    emails.unshift({
      id: Date.now().toString(),
      receivedAt: new Date().toISOString(),
      from: payload.sender || payload.from || 'Unknown',
      to: payload.recipient || payload.to || 'Unknown',
      subject: payload.subject || '(No Subject)',
      text: payload['stripped-text'] || payload['body-plain'] || payload.text || '',
      html: payload['stripped-html'] || payload['body-html'] || payload.html || '',
      signature: payload['stripped-signature'] || '',
      inReplyTo: payload['In-Reply-To'] || null,
      references: payload['References'] || null,
    });

    // Keep the latest 50 messages in /tmp
    fs.writeFileSync(FILE_PATH, JSON.stringify(emails.slice(0, 50), null, 2));
    return res.status(200).json({ ok: true });
  }

  // Return stored emails to your local inbox.html
  if (req.method === 'GET') {
    return res.status(200).json(readEmails());
  }

  // Optional: clear test emails from /tmp
  if (req.method === 'DELETE') {
    try {
      fs.writeFileSync(FILE_PATH, JSON.stringify([], null, 2));
    } catch {
      // ignore if file doesn't exist yet
    }
    return res.status(200).json({ ok: true, cleared: true });
  }

  return res.status(405).json({ error: 'Method not allowed' });
}

