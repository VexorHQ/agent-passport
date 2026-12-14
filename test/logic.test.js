"use strict";
const assert = require("assert");
const L = require("../public/logic.js");
let n = 0;
function t(name, fn) { fn(); n++; console.log("ok", name); }
t("passport id stable + local-labelled", () => {
  assert.strictEqual(L.passportId("a|b"), L.passportId("a|b"));
  assert.ok(L.passportId("x").startsWith("passport:local:"));
});
t("wallet guard rejects seed-like input", () => {
  assert.strictEqual(L.isPublicWallet("0x1234567890abcdef"), true);
  assert.strictEqual(L.isPublicWallet("one two three four five six seven eight nine ten eleven twelve"), false);
  assert.strictEqual(L.isPublicWallet("private key abc"), false);
  assert.strictEqual(L.isPublicWallet(""), true);
});
t("grant filters actions + expiry", () => {
  const g = L.makeGrant({ agent: "A", actions: ["eligibility-check", "steal-funds"], days: 7 }, 1000);
  assert.deepStrictEqual(g.actions, ["eligibility-check"]);
  assert.strictEqual(g.expiresAt, 1000 + 7 * 86400000);
  assert.strictEqual(L.grantActive(g, 2000), true);
  assert.strictEqual(L.grantActive(g, g.expiresAt + 1), false);
  g.revoked = true;
  assert.strictEqual(L.grantActive(g, 2000), false);
});
t("disclosure never includes secrets", () => {
  const d = L.disclosure({ displayName: "H", wallet: "0xabc", shareName: true, shareWallet: false, shareRegion: true });
  assert.ok(d.shared.includes("display name"));
  assert.ok(!d.shared.includes("public wallet"));
  assert.ok(d.never.includes("seed phrase") && d.never.includes("email"));
});
t("funnel counts + percentages", () => {
  const f = L.funnel([{ type: "visit" }, { type: "visit" }, { type: "passport" }, { type: "grant" }, { type: "checkin" }, { type: "revoke" }]);
  assert.deepStrictEqual([f.visits, f.passports, f.grants, f.checkins, f.completionPct, f.returnPct], [2, 1, 1, 1, 50, 100]);
});
t("import sanitize rejects bad wallet, caps events", () => {
  assert.strictEqual(L.sanitizeImport({ passport: { id: "x", wallet: "a b c d e f g h i j k l" } }), null);
  const s = L.sanitizeImport({ passport: { id: "passport:local:1", wallet: "0x12345678" }, events: [{ type: "visit" }, { nope: 1 }] });
  assert.strictEqual(s.events.length, 1);
});
console.log(n + "/" + n + " tests passed");
