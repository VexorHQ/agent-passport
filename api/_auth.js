// Shared email-code auth helpers. Secrets stay server-side (env only).
const crypto = require('crypto');
const TTL_MS = 10 * 60 * 1000;
function secret() { return process.env.AUTH_SECRET || ''; }
function emailConfigured() { return !!(process.env.RESEND_API_KEY && secret()); }
function validEmail(e) { return typeof e === 'string' && e.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e); }
function codeHash(email, code) {
  return crypto.createHmac('sha256', secret()).update(email + ':' + code).digest('hex');
}
function makeToken(email, purpose, code) {
  const payload = Buffer.from(JSON.stringify({
    email, purpose, h: codeHash(email, code), exp: Date.now() + TTL_MS,
  })).toString('base64url');
  const sig = crypto.createHmac('sha256', secret()).update(payload).digest('base64url');
  return payload + '.' + sig;
}
function verifyToken(email, purpose, code, token) {
  if (!secret() || typeof token !== 'string') return false;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return false;
  const expect = crypto.createHmac('sha256', secret()).update(payload).digest('base64url');
  if (sig.length !== expect.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expect))) return false;
  let data;
  try { data = JSON.parse(Buffer.from(payload, 'base64url').toString()); } catch (e) { return false; }
  if (data.email !== email || data.purpose !== purpose || Date.now() > data.exp) return false;
  const h = codeHash(email, String(code || ''));
  return h.length === data.h.length && crypto.timingSafeEqual(Buffer.from(h), Buffer.from(data.h));
}
// Best-effort in-memory rate limit (per warm instance): 3 codes / 10 min / email.
const hits = new Map();
function rateLimited(email) {
  const now = Date.now();
  const arr = (hits.get(email) || []).filter(t => now - t < TTL_MS);
  if (arr.length >= 3) { hits.set(email, arr); return true; }
  arr.push(now); hits.set(email, arr); return false;
}
module.exports = { TTL_MS, emailConfigured, validEmail, makeToken, verifyToken, rateLimited };
