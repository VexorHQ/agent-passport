const crypto = require('crypto');
const { emailConfigured, validEmail, makeToken, rateLimited } = require('./_auth');
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const email = String((req.body || {}).email || '').trim().toLowerCase();
  const purpose = (req.body || {}).purpose === 'signin' ? 'signin' : 'signup';
  if (!validEmail(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
  if (!emailConfigured()) return res.status(503).json({ error: 'Email delivery is not configured on the server yet.', code: 'email_not_configured' });
  if (rateLimited(email)) return res.status(429).json({ error: 'Too many codes requested. Wait a few minutes.' });
  const code = String(crypto.randomInt(100000, 1000000));
  const from = process.env.EMAIL_FROM || 'Agent Passport <onboarding@resend.dev>';
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from, to: [email],
        subject: code + ' is your Agent Passport verification code',
        text: 'Your Agent Passport verification code is ' + code + '.\n\nIt expires in 10 minutes. If you did not request this, ignore this email.\n\nAgent Passport never asks for a seed phrase, private key, or password.',
        html: '<div style="font-family:system-ui,sans-serif;max-width:480px"><h2>Agent Passport</h2><p>Your verification code is:</p><p style="font-size:32px;font-weight:800;letter-spacing:4px">' + code + '</p><p>It expires in 10 minutes. If you did not request this, ignore this email.</p><p style="color:#52615b">Agent Passport never asks for a seed phrase, private key, or password.</p></div>',
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) return res.status(502).json({ error: 'Email provider rejected the send. Check the sender domain configuration.' });
  } catch (e) {
    return res.status(502).json({ error: 'Email delivery failed. Try again.' });
  }
  return res.status(200).json({ ok: true, token: makeToken(email, purpose, code), expiresInSeconds: 600 });
};
