const { emailConfigured, validEmail, verifyToken } = require('./_auth');
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!emailConfigured()) return res.status(503).json({ error: 'Email delivery is not configured on the server yet.', code: 'email_not_configured' });
  const b = req.body || {};
  const email = String(b.email || '').trim().toLowerCase();
  const purpose = b.purpose === 'signin' ? 'signin' : 'signup';
  if (!validEmail(email) || !verifyToken(email, purpose, b.code, b.token)) {
    return res.status(401).json({ error: 'Code does not match or has expired. Request a new code.' });
  }
  return res.status(200).json({ ok: true, email });
};
