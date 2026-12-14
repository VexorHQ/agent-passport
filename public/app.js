"use strict";
var L = window.PassportLogic;
var KEY = "agent-passport-v1";
var state = load();
var lang = localStorage.getItem(KEY + "-lang") || "id";
function load() {
  try {
    var raw = JSON.parse(localStorage.getItem(KEY) || "null");
    if (raw) { var s = L.sanitizeImport(raw); if (s) return s; }
  } catch (e) {}
  return { passport: null, grant: null, events: [] };
}
function save() { localStorage.setItem(KEY, JSON.stringify(state)); }
function ev(type, detail) { state.events.push({ type: type, at: Date.now(), detail: detail || "" }); save(); render(); }
function $(id) { return document.getElementById(id); }
function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

var I18N = {
  en: { kicker: "For free-mint & airdrop communities", h1: "Agents may act. Your private data stays closed.", lead: "Create a passport once, grant an agent limited permission for task checks, verification and claim reminders. Email and private data are not shared with campaigns.", cta1: "Create passport", cta2: "How it works", honest: "No airdrop or reward is promised. This is a permission & privacy tool, not an eligibility guarantee.", s1: "Passport", s2: "Agent permission", s3: "Use again", s2b: "Permission", howB: "How" }
};
function applyLang() {
  document.documentElement.lang = lang;
  $("langBtn").textContent = lang === "id" ? "EN" : "ID";
  if (lang !== "en") return;
  document.querySelectorAll("[data-i]").forEach(function (el) {
    var v = I18N.en[el.getAttribute("data-i")];
    if (v) el.textContent = v;
  });
}
$("langBtn").addEventListener("click", function () {
  lang = lang === "id" ? "en" : "id";
  localStorage.setItem(KEY + "-lang", lang);
  location.reload();
});

function showStep(n) {
  document.querySelectorAll("[data-panel]").forEach(function (p) { p.classList.toggle("hidden", p.getAttribute("data-panel") !== String(n)); });
  document.querySelectorAll("[data-step]").forEach(function (b) { b.classList.toggle("active", b.getAttribute("data-step") === String(n)); });
}
document.querySelectorAll("[data-step]").forEach(function (b) {
  b.addEventListener("click", function () { showStep(b.getAttribute("data-step")); });
});

$("createBtn").addEventListener("click", function () {
  var wallet = $("wallet").value.trim();
  if (!$("consent").checked) { $("passportOut").innerHTML = "<p class='warn'>Centang persetujuan dulu / tick consent first.</p>"; return; }
  if (!L.isPublicWallet(wallet)) { $("passportOut").innerHTML = "<p class='warn'>Wallet tidak valid. Hanya alamat publik — jangan seed phrase/private key.</p>"; return; }
  var isNew = !state.passport;
  state.passport = {
    id: state.passport ? state.passport.id : L.passportId(wallet + "|" + $("displayName").value + "|" + Date.now()),
    displayName: $("displayName").value.trim().slice(0, 40),
    wallet: wallet,
    shareName: $("shareName").checked,
    shareWallet: $("shareWallet").checked,
    shareRegion: $("shareRegion").checked,
    createdAt: state.passport ? state.passport.createdAt : Date.now()
  };
  save();
  if (isNew) ev("passport", state.passport.id); else render();
  showStep(2);
});

$("grantBtn").addEventListener("click", function () {
  if (!state.passport) { $("grantOut").innerHTML = "<p class='warn'>Buat passport dulu (langkah 1).</p>"; showStep(1); return; }
  var actions = Array.prototype.map.call(document.querySelectorAll(".act:checked"), function (c) { return c.value; });
  if (!actions.length) { $("grantOut").innerHTML = "<p class='warn'>Pilih minimal satu aksi.</p>"; return; }
  state.grant = L.makeGrant({ agent: $("agentName").value, actions: actions, days: Number($("expiryDays").value) });
  save(); ev("grant", state.grant.agent);
});
$("revokeBtn").addEventListener("click", function () {
  if (state.grant && !state.grant.revoked) { state.grant.revoked = true; save(); ev("revoke", state.grant.agent); }
});

$("checkinBtn").addEventListener("click", function () {
  if (!state.passport) { $("checkinOut").innerHTML = "<p class='warn'>Buat passport dulu.</p>"; showStep(1); return; }
  if (!L.grantActive(state.grant)) { $("checkinOut").innerHTML = "<p class='warn'>Izin agent belum aktif / sudah dicabut / kedaluwarsa. Aktifkan di langkah 2.</p>"; showStep(2); return; }
  var campaign = $("campaign").value.trim().slice(0, 60) || "Campaign check-in";
  ev("checkin", campaign);
  $("checkinOut").innerHTML = "<p class='ok'>Check-in tercatat: <b>" + esc(campaign) + "</b> dengan " + esc(state.passport.id) + ". Tidak ada data pribadi terkirim.</p>";
});

function copyText(text, label) {
  function done() { $("shareOut").textContent = label + " tersalin."; }
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () { fallback(); });
  else fallback();
  function fallback() {
    var ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta);
    ta.select(); try { document.execCommand("copy"); } catch (e) {} ta.remove(); done();
  }
}
$("copyX").addEventListener("click", function () {
  copyText("Agent Passport: beri AI agent izin terbatas untuk cek tugas & pengingat klaim — tanpa membagikan email/data pribadi. Izin bisa dicabut kapan saja. Dibangun untuk komunitas, di atas @terminal3io. " + location.href, "Post X");
});
$("copyTg").addEventListener("click", function () {
  copyText("Agent Passport sudah bisa dicoba: buat passport sekali, beri izin terbatas ke agent untuk cek tugas/pengingat klaim, tanpa membagikan email atau data pribadi. Tidak ada janji airdrop/reward — ini alat izin & privasi. Izin bisa dicabut kapan saja. Coba: " + location.href, "Pengumuman Telegram");
});
$("exportBtn").addEventListener("click", function () {
  download("agent-passport.json", JSON.stringify(state, null, 2), "application/json");
});
$("exportCsv").addEventListener("click", function () {
  var f = L.funnel(state.events);
  download("traction-funnel.csv", "metric,value\nvisits," + f.visits + "\npassports," + f.passports + "\ngrants," + f.grants + "\ncheckins," + f.checkins + "\nrevokes," + f.revokes + "\ncompletion_pct," + f.completionPct + "\nreturn_pct," + f.returnPct + "\n", "text/csv");
});
$("wipeBtn").addEventListener("click", function () {
  if (!confirm("Hapus passport, izin, dan aktivitas dari perangkat ini?")) return;
  localStorage.removeItem(KEY);
  state = { passport: null, grant: null, events: [] };
  render(); showStep(1);
});
function download(name, text, type) {
  var a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: type }));
  a.download = name; a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); }, 500);
}

function render() {
  var f = L.funnel(state.events);
  $("stats").innerHTML =
    "<div><b>" + f.passports + "</b><span>passport</span></div>" +
    "<div><b>" + f.grants + "</b><span>izin aktif/dibuat</span></div>" +
    "<div><b>" + f.checkins + "</b><span>check-in</span></div>" +
    "<div><b>" + f.returnPct + "%</b><span>pakai lagi</span></div>";
  $("funnel").innerHTML = ["visits", "passports", "grants", "checkins", "revokes"].map(function (k) {
    var max = Math.max(1, f.visits);
    return "<div class='frow'><span>" + k + "</span><div class='bar'><i style='width:" + Math.round((f[k] / max) * 100) + "%'></i></div><b>" + f[k] + "</b></div>";
  }).join("") + "<p class='sub'>Completion " + f.completionPct + "% · return " + f.returnPct + "%</p>";

  if (state.passport) {
    $("passportOut").innerHTML = "<div class='card'><span class='tag'>PASSPORT LOKAL</span><code>" + esc(state.passport.id) + "</code>" +
      (state.passport.displayName ? "<p>" + esc(state.passport.displayName) + "</p>" : "") +
      "<p class='sub'>did:t3n resmi terbit setelah aktivasi Terminal 3. ID lokal ini tidak diklaim sebagai DID.</p></div>";
    $("displayName").value = state.passport.displayName || "";
    $("wallet").value = state.passport.wallet || "";
    $("shareName").checked = !!state.passport.shareName;
    $("shareWallet").checked = !!state.passport.shareWallet;
    $("shareRegion").checked = !!state.passport.shareRegion;
    $("consent").checked = true;
  } else $("passportOut").innerHTML = "";

  var d = L.disclosure(state.passport);
  $("disclosure").innerHTML = "<h3>Yang campaign lihat</h3><p>" + d.shared.map(esc).join(" · ") + "</p><h3>Tidak pernah dibagikan</h3><p>" + d.never.map(esc).join(" · ") + "</p>";

  if (state.grant) {
    var active = L.grantActive(state.grant);
    $("grantOut").innerHTML = "<div class='card'><span class='tag " + (active ? "on" : "off") + "'>" + (active ? "IZIN AKTIF" : "IZIN TIDAK AKTIF") + "</span>" +
      "<p><b>" + esc(state.grant.agent) + "</b> · " + state.grant.actions.map(esc).join(", ") + "</p>" +
      "<p class='sub'>Berlaku sampai " + new Date(state.grant.expiresAt).toLocaleDateString("id-ID") + (state.grant.revoked ? " · sudah dicabut" : "") + "</p></div>";
  } else $("grantOut").innerHTML = "";

  var acts = state.events.slice(-12).reverse();
  $("activity").innerHTML = acts.length ? acts.map(function (e) {
    return "<li><b>" + esc(e.type) + "</b> " + esc(e.detail || "") + " <span>" + new Date(e.at).toLocaleString("id-ID") + "</span></li>";
  }).join("") : "<li class='sub'>Belum ada aktivitas.</li>";
}

applyLang();
if (!sessionStorage.getItem(KEY + "-visited")) {
  sessionStorage.setItem(KEY + "-visited", "1");
  state.events.push({ type: "visit", at: Date.now(), detail: document.referrer ? "referral" : "direct" });
  save();
}
render();
