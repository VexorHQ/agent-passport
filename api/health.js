const { emailConfigured } = require('./_auth');
module.exports = (req, res) => res.status(200).json({ ok: true, version: '2.4.0', emailConfigured: emailConfigured() });
