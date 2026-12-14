(function (root) {
  "use strict";
  function passportId(seed) {
    var h1 = 0x811c9dc5, h2 = 0x01000193, s = String(seed || Date.now());
    for (var i = 0; i < s.length; i++) {
      h1 = Math.imul(h1 ^ s.charCodeAt(i), 0x01000193) >>> 0;
      h2 = Math.imul(h2 + s.charCodeAt(i) * (i + 7), 0x85ebca6b) >>> 0;
    }
    return "passport:local:" + h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
  }
  function isPublicWallet(w) {
    if (!w) return true;
    w = String(w).trim();
    if (/^(seed|mnemonic|private)/i.test(w)) return false;
    if (w.split(/\s+/).length >= 12) return false; // looks like a seed phrase
    return w.length >= 8 && w.length <= 80 && !/\s/.test(w);
  }
  function makeGrant(input, now) {
    now = now || Date.now();
    var days = [7, 30, 90].indexOf(input.days) >= 0 ? input.days : 30;
    var actions = (input.actions || []).filter(function (a) {
      return ["eligibility-check", "task-verify", "claim-reminder", "profile-share"].indexOf(a) >= 0;
    });
    return {
      agent: String(input.agent || "Agent").slice(0, 40),
      actions: actions,
      createdAt: now,
      expiresAt: now + days * 86400000,
      revoked: false
    };
  }
  function grantActive(grant, now) {
    if (!grant || grant.revoked) return false;
    return (now || Date.now()) < grant.expiresAt && grant.actions.length > 0;
  }
  function disclosure(passport) {
    if (!passport) return { shared: [], never: ["email", "seed phrase", "private key", "password", "KTP/ID"] };
    var shared = ["passport id"];
    if (passport.shareName && passport.displayName) shared.push("display name");
    if (passport.shareWallet && passport.wallet) shared.push("public wallet");
    if (passport.shareRegion) shared.push("country: Indonesia");
    return { shared: shared, never: ["email", "seed phrase", "private key", "password", "KTP/ID"] };
  }
  function funnel(events) {
    var f = { visits: 0, passports: 0, grants: 0, checkins: 0, revokes: 0 };
    (events || []).forEach(function (e) {
      if (e.type === "visit") f.visits++;
      else if (e.type === "passport") f.passports++;
      else if (e.type === "grant") f.grants++;
      else if (e.type === "checkin") f.checkins++;
      else if (e.type === "revoke") f.revokes++;
    });
    f.completionPct = f.visits ? Math.round((f.passports / f.visits) * 100) : 0;
    f.returnPct = f.passports ? Math.round((f.checkins / f.passports) * 100) : 0;
    return f;
  }
  function sanitizeImport(obj) {
    if (!obj || typeof obj !== "object") return null;
    var p = obj.passport;
    if (p && (typeof p.id !== "string" || !isPublicWallet(p.wallet || ""))) return null;
    return {
      passport: p ? {
        id: p.id.slice(0, 80),
        displayName: String(p.displayName || "").slice(0, 40),
        wallet: String(p.wallet || "").slice(0, 80),
        shareName: !!p.shareName, shareWallet: !!p.shareWallet, shareRegion: !!p.shareRegion,
        createdAt: Number(p.createdAt) || Date.now()
      } : null,
      grant: obj.grant && Array.isArray(obj.grant.actions) ? makeGrant(obj.grant, Number(obj.grant.createdAt) || Date.now()) : null,
      events: Array.isArray(obj.events) ? obj.events.slice(0, 500).filter(function (e) { return e && typeof e.type === "string"; }) : []
    };
  }
  var api = { passportId: passportId, isPublicWallet: isPublicWallet, makeGrant: makeGrant, grantActive: grantActive, disclosure: disclosure, funnel: funnel, sanitizeImport: sanitizeImport };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.PassportLogic = api;
})(typeof window !== "undefined" ? window : globalThis);
