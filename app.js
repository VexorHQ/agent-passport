"use strict";
var L = window.PassportLogic;
var KEY = "agent-passport-v1";
var state = load();
var lang = localStorage.getItem(KEY + "-lang") || "id";
var incomingRef = L.parseRef(location.search);
var demoMode = L.parseDemo(location.search);
var incomingCampaign = L.parseCampaign(location.search);
var incomingSrc = L.parseSrc(location.search);
var formFilled = false;
function load() {
  try {
    var raw = JSON.parse(localStorage.getItem(KEY) || "null");
    if (raw) { var s = L.sanitizeImport(raw); if (s) return s; }
  } catch (e) {}
  return { passport: null, grant: null, events: [], claimRefs: [] };
}
var saveFailed = false;
function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); saveFailed = false; } catch (e) { saveFailed = true; } }
function cleanUrl(withRef) { return location.origin + location.pathname + (withRef && state.passport ? "?ref=" + L.refCode(state.passport.id) : ""); }
function shareOrCopy(title, text, url, label) {
  if (navigator.share) { navigator.share({ title: title, text: text, url: url }).catch(function () {}); return; }
  copyText(text, label);
}
function ev(type, detail) { state.events.push({ type: type, at: Date.now(), detail: detail || "" }); if (state.events.length > 500) state.events = state.events.slice(-500); save(); render(); }
function $(id) { return document.getElementById(id); }
function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

var I18N = {
  en: { kicker: "For free-mint & airdrop communities", h1: "Agents may act. Your private data stays closed.", lead: "Create a passport once, grant an agent limited permission for task checks, verification and claim reminders. Email and private data are not shared with campaigns.", cta1: "Create passport", cta2: "How it works", honest: "No airdrop or reward is promised. This is a permission & privacy tool, not an eligibility guarantee.", s1: "Passport", s2: "Agent permission", s3: "Use again", s2b: "Permission", howB: "How",
  p1t: "1 · Create passport", p1s: "Everything is optional except consent. Never enter a seed phrase, private key, password or ID document — they are never asked for.", name: "Display name (optional)", wallet: "Public wallet address (optional)", share: "What campaigns may see", shareName: "Display name", shareWallet: "Public wallet address", shareRegion: "Country: Indonesia", consent: "I understand this passport does not guarantee any airdrop/reward, and I can revoke permission at any time.", create: "Create passport on this device",
  p2t: "2 · Grant an agent limited permission", p2s: "The agent may only do what you tick, until the expiry date. Revoke any time.", agentName: "Agent name", actions: "Allowed actions", a1: "Check campaign eligibility", a2: "Verify completed tasks", a3: "Claim reminders", a4: "Share the fields selected in step 1", expiry: "Permission lasts (days)", grant: "Activate permission", revoke: "Revoke",
  p3t: "3 · Use again — campaign check-in", p3s: "The same passport is reused. Check-ins record real usage in the traction dashboard.", campaign: "Campaign / task name", checkin: "Check in with passport", activity: "Activity",
  howT: "How it works & Terminal 3", how1: "Passport = agent identity (did:t3n after Terminal 3 activation), not a new wallet.", how2: "Permission is delegated per action and expires — not free access.", how3: "Sensitive data is processed in a Terminal 3 TEE contract; campaigns only receive fields you select.", how4: "Honest current status: local mode. T3 connects after a developer API key is claimed and the server adapter is enabled.", wipe: "Delete all data",
  dashS: "Adoption evidence for judging: this device's local funnel. Official unique-DID numbers come from Terminal 3 credits after activation — never invented here." }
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
  if (!L.grantAllows(state.grant, "eligibility-check") && !L.grantAllows(state.grant, "task-verify")) { $("checkinOut").innerHTML = "<p class='warn'>Izin agentmu hanya untuk pengingat/profil, belum mencakup cek eligibility atau verifikasi tugas. Perbarui izin di langkah 2.</p>"; showStep(2); return; }
  var campaign = $("campaign").value.trim().slice(0, 60) || "Campaign check-in";
  if (L.duplicateCheckin(state.events, campaign)) { $("checkinOut").innerHTML = "<p class='warn'>Sudah check-in campaign ini dalam 24 jam. Pakai lagi besok / campaign lain — traction harus pemakaian nyata, bukan spam.</p>"; return; }
  ev("checkin", campaign);
  $("checkinOut").innerHTML = "<p class='ok'>Check-in tercatat: <b>" + esc(campaign) + "</b> dengan " + esc(state.passport.id) + ". Tidak ada data pribadi terkirim.</p>";
});

document.querySelectorAll("[data-template]").forEach(function (b) {
  b.addEventListener("click", function () {
    var t = L.TEMPLATES[b.getAttribute("data-template")]; if (!t) return;
    $("agentName").value = t.agent;
    document.querySelectorAll(".act").forEach(function (c) { c.checked = t.actions.indexOf(c.value) >= 0; });
    document.querySelectorAll("[data-template]").forEach(function (x) { x.classList.toggle("on", x === b); });
  });
});
document.querySelectorAll("[data-campaign]").forEach(function (b) {
  b.addEventListener("click", function () { $("campaign").value = b.getAttribute("data-campaign"); $("campaign").focus(); });
});
$("importFile").addEventListener("change", function () {
  var f = this.files && this.files[0]; if (!f) return;
  if (f.size > 1048576) { $("shareOut").textContent = "File backup terlalu besar (maks 1 MB)."; return; }
  f.text().then(function (txt) {
    try {
      var clean = L.sanitizeImport(JSON.parse(txt));
      if (!clean) throw new Error("invalid");
      state = clean; formFilled = false; save(); render(); showStep(L.nextStep(state));
      $("shareOut").textContent = "Backup ter-import.";
    } catch (e) { $("shareOut").textContent = "Backup tidak valid — tidak ada data diubah."; }
  });
  this.value = "";
});
document.addEventListener("click", function (e) {
  var a = e.target.closest ? e.target.closest("[data-act]") : null; if (!a || !state.passport) return;
  var act = a.getAttribute("data-act");
  if (act === "copy-id") copyText(state.passport.id, "Passport ID");
  if (act === "copy-invite") copyText(cleanUrl(true), "Link undangan");
  if (act === "share-invite") shareOrCopy("Agent Passport", L.shareText("tg", lang, cleanUrl(true)), cleanUrl(true), "Undangan");
  if (act === "renew" && state.grant) { state.grant.expiresAt = Date.now() + 30 * 86400000; state.grant.revoked = false; save(); ev("grant", state.grant.agent + " (renew)"); }
  if (act === "card") downloadCard();
  if (act === "ics" && state.grant) download("agent-passport-reminder.ics", L.icsReminder(state.grant, state.passport.id), "text/calendar");
});
function drawLogo(x, px, py, s) {
  x.save(); x.translate(px, py); x.scale(s / 64, s / 64);
  x.fillStyle = "#16181d"; x.beginPath(); x.roundRect(5, 4, 54, 56, 9); x.fill();
  x.fillStyle = "#b3402a"; x.beginPath(); x.roundRect(5, 4, 9, 56, 4.5); x.fill();
  x.strokeStyle = "#f4f1ea"; x.lineWidth = 3.4; x.beginPath(); x.arc(36, 29, 13, 0, 7); x.stroke();
  x.lineWidth = 2.4; x.beginPath(); x.ellipse(36, 29, 6, 13, 0, 0, 7); x.stroke();
  x.beginPath(); x.moveTo(23.5, 24.5); x.lineTo(48.5, 24.5); x.moveTo(23.5, 33.5); x.lineTo(48.5, 33.5); x.stroke();
  x.fillStyle = "#b3402a"; x.beginPath(); x.arc(36, 29, 3.6, 0, 7); x.fill();
  x.beginPath(); x.arc(50, 49, 8.5, 0, 7); x.fill();
  x.strokeStyle = "#f4f1ea"; x.lineWidth = 2.8; x.lineCap = "round"; x.lineJoin = "round";
  x.beginPath(); x.moveTo(46.2, 49.2); x.lineTo(48.9, 51.9); x.lineTo(53.9, 46.5); x.stroke();
  x.restore();
}
function downloadCard() {
  var c = document.createElement("canvas"); c.width = 1080; c.height = 620;
  var x = c.getContext("2d");
  var g = x.createLinearGradient(0, 0, 1080, 620); g.addColorStop(0, "#111827"); g.addColorStop(1, "#3a241c");
  x.fillStyle = g; x.fillRect(0, 0, 1080, 620);
  x.strokeStyle = "rgba(244,241,234,.35)"; x.setLineDash([8,8]); x.lineWidth=2; x.strokeRect(28,28,1024,564); x.setLineDash([]); drawLogo(x, 920, 52, 96);
  x.fillStyle = "#fff"; x.font = "800 54px system-ui"; x.fillText("Agent Passport", 64, 110);
  x.font = "600 30px system-ui"; x.fillText("Delegated · Private · Revocable", 64, 162);
  x.font = "700 40px system-ui"; x.fillText(state.passport.displayName || "Community member", 64, 300);
  x.font = "500 32px monospace"; x.fillText(state.passport.id, 64, 370);
  x.font = "600 30px system-ui"; x.fillText("Invite code: " + L.refCode(state.passport.id), 64, 450);
  x.font = "500 26px system-ui"; x.fillText("Local mode — did:t3n after Terminal 3 activation. No reward promised.", 64, 540);
  c.toBlob(function (b) {
    var a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "agent-passport-card.png"; a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 500);
  });
}
function copyText(text, label) {
  function done() { $("shareOut").textContent = label + " tersalin."; }
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () { fallback(); });
  else fallback();
  function fallback() {
    var ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta);
    ta.select(); try { document.execCommand("copy"); } catch (e) {} ta.remove(); done();
  }
}
$("copyX").addEventListener("click", function () { copyText(L.shareText("x", lang, cleanUrl(true)), "Post X"); });
$("copyTg").addEventListener("click", function () { copyText(L.shareText("tg", lang, cleanUrl(true)), "Pengumuman Telegram"); });
$("exportBtn").addEventListener("click", function () {
  download("agent-passport.json", JSON.stringify(state, null, 2), "application/json");
});
$("exportCsv").addEventListener("click", function () {
  download("traction-evidence.csv", L.tractionCsv(state.events), "text/csv");
});
$("wipeBtn").addEventListener("click", function () {
  if (!confirm("Hapus passport, izin, dan aktivitas dari perangkat ini?")) return;
  localStorage.removeItem(KEY);
  state = { passport: null, grant: null, events: [], claimRefs: [] };
  formFilled = false;
  ["displayName", "wallet", "campaign"].forEach(function (id) { $(id).value = ""; });
  $("consent").checked = false;
  render(); showStep(1);
});
function download(name, text, type) {
  var a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: type }));
  a.download = name; a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); }, 500);
}

$("claimRefBtn").addEventListener("click", function () {
  if (!state.passport) { $("claimRefOut").innerHTML = "<p class='warn'>Buat passport dulu.</p>"; showStep(1); return; }
  var ref = L.validClaimRef($("claimRef").value);
  if (!ref) { $("claimRefOut").innerHTML = "<p class='warn'>Referensi tidak valid. Tempel link https publik atau tx ref tanpa spasi.</p>"; return; }
  state.claimRefs = state.claimRefs || [];
  if (state.claimRefs.some(function(r){return r.ref===ref;})) { $("claimRefOut").innerHTML = "<p class='warn'>Bukti klaim ini sudah tersimpan.</p>"; return; }
  state.claimRefs.push({ ref: ref, campaign: $("campaign").value.trim().slice(0,60), at: Date.now() });
  save(); ev("claim", $("campaign").value.trim().slice(0,60));
});
function eventData() {
  var name = $("eventName").value.trim().slice(0, 60) || $("campaign").value.trim().slice(0, 60);
  if (!name) { $("eventOut").textContent = "Isi nama acara dulu."; return null; }
  var link = L.eventLink(location.origin, location.pathname, name, state.passport ? L.refCode(state.passport.id) : "", $("eventSrc").value);
  $("eventOut").textContent = link;
  return { name: name, link: link };
}
$("eventLinkBtn").addEventListener("click", function () { var d = eventData(); if (d) copyText(d.link, "Link acara"); });
$("eventShareBtn").addEventListener("click", function () { var d = eventData(); if (d) shareOrCopy(d.name, L.shareText("event", lang, d.link, d.name), d.link, "Pengumuman acara"); });
$("eventCardBtn").addEventListener("click", function () { var d = eventData(); if (d) downloadEventCard(d.name, d.link); });
function downloadEventCard(name, link) {
  var c = document.createElement("canvas"); c.width = 1080; c.height = 620;
  var x = c.getContext("2d");
  var g = x.createLinearGradient(0, 0, 1080, 620); g.addColorStop(0, "#111827"); g.addColorStop(1, "#3a241c");
  x.fillStyle = g; x.fillRect(0, 0, 1080, 620);
  x.strokeStyle = "rgba(244,241,234,.35)"; x.setLineDash([8,8]); x.lineWidth=2; x.strokeRect(28,28,1024,564); x.setLineDash([]); drawLogo(x, 920, 52, 96);
  x.fillStyle = "#fff"; x.font = "800 52px system-ui"; x.fillText("Agent Passport", 64, 105);
  x.font = "700 44px system-ui";
  var words = String(name).split(" "), line = "", yy = 215;
  words.forEach(function (w) { if ((line + " " + w).trim().length > 30) { x.fillText(line.trim(), 64, yy); yy += 56; line = w; } else line += " " + w; });
  if (line.trim()) x.fillText(line.trim(), 64, yy);
  x.font = "600 30px system-ui";
  x.fillText(lang === "en" ? "Limited agent permission · revocable · no private data" : "Izin agent terbatas · bisa dicabut · tanpa data pribadi", 64, 420);
  x.font = "500 25px monospace"; x.fillText(link.replace(/^https?:\/\//, "").slice(0, 62), 64, 485);
  x.font = "500 25px system-ui"; x.fillText(lang === "en" ? "No reward promised. Local mode until Terminal 3 activation." : "Tanpa janji reward. Mode lokal sampai aktivasi Terminal 3.", 64, 545);
  c.toBlob(function (b) { var a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "agent-passport-event.png"; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 500); });
}
document.querySelectorAll("[data-shareto]").forEach(function (b) {
  b.addEventListener("click", function () {
    var d = eventData(); if (!d) return;
    var urls = L.shareUrls(L.shareText("event", lang, d.link, d.name), d.link);
    window.open(urls[b.getAttribute("data-shareto")], "_blank", "noopener");
  });
});
$("proofBtn").addEventListener("click", function () { copyText(L.proofSummary(state.events), "Bukti pemakaian"); });
$("launchKitBtn").addEventListener("click", function () { var d = eventData(); if (d) download("agent-passport-launch-kit.md", L.launchKit(d.name, d.link, lang), "text/markdown"); });
function render() {
  var f = L.funnel2(state.events);
  var ns = L.nextStep(state);
  $("nextStrip").innerHTML = ns === 1 ? "<b>Langkah berikutnya:</b> buat passport (30 detik, tanpa email)." :
    ns === 2 ? "<b>Langkah berikutnya:</b> aktifkan izin agent terbatas di langkah 2." :
    "<b>Siap dipakai lagi:</b> check-in campaign di langkah 3, lalu undang teman dengan kode " + L.refCode(state.passport.id) + ".";
  if (demoMode) { $("demoBanner").classList.remove("hidden"); $("demoBanner").textContent = "Mode demo: data contoh sintetis, bukan pengguna nyata. Buat passportmu sendiri untuk mulai — tidak ada janji reward."; }
  var ex = L.expiryInfo(state.grant);
  if (ex.level === "expiring") $("nextStrip").innerHTML = "<b>Izin segera kedaluwarsa:</b> " + esc(state.grant.agent) + " tersisa " + ex.days + " hari. Perpanjang, cabut, atau unduh pengingat kalender di langkah 2.";
  else if (ex.level === "expired") $("nextStrip").innerHTML = "<b>Izin kedaluwarsa:</b> aktifkan lagi di langkah 2 agar agent bisa bertindak.";
  if (incomingCampaign) { $("eventBanner").classList.remove("hidden"); $("eventBanner").textContent = (lang === "en" ? "Event: " : "Acara: ") + incomingCampaign + (lang === "en" ? " — create your passport, grant limited permission, then check in. No reward promised." : " — buat passport, beri izin terbatas, lalu check-in. Tanpa janji reward."); }
  var streak = L.checkinStreak(state.events);
  if (streak > 1) $("nextStrip").innerHTML += " <b>Streak check-in: " + streak + " hari.</b>";
  if (saveFailed) $("nextStrip").innerHTML += " <b>Peringatan:</b> penyimpanan perangkat penuh, data terbaru mungkin tidak tersimpan. Export backup sekarang.";
  if (incomingRef) { $("refBanner").classList.remove("hidden"); $("refBanner").textContent = "Kamu diundang lewat kode " + incomingRef + ". Buat passport untuk mulai — tidak ada janji reward."; }
  $("stats").innerHTML =
    "<div><b>" + f.passports + "</b><span>passport</span></div>" +
    "<div><b>" + f.grants + "</b><span>izin aktif/dibuat</span></div>" +
    "<div><b>" + f.checkins + "</b><span>check-in</span></div>" +
    "<div><b>" + f.campaigns + "</b><span>campaign</span></div>";
  $("funnel").innerHTML = ["visits", "passports", "grants", "checkins", "revokes"].map(function (k) {
    var max = Math.max(1, f.visits);
    return "<div class='frow'><span>" + k + "</span><div class='bar'><i style='width:" + Math.round((f[k] / max) * 100) + "%'></i></div><b>" + f[k] + "</b></div>";
  }).join("") + "<p class='sub'>Completion " + f.completionPct + "% · return " + f.returnPct + "% · campaign " + f.campaigns + " · hari aktif " + f.activeDays + " · kunjungan referral " + f.referralVisits + " · aktivasi " + L.activation(state.events).pct + "%" + (L.activation(state.events).minutesToCheckin == null ? "" : " · check-in pertama setelah " + L.activation(state.events).minutesToCheckin + " menit") + " · sumber " + esc(Object.keys(L.sourceCounts(state.events)).map(function(k){return k+" "+L.sourceCounts(state.events)[k];}).join(", ") || "direct") + "</p>" +
    "<p class='sub'>Referral: " + L.referralView(state.events).referralVisits + " kunjungan undangan → " + L.referralView(state.events).passports + " passport, " + L.referralView(state.events).checkins + " check-in di perangkat ini. " + esc(L.referralView(state.events).note) + "</p>";

  if (state.passport) {
    $("passportOut").innerHTML = "<div class='card'><span class='tag'>PASSPORT LOKAL</span><code>" + esc(state.passport.id) + "</code>" +
      (state.passport.displayName ? "<p>" + esc(state.passport.displayName) + "</p>" : "") +
      "<p class='sub'>did:t3n resmi terbit setelah aktivasi Terminal 3. ID lokal ini tidak diklaim sebagai DID. Kode undangan: <b>" + L.refCode(state.passport.id) + "</b></p>" +
      "<div class='row wrap'><button type='button' class='btn secondary slim' data-act='copy-id'>Copy ID</button>" +
      "<button type='button' class='btn secondary slim' data-act='copy-invite'>Copy link undangan</button>" +
      "<button type='button' class='btn primary slim' data-act='share-invite'>Share undangan</button>" +
      "<button type='button' class='btn secondary slim' data-act='card'>Download kartu PNG</button></div></div>";
    if (!formFilled) { formFilled = true;
    $("displayName").value = state.passport.displayName || "";
    $("wallet").value = state.passport.wallet || "";
    $("shareName").checked = !!state.passport.shareName;
    $("shareWallet").checked = !!state.passport.shareWallet;
    $("shareRegion").checked = !!state.passport.shareRegion;
    $("consent").checked = true; }
  } else $("passportOut").innerHTML = "";

  var d = L.disclosure(state.passport, state.grant);
  $("disclosure").innerHTML = "<h3>Yang campaign lihat</h3><p>" + d.shared.map(esc).join(" · ") + "</p><h3>Tidak pernah dibagikan</h3><p>" + d.never.map(esc).join(" · ") + "</p>";

  if (state.grant) {
    var active = L.grantActive(state.grant);
    $("grantOut").innerHTML = "<div class='card'><span class='tag " + (active ? "on" : "off") + "'>" + (active ? "IZIN AKTIF" : "IZIN TIDAK AKTIF") + "</span>" +
      "<p><b>" + esc(state.grant.agent) + "</b> · " + state.grant.actions.map(esc).join(", ") + "</p>" +
      "<p class='sub'>Berlaku sampai " + new Date(state.grant.expiresAt).toLocaleDateString("id-ID") + " (" + L.daysLeft(state.grant) + " hari lagi)" + (state.grant.revoked ? " · sudah dicabut" : "") + "</p>" +
      "<div class='row wrap'><button type='button' class='btn secondary slim' data-act='renew'>Perpanjang 30 hari</button>" +
      "<button type='button' class='btn ghost slim' data-act='ics'>Pengingat kalender (.ics)</button></div></div>";
  } else $("grantOut").innerHTML = "";

  var acts = state.events.slice(-12).reverse();
  var refs = (state.claimRefs || []).slice(-5).reverse();
  $("claimRefOut").innerHTML = refs.length ? refs.map(function(r){ return "<p class='ok'>Bukti klaim tersimpan (kiriman pengguna, belum terverifikasi): <b>"+esc(r.ref)+"</b>"+(r.campaign?" · "+esc(r.campaign):"")+"</p>"; }).join("") : "";
  $("activity").innerHTML = acts.length ? acts.map(function (e) {
    return "<li><b>" + esc(e.type) + "</b> " + esc(e.detail || "") + " <span>" + new Date(e.at).toLocaleString("id-ID") + "</span></li>";
  }).join("") : "<li class='sub'>Belum ada aktivitas.</li>";
}

applyLang();
if (!demoMode && !sessionStorage.getItem(KEY + "-visited")) {
  sessionStorage.setItem(KEY + "-visited", "1");
  state.events.push({ type: "visit", at: Date.now(), detail: incomingSrc ? "src:" + incomingSrc : (incomingRef ? "ref:" + incomingRef : (document.referrer ? "referral" : "direct")) });
  save();
}
if (demoMode && !state.passport) { $("displayName").value = "Demo Hunter"; $("campaign").value = "Free mint minggu ini"; }
if (incomingCampaign) { $("campaign").value = incomingCampaign; $("eventName").value = incomingCampaign; }
render();
showStep(L.nextStep(state));
