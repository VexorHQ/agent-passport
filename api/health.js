const { emailConfigured } = require('./_auth');
module.exports = (req, res) => res.status(200).json({ ok: true, version: '2.5.0', emailConfigured: emailConfigured() });
