"use strict";
var L = window.PassportLogic;
var KEY = "agent-passport-v1";
var state = load();
var lang = "en";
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
  return { passport: null, grant: null, events: [], claimRefs: [], account:null, mandates:[], programs:[], evidence:{}, decisions:[] };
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

var currentView="signin";
function isAuthed(){return !!(state.account&&state.account.verifiedAt);}
function syncAuthUI(){
  var a=isAuthed();
  document.body.classList.toggle("guest",!a);
  document.body.classList.toggle("authed",a);
  document.querySelectorAll(".auth-only").forEach(function(el){el.classList.toggle("hidden",!a);});
  document.querySelectorAll(".guest-only").forEach(function(el){el.classList.toggle("hidden",a);});
}
var authTab="signin";
function setAuthTab(tab){
  authTab=tab==="signup"?"signup":"signin";
  $("signinForm").classList.toggle("hidden",authTab!=="signin");
  $("signupForm").classList.toggle("hidden",authTab!=="signup");
  document.querySelectorAll("[data-authtab]").forEach(function(b){
    var on=b.getAttribute("data-authtab")===authTab;
    b.classList.toggle("active",on); b.setAttribute("aria-selected",on?"true":"false");
  });
}
document.querySelectorAll("[data-authtab]").forEach(function(b){b.addEventListener("click",function(){setAuthTab(b.getAttribute("data-authtab"));});});
function showView(v){
  // Sign in + sign up share one page with tabs.
  if(v==="signin"||v==="signup"){ setAuthTab(v); v="auth"; }
  // Guest gate: every page except the auth page requires an account session.
  if(!isAuthed()&&v!=="auth") { setAuthTab("signin"); v="auth"; }
  if(isAuthed()&&v==="auth") v=state.passport?"mandate":"passport";
  syncAuthUI();
  currentView=v;
  document.querySelectorAll("[data-panel]").forEach(function(p){p.classList.toggle("hidden",p.getAttribute("data-panel")!==v);});
  document.querySelectorAll("[data-view]").forEach(function(b){var on=b.getAttribute("data-view")===v||(v==="auth"&&b.getAttribute("data-view")==="signin");b.classList.toggle("active",on);if(on)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current");});
  var panel=document.querySelector('[data-panel="'+v+'"]');
  if(panel) panel.scrollIntoView({behavior:"smooth",block:"start"});
}
function showStep(n){ showView(n===2?"mandate":n===3?"activity":(state.account&&state.account.verifiedAt?"passport":"signin")); }
document.querySelectorAll("[data-view]").forEach(function(b){b.addEventListener("click",function(){showView(b.getAttribute("data-view"));});});
document.addEventListener("click",function(e){var g=e.target.closest?e.target.closest("[data-goto]"):null;if(g)showView(g.getAttribute("data-goto"));});

$("createBtn").addEventListener("click", function () {
  var wallet = $("wallet").value.trim();
  if(!isAuthed()){ $("passportOut").innerHTML="<p class='warn'>Create an account or sign in first.</p>"; showView("signup"); return; }
  if (!$("consent").checked) { $("passportOut").innerHTML = "<p class='warn'>Tick consent first.</p>"; return; }
  if (!L.isPublicWallet(wallet)) { $("passportOut").innerHTML = "<p class='warn'>Invalid wallet. Use a public address only — never a seed phrase or private key.</p>"; return; }
  var isNew = !state.passport;
  state.passport = {
    id: state.passport ? state.passport.id : L.passportId(wallet + "|" + $("displayName").value + "|" + Date.now()),
    displayName: $("displayName").value.trim().slice(0, 40),
    wallet: wallet,
    shareName: $("shareName").checked,
    shareWallet: $("shareWallet").checked,
    shareRegion: $("shareRegion").checked, region: $("region").value.trim().slice(0,40),
    createdAt: state.passport ? state.passport.createdAt : Date.now()
  };
  save();
  if (isNew) ev("passport", state.passport.id); else render();
  showView("mandate");
});

$("grantBtn").addEventListener("click", function () {
  if (!state.passport) { $("grantOut").innerHTML = "<p class='warn'>Create a passport first.</p>"; showView("passport"); return; }
  var actions = Array.prototype.map.call(document.querySelectorAll(".act:checked"), function (c) { return c.value; });
  if (!actions.length) { $("grantOut").innerHTML = "<p class='warn'>Select at least one allowed action.</p>"; return; }
  state.grant = L.makeGrant({ agent: $("agentName").value, actions: actions, days: Number($("expiryDays").value) });
  state.mandates=state.mandates||[]; var map={"eligibility-check":"eligibility_check","task-verify":"task_verify","claim-reminder":"deadline_reminder","profile-share":"basic_profile_share"}; state.mandates.push(L.makeMandate({agent:state.grant.agent,program:$("campaign")?$("campaign").value:"",scopes:actions.map(function(a){return map[a];}),disclosure:[$("shareName").checked?"display_name":null,$("shareRegion").checked?"region":null].filter(Boolean),days:Number($("expiryDays").value)})); save(); ev("grant", state.grant.agent);
});
var revokeArmedAt=0;
$("revokeBtn").addEventListener("click", function () {
  if (!state.grant || state.grant.revoked) { $("grantOut").innerHTML="<p class='warn'>No active mandate to revoke.</p>"; return; }
  if (Date.now()-revokeArmedAt>5000) { revokeArmedAt=Date.now(); this.textContent="Tap again to revoke all mandates"; $("grantOut").innerHTML="<p class='warn'>Revoking ends every active mandate immediately. Tap the revoke button again within 5 seconds to confirm.</p>"; return; }
  revokeArmedAt=0; this.textContent="Revoke all mandates";
  state.grant.revoked = true; (state.mandates||[]).forEach(function(m){if(!m.revokedAt)m.revokedAt=Date.now();}); save(); ev("revoke", state.grant.agent);
});

$("checkinBtn").addEventListener("click", function () {
  if (!state.passport) { $("checkinOut").innerHTML = "<p class='warn'>Create a passport first.</p>"; showView("passport"); return; }
  if (!L.grantActive(state.grant)) { $("checkinOut").innerHTML = "<p class='warn'>The agent mandate is inactive, revoked, or expired. Activate it in the Mandate view.</p>"; showView("mandate"); return; }
  if (!L.grantAllows(state.grant, "eligibility-check") && !L.grantAllows(state.grant, "task-verify")) { $("checkinOut").innerHTML = "<p class='warn'>This mandate covers reminders/profile only, not eligibility checks or task verification. Update it in the Mandate view.</p>"; showView("mandate"); return; }
  var campaign = $("campaign").value.trim().slice(0, 60) || "Campaign check-in";
  collectEvidence();
  var gateProgram=(state.programs||[]).filter(function(pr){return pr.name===campaign||pr.slug===L.programSlug(campaign);})[0];
  if(gateProgram&&(gateProgram.rules||[]).length){
    var gate=L.agentAction(state,"eligibility-check",campaign);
    state.decisions=state.decisions||[]; state.decisions.push(gate.receipt); save();
    if(!gate.allowed){ render(); $("checkinOut").innerHTML="<p class='warn'><b>Check-in blocked by eligibility rules.</b> "+esc(gate.reason)+" Fix the evidence below; Unknown is never treated as Pass.</p>"; return; }
  }
  if (L.duplicateCheckin(state.events, campaign)) { $("checkinOut").innerHTML = "<p class='warn'>Already checked in to this program within 24 hours. Return tomorrow or use another program — traction must be real repeat use, not spam.</p>"; return; }
  ev("checkin", campaign);
  $("outcomeOut").innerHTML = "<p class='sub'><b>How did that go?</b> One tap helps the organizer see where programs succeed or stall. Aggregate only.</p><div class='row wrap'><button type='button' class='btn secondary slim' data-act='outcome' data-outcome='smooth' data-campaign='"+esc(campaign)+"'>Smooth</button><button type='button' class='btn secondary slim' data-act='outcome' data-outcome='friction' data-campaign='"+esc(campaign)+"'>Some friction</button><button type='button' class='btn ghost slim' data-act='outcome' data-outcome='blocked' data-campaign='"+esc(campaign)+"'>Blocked</button></div>";
  $("checkinOut").innerHTML = "<p class='ok'>Check-in recorded: <b>" + esc(campaign) + "</b> with " + esc(state.passport.id) + ". No private data was sent.</p><div class='row wrap'><button type='button' class='btn primary slim' data-act='share-invite'>Share invite</button><button type='button' class='btn secondary slim' data-act='receipt'>Download anonymous traction receipt</button></div>";
});

$("reuseBtn").addEventListener("click",function(){var r=L.reuseMandate(state);if(!r)return;$("agentName").value=r.agent;$("expiryDays").value=String(r.days);document.querySelectorAll(".act").forEach(function(c){c.checked=r.actions.indexOf(c.value)>=0;});document.querySelectorAll("[data-template]").forEach(function(x){x.classList.remove("on");x.setAttribute("aria-pressed","false");});$("templateOutcome").textContent="Last mandate restored into the form. Review scope and expiry, then activate — nothing is granted until you do.";renderPermSummary();});
document.querySelectorAll("[data-template]").forEach(function (b) {
  b.addEventListener("click", function () {
    var t = L.TEMPLATES[b.getAttribute("data-template")]; if (!t) return;
    $("agentName").value = t.agent;
    document.querySelectorAll(".act").forEach(function (c) { c.checked = t.actions.indexOf(c.value) >= 0; });
    document.querySelectorAll("[data-template]").forEach(function (x) { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
    $("templateOutcome").textContent = t.outcome || "";
    renderPermSummary();
  });
});
document.querySelectorAll("[data-campaign]").forEach(function (b) {
  b.addEventListener("click", function () { $("campaign").value = b.getAttribute("data-campaign"); renderEligibility(); $("campaign").focus(); });
});
$("importFile").addEventListener("change", function () {
  var f = this.files && this.files[0]; if (!f) return;
  if (f.size > 1048576) { $("shareOut").textContent = "Backup file is too large (1 MB maximum)."; return; }
  f.text().then(function (txt) {
    try {
      var clean = L.sanitizeImport(JSON.parse(txt));
      if (!clean) throw new Error("invalid");
      state = clean; formFilled = false; save(); render(); showView(isAuthed()?(state.passport?"mandate":"passport"):"signin");
      $("shareOut").textContent = "Backup imported.";
    } catch (e) { $("shareOut").textContent = "Invalid backup — no data was changed."; }
  });
  this.value = "";
});
document.addEventListener("click", function (e) {
  var a = e.target.closest ? e.target.closest("[data-act]") : null; if (!a || !state.passport) return;
  var act = a.getAttribute("data-act");
  if (act === "copy-id") copyText(state.passport.id, "Passport ID");
  if (act === "copy-invite") copyText(cleanUrl(true), "Invite link");
  if (act === "share-invite") shareOrCopy("Agent Passport", L.shareText("tg", lang, cleanUrl(true)), cleanUrl(true), "Invite");
  if (act === "renew" && state.grant) { state.grant.expiresAt = Date.now() + 30 * 86400000; state.grant.revoked = false; save(); ev("grant", state.grant.agent + " (renew)"); }
  if (act === "card") downloadCard();
  if (act === "receipt") downloadReceipt();
  if (act === "outcome") {
    var oc=a.getAttribute("data-outcome"), camp=a.getAttribute("data-campaign")||"";
    var already=state.events.some(function(e){return e.type==="outcome"&&e.detail===oc+":"+camp&&(Date.now()-e.at)<86400000;})||state.events.some(function(e){return e.type==="outcome"&&String(e.detail||"").slice(String(e.detail).indexOf(":")+1)===camp&&(Date.now()-e.at)<86400000;});
    if (already) { $("outcomeOut").innerHTML="<p class='warn'>Outcome already recorded for this program today.</p>"; return; }
    ev("outcome", oc+":"+camp);
    $("outcomeOut").innerHTML="<p class='ok'>Thanks — outcome recorded in aggregate only. No identity is attached.</p>";
  }
  if (act === "revoke-mandate") {
    var mid=a.getAttribute("data-id"); var m=(state.mandates||[]).filter(function(x){return x.id===mid;})[0];
    if (m&&!m.revokedAt){ m.revokedAt=Date.now(); save(); ev("revoke", m.agent); }
  }
  if (act === "use-program") {
    var pr=(state.programs||[]).filter(function(x){return x.slug===a.getAttribute("data-slug");})[0];
    if(pr){ $("campaign").value=pr.name; $("eventName").value=pr.name; if(pr.channel)$("eventSrc").value=pr.channel; showView("activity"); renderEligibility(); $("campaign").focus(); }
  }
  if (act === "clone-program") {
    var clone=L.cloneProgram(state.programs, a.getAttribute("data-slug"));
    if(clone){ state.programs.push(clone); save(); render(); $("dashboardOut").insertAdjacentHTML("afterbegin","<p class='ok'>Template cloned: <b>"+esc(clone.name)+"</b>. Original program unchanged.</p>"); }
  }
  if (act === "permission-receipt") download("agent-passport-permission-receipt.json", JSON.stringify(L.permissionReceipt(state.passport, state.grant, state.events), null, 2), "application/json");
  if (act === "ics" && state.grant) download("agent-passport-reminder.ics", L.icsReminder(state.grant, state.passport.id), "text/calendar");
});
function drawLogo(x, px, py, s) {
  x.save(); x.translate(px, py); x.scale(s / 64, s / 64);
  x.fillStyle = "#315c52"; x.beginPath(); x.roundRect(4, 4, 56, 56, 3); x.fill();
  x.strokeStyle = "#ffffff"; x.lineWidth = 3.6; x.beginPath(); x.arc(32, 30, 15, 0, 7); x.stroke();
  x.lineWidth = 2.5; x.beginPath(); x.ellipse(32, 30, 7, 15, 0, 0, 7); x.stroke();
  x.beginPath(); x.moveTo(17.5, 24.5); x.lineTo(46.5, 24.5); x.moveTo(17.5, 35.5); x.lineTo(46.5, 35.5); x.stroke();
  x.fillStyle = "#ffffff"; x.beginPath(); x.arc(32, 30, 3.8, 0, 7); x.fill();
  x.fillRect(42, 42, 18, 18);
  x.strokeStyle = "#315c52"; x.lineWidth = 3.2; x.lineCap = "square"; x.lineJoin = "miter";
  x.beginPath(); x.moveTo(46.2, 51.2); x.lineTo(49.6, 54.6); x.lineTo(55.4, 48.4); x.stroke();
  x.restore();
}
function downloadCard() {
  var c = document.createElement("canvas"); c.width = 1080; c.height = 620;
  var x = c.getContext("2d");
  x.fillStyle = "#1d2b26"; x.fillRect(0, 0, 1080, 620);
  x.strokeStyle = "rgba(255,255,255,.28)"; x.lineWidth=2; x.strokeRect(28,28,1024,564); x.fillStyle = "#315c52"; x.fillRect(28,28,1024,10); drawLogo(x, 920, 52, 96);
  x.fillStyle = "#fff"; x.font = "800 54px system-ui"; x.fillText("Agent Passport", 64, 110);
  x.font = "600 30px system-ui"; x.fillText("Delegated · Private · Revocable", 64, 162);
  x.font = "700 40px system-ui"; x.fillText(state.passport.displayName || "Passport holder", 64, 300);
  x.font = "500 32px monospace"; x.fillText(state.passport.id, 64, 370);
  x.font = "600 30px system-ui"; x.fillText("Invite code: " + L.refCode(state.passport.id), 64, 450);
  x.font = "500 26px system-ui"; x.fillText("Local mode — did:t3n after Terminal 3 activation. No reward promised.", 64, 540);
  c.toBlob(function (b) {
    var a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "agent-passport-card.png"; a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 500);
  });
}
function downloadReceipt(){ state.receiptDownloadedAt=Date.now(); save(); download("agent-passport-traction-receipt.json", JSON.stringify(L.makeTractionReceipt(state), null, 2), "application/json"); render(); }
function copyText(text, label) {
  function done() { $("shareOut").textContent = label + " copied."; }
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () { fallback(); });
  else fallback();
  function fallback() {
    var ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta);
    ta.select(); try { document.execCommand("copy"); } catch (e) {} ta.remove(); done();
  }
}
$("copyX").addEventListener("click", function () { copyText(L.shareText("x", lang, cleanUrl(true)), "Post X"); });
$("copyTg").addEventListener("click", function () { copyText(L.shareText("tg", lang, cleanUrl(true)), "Telegram announcement"); });
$("exportBtn").addEventListener("click", function () {
  download("agent-passport.json", JSON.stringify(state, null, 2), "application/json");
});
$("exportCsv").addEventListener("click", function () {
  download("traction-evidence.csv", L.tractionCsv(state.events), "text/csv");
});
$("wipeBtn").addEventListener("click", function () {
  if (!confirm("Delete the passport, mandate, and activity from this device?")) return;
  localStorage.removeItem(KEY);
  state = { passport: null, grant: null, events: [], claimRefs: [], account:null, mandates:[], programs:[], evidence:{}, decisions:[] };
  formFilled = false;
  ["displayName", "wallet", "region", "campaign"].forEach(function (id) { $(id).value = ""; });
  $("consent").checked = false;
  render(); showView("signup");
});
function download(name, text, type) {
  var a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: type }));
  a.download = name; a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); }, 500);
}

$("claimRefBtn").addEventListener("click", function () {
  if (!state.passport) { $("claimRefOut").innerHTML = "<p class='warn'>Create a passport first.</p>"; showView("passport"); return; }
  var ref = L.validClaimRef($("claimRef").value);
  if (!ref) { $("claimRefOut").innerHTML = "<p class='warn'>Invalid reference. Paste a public https link or transaction reference without spaces.</p>"; return; }
  state.claimRefs = state.claimRefs || [];
  if (state.claimRefs.some(function(r){return r.ref===ref;})) { $("claimRefOut").innerHTML = "<p class='warn'>This claim receipt is already saved.</p>"; return; }
  state.claimRefs.push({ ref: ref, campaign: $("campaign").value.trim().slice(0,60), at: Date.now() });
  save(); ev("claim", $("campaign").value.trim().slice(0,60));
});
function eventData() {
  var name = $("eventName").value.trim().slice(0, 60) || $("campaign").value.trim().slice(0, 60);
  if (!name) { $("eventOut").textContent = "Enter a program name first."; return null; }
  var link = L.eventLink(location.origin, location.pathname, name, state.passport ? L.refCode(state.passport.id) : "", $("eventSrc").value);
  $("eventOut").textContent = link;
  return { name: name, link: link };
}
$("eventLinkBtn").addEventListener("click", function () { var d = eventData(); if (d) copyText(d.link, "Program link"); });
$("eventShareBtn").addEventListener("click", function () { var d = eventData(); if (d) shareOrCopy(d.name, L.shareText("event", lang, d.link, d.name), d.link, "Program announcement"); });
$("eventCardBtn").addEventListener("click", function () { var d = eventData(); if (d) downloadEventCard(d.name, d.link); });
function downloadEventCard(name, link) {
  var c = document.createElement("canvas"); c.width = 1080; c.height = 620;
  var x = c.getContext("2d");
  x.fillStyle = "#1d2b26"; x.fillRect(0, 0, 1080, 620);
  x.strokeStyle = "rgba(255,255,255,.28)"; x.lineWidth=2; x.strokeRect(28,28,1024,564); x.fillStyle = "#315c52"; x.fillRect(28,28,1024,10); drawLogo(x, 920, 52, 96);
  x.fillStyle = "#fff"; x.font = "800 52px system-ui"; x.fillText("Agent Passport", 64, 105);
  x.font = "700 44px system-ui";
  var words = String(name).split(" "), line = "", yy = 215;
  words.forEach(function (w) { if ((line + " " + w).trim().length > 30) { x.fillText(line.trim(), 64, yy); yy += 56; line = w; } else line += " " + w; });
  if (line.trim()) x.fillText(line.trim(), 64, yy);
  x.font = "600 30px system-ui";
  x.fillText(lang === "en" ? "Limited agent permission · revocable · no private data" : "Scoped agent mandate · revocable · no private data", 64, 420);
  x.font = "500 25px monospace"; x.fillText(link.replace(/^https?:\/\//, "").slice(0, 62), 64, 485);
  x.font = "500 25px system-ui"; x.fillText(lang === "en" ? "No reward promised. Local mode until Terminal 3 activation." : "No reward promised. Local mode until Terminal 3 activation.", 64, 545);
  c.toBlob(function (b) { var a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "agent-passport-event.png"; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 500); });
}
document.querySelectorAll("[data-shareto]").forEach(function (b) {
  b.addEventListener("click", function () {
    var d = eventData(); if (!d) return;
    var urls = L.shareUrls(L.shareText("event", lang, d.link, d.name), d.link);
    window.open(urls[b.getAttribute("data-shareto")], "_blank", "noopener");
  });
});
$("proofBtn").addEventListener("click", function () { copyText(L.proofSummary(state.events), "Usage evidence"); });
$("embedBtn").addEventListener("click", function () {
  var f=L.funnel2(state.events);
  copyText(L.embedSnippet({passports:f.passports,grants:f.grants,checkins:f.checkins,campaigns:f.campaigns}, cleanUrl(false)), "Embed panel");
  $("verifyOut").innerHTML="<p class='ok'>Embeddable aggregate panel copied. It contains counts only — no identities — and is labelled self-reported.</p>";
});
$("verifyFile").addEventListener("change", function () {
  var f=this.files&&this.files[0]; if(!f)return;
  if(f.size>262144){$("verifyOut").innerHTML="<p class='warn'>Receipt file is too large.</p>";return;}
  f.text().then(function(txt){
    var v; try{ v=L.verifyReceipt(JSON.parse(txt)); }catch(e){ v={valid:false,reason:"File is not valid JSON."}; }
    if(!v.valid){$("verifyOut").innerHTML="<p class='warn'><b>Not verified.</b> "+esc(v.reason)+"</p>";return;}
    if(v.kind==="decision"){$("verifyOut").innerHTML="<div class='card'><span class='tag'>DECISION RECEIPT · HASH VALID</span><p><b>"+esc(v.receipt.action)+"</b> · "+(v.receipt.allowed?"Allowed":"Denied")+" · "+esc(v.receipt.program||"")+"</p><p class='sub'>"+esc(v.receipt.reason)+"</p><p class='sub'>"+esc(v.warning)+"</p></div>";return;}
    if(v.kind==="traction"){$("verifyOut").innerHTML="<div class='card'><span class='tag'>TRACTION RECEIPT · SELF-REPORTED</span><p>"+esc(v.summary)+"</p><p class='sub'>"+esc(v.warning)+"</p></div>";return;}
    $("verifyOut").innerHTML="<div class='card'><span class='tag'>PERMISSION RECEIPT · "+esc(String(v.status).toUpperCase())+"</span><p><b>"+esc(v.agent)+"</b> · "+v.actions.map(esc).join(", ")+"</p><p class='sub'>Expires "+esc(String(v.expiresAt||"—"))+" · program may see: "+v.maySee.map(esc).join(", ")+" · never shared: "+v.neverShared.map(esc).join(", ")+"</p><p class='sub'>"+esc(v.warning)+"</p></div>";
  });
  this.value="";
});
$("launchKitBtn").addEventListener("click", function () { var d = eventData(); if (d) download("agent-passport-launch-kit.md", L.launchKit(d.name, d.link, lang), "text/markdown"); });
$("policyBtn").addEventListener("click", function () {
  collectEvidence();
  var result=L.agentAction(state,$("policyAction").value,($("campaign")&&$("campaign").value.trim())||"Policy simulator");
  state.decisions=state.decisions||[]; state.decisions.push(result.receipt);
  state.policyTestedAt=Date.now(); save(); render();
  var r=result.policy;
  $("policyOut").innerHTML = "<p class='" + (result.allowed ? "ok" : "warn") + "'><b>" + (result.allowed ? "Allowed." : "Blocked.") + "</b> " + esc(result.reason) + "</p><ul class='checks'>" + r.checks.map(function(c){return "<li class='"+(c.pass?"pass":"fail")+"'><span>"+(c.pass?"Pass":"Fail")+"</span><b>"+esc(c.label)+"</b> — "+esc(c.detail)+"</li>";}).join("") + "</ul><p class='sub'>Decision receipt <code>"+esc(result.receipt.id)+"</code> · hash <code>"+esc(result.receipt.hash)+"</code> · local tamper-evident record, not a signature. "+esc(r.note)+"</p>";
});
$("receiptBtn").addEventListener("click", downloadReceipt);
$("receiptFile").addEventListener("change", function () {
  var files = Array.prototype.slice.call(this.files || []).slice(0, 100); if (!files.length) return;
  Promise.all(files.map(function (f) { return f.size > 262144 ? null : f.text().then(function (t) { try { return JSON.parse(t); } catch (e) { return null; } }); })).then(function (items) {
    var flat = []; items.forEach(function (x) { if (Array.isArray(x)) flat = flat.concat(x); else if (x) flat.push(x); });
    var a = L.aggregateReceipts(flat);
    $("aggregateOut").innerHTML = "<p class='ok'><b>Organizer aggregate (self-reported):</b> " + a.receipts + " unique receipts · " + a.passports + " passports · " + a.grants + " mandates · " + a.checkins + " check-ins · " + a.campaigns + " programs · " + a.claims + " claim receipts. Verify official traction through Terminal 3 credits after activation.</p>";
  });
  this.value = "";
});

var pendingSignup=null,pendingSignin=null;
function previewCode(email,inboxId){
  var code=String(Math.floor(100000+Math.random()*900000));
  $(inboxId).innerHTML="<div class='card'><span class='tag'>LOCAL PREVIEW INBOX</span><p>Email delivery is not configured on this deployment yet, so your one-time code for <b>"+esc(email)+"</b> is shown here: <b>"+code+"</b>.</p></div>";
  return {code:code};
}
async function requestCode(email,purpose,inboxId,outId){
  try{
    var r=await fetch("/api/send-code",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:email,purpose:purpose})});
    var data=null; try{ data=await r.json(); }catch(e){}
    if(r.ok&&data&&data.token){
      $(inboxId).innerHTML="<div class='card'><span class='tag'>EMAIL SENT</span><p>A one-time code was sent to <b>"+esc(email)+"</b>. Enter it below — it expires in 10 minutes. Check spam if it does not arrive.</p></div>";
      return {token:data.token};
    }
    if(!data||r.status===503||r.status===404||r.status===405||r.status===501) return previewCode(email,inboxId);
    $(outId).innerHTML="<p class='warn'>"+esc(data.error||"Could not send the code. Try again.")+"</p>";
    return null;
  }catch(e){ return previewCode(email,inboxId); }
}
async function checkCode(pending,entered,purpose){
  if(!pending) return false;
  if(pending.token){
    try{
      var r=await fetch("/api/verify-code",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:pending.email,purpose:purpose,code:entered,token:pending.token})});
      return r.ok;
    }catch(e){ return false; }
  }
  return entered===pending.code;
}
$("signupCodeBtn").addEventListener("click",async function(){
  var name=$("signupName").value.trim().slice(0,40), e=L.normalizeEmail($("signupEmail").value);
  if(!name){$("signupOut").innerHTML="<p class='warn'>Enter your name.</p>";return;}
  if(!L.validEmail(e)){$("signupOut").innerHTML="<p class='warn'>Enter a valid email address.</p>";return;}
  if(state.account&&state.account.email===e){$("signupOut").innerHTML="<p class='warn'>This email already has an account on this device. Sign in instead.</p>";return;}
  var sent=await requestCode(e,"signup","signupInbox","signupOut");
  if(!sent)return;
  pendingSignup={name:name,email:e,code:sent.code||null,token:sent.token||null};
  $("signupOut").innerHTML="<p class='ok'>"+(sent.token?"Code sent by email. Enter it to finish creating your account.":"Enter the preview code to finish creating your account.")+"</p>";
});
$("signupVerifyBtn").addEventListener("click",async function(){
  if(!pendingSignup||!(await checkCode(pendingSignup,$("signupCode").value.trim(),"signup"))){$("signupOut").innerHTML="<p class='warn'>Code does not match or has expired. Request a new code.</p>";return;}
  state.account={name:pendingSignup.name,email:pendingSignup.email,createdAt:Date.now(),verifiedAt:Date.now()};
  pendingSignup=null;$("signupCode").value="";$("signupInbox").innerHTML="";
  if(!$("displayName").value) $("displayName").value=state.account.name;
  save();render();showView("passport");
});
$("signinCodeBtn").addEventListener("click",async function(){
  var e=L.normalizeEmail($("signinEmail").value);
  if(!L.validEmail(e)){$("signinOut").innerHTML="<p class='warn'>Enter a valid email address.</p>";return;}
  if(!state.account||state.account.email!==e){$("signinOut").innerHTML="<p class='warn'>No account with this email on this device yet. Create an account first.</p>";return;}
  var sent=await requestCode(e,"signin","signinInbox","signinOut");
  if(!sent)return;
  pendingSignin={email:e,code:sent.code||null,token:sent.token||null};
  $("signinOut").innerHTML="<p class='ok'>"+(sent.token?"Code sent by email.":"Enter the preview code.")+"</p>";
});
$("signinVerifyBtn").addEventListener("click",async function(){
  if(!pendingSignin||!(await checkCode(pendingSignin,$("signinCode").value.trim(),"signin"))){$("signinOut").innerHTML="<p class='warn'>Code does not match or has expired. Request a new code.</p>";return;}
  state.account.verifiedAt=Date.now();pendingSignin=null;$("signinCode").value="";$("signinInbox").innerHTML="";
  save();render();showView(state.passport?"mandate":"passport");
});
$("signOutBtn").addEventListener("click",function(){if(state.account)state.account.verifiedAt=null;pendingSignin=null;pendingSignup=null;save();render();showView("signin");});
$("programBtn").addEventListener("click",function(){var name=$("eventName").value.trim().slice(0,60);if(!name){$("dashboardOut").innerHTML="<p class='warn'>Enter a program name in Organizer mode first.</p>";return;}state.programs=state.programs||[];if(!state.programs.some(function(pr){return pr.slug===L.programSlug(name);}))state.programs.push({name:name,slug:L.programSlug(name),purpose:$("programPurpose").value.trim().slice(0,160),channel:$("eventSrc").value,days:Number($("expiryDays").value)||30,scopes:Array.prototype.map.call(document.querySelectorAll(".act:checked"),function(c){return c.value;}),createdAt:Date.now()});save();render();});
function renderPermSummary(){
  var el=$("permSummary"); if(!el) return;
  var actions=Array.prototype.map.call(document.querySelectorAll(".act:checked"),function(c){return c.value;});
  var s=L.permissionSummary({who:state.account?state.account.name:"You",agent:$("agentName").value,actions:actions,days:Number($("expiryDays").value)});
  var rd=L.mandateReadiness({agent:$("agentName").value,actions:actions,days:Number($("expiryDays").value)});
  var pct=Math.round(rd.done/rd.total*100); var ac=$("actionCount"); if(ac)ac.textContent=actions.length+" selected";
  var top=$("readinessTop"); if(top)top.innerHTML="<div class='readiness compact'><div class='readiness-head'><p class='status-label'>Mandate readiness · "+pct+"%</p><p class='readiness-next'>"+esc(rd.next)+" ("+rd.done+" of "+rd.total+")</p></div><div class='readiness-bar' role='progressbar' aria-valuemin='0' aria-valuemax='100' aria-valuenow='"+pct+"' aria-label='Mandate readiness'><i style='width:"+pct+"%'></i></div></div>";
  el.innerHTML="<div class='readiness hidden-readiness'><div class='readiness-head'><p class='status-label'>Mandate readiness · "+pct+"%</p><p class='readiness-next'>"+esc(rd.next)+" ("+rd.done+" of "+rd.total+")</p></div><div class='readiness-bar' role='progressbar' aria-valuemin='0' aria-valuemax='100' aria-valuenow='"+pct+"' aria-label='Mandate readiness'><i style='width:"+pct+"%'></i></div></div><p class='status-label'>What you are authorizing</p><dl class='perm-grid'>"
    +"<div><dt>Who delegates</dt><dd>"+esc(s.who)+"</dd></div>"
    +"<div><dt>Which agent</dt><dd>"+esc(s.agent)+"</dd></div>"
    +"<div><dt>Allowed</dt><dd>"+(s.allowed.length?s.allowed.map(esc).join("<br>"):"Nothing yet — select an action")+"</dd></div>"
    +"<div><dt>Expires</dt><dd>"+esc(s.expiresAt)+" ("+s.days+" days) · revocable any time</dd></div>"
    +"<div><dt>Never</dt><dd>"+s.never.map(esc).join("<br>")+"</dd></div></dl>"
    +(s.warnings.length?"<p class='perm-warn'>"+s.warnings.map(esc).join(" ")+"</p>":"");
}
["agentName","expiryDays"].forEach(function(id){$(id).addEventListener("input",renderPermSummary);$(id).addEventListener("change",renderPermSummary);});
document.querySelectorAll(".act").forEach(function(c){c.addEventListener("change",renderPermSummary);});
$("outcomeCardBtn").addEventListener("click",function(){copyText(L.outcomeCardText(state,cleanUrl(true)),"Outcome card");$("verifyOut").innerHTML="<p class='ok'>Shareable outcome card copied — counts and boundaries only, no identity, no secrets.</p>";});

function currentProgram(){
  var name=($("campaign")&&$("campaign").value.trim())||($("eventName")&&$("eventName").value.trim())||"";
  return (state.programs||[]).filter(function(pr){return pr.name===name||pr.slug===L.programSlug(name);})[0]||null;
}
function collectEvidence(){
  var pr=currentProgram(); if(!pr||!(pr.rules||[]).length)return;
  state.evidence=state.evidence||{}; var bag=state.evidence[pr.slug]||{};
  document.querySelectorAll("[data-evidence]").forEach(function(inp){
    var id=inp.getAttribute("data-evidence"), src=document.querySelector("[data-evidence-source='"+id+"']");
    var value=inp.value.trim().slice(0,300);
    if(value)bag[id]={value:value,source:src?src.value:"self_report",at:(bag[id]&&bag[id].value===value)?bag[id].at:Date.now()};
    else delete bag[id];
  });
  state.evidence[pr.slug]=bag; save();
}
function renderEvidence(){
  var el=$("evidenceOut"); if(!el)return;
  var pr=currentProgram();
  if(!pr||!(pr.rules||[]).length){el.innerHTML="<p class='sub'><b>Evidence:</b> no organizer criteria defined for this program yet. Add criteria in Organizer mode; until then eligibility stays Unknown.</p>";return;}
  var bag=(state.evidence||{})[pr.slug]||{};
  var evaluation=L.evaluateEligibility(pr,bag);
  el.innerHTML="<p class='status-label'>Participant evidence · "+esc(pr.name)+"</p>"+
    pr.rules.map(function(r){var e=bag[r.id]||{};var check=evaluation.checks.filter(function(c){return c.ruleId===r.id;})[0];
      return "<div class='evidence-row'><label><span>"+esc(r.label)+(r.required?" · required":" · optional")+" ("+esc(r.operator)+(r.expected?" "+esc(r.expected):"")+") · "+esc(check.status)+"</span>"+
      "<input data-evidence='"+esc(r.id)+"' maxlength='300' value='"+esc(e.value||"")+"' placeholder='Evidence value or public URL'></label>"+
      "<label><span>Source</span><select data-evidence-source='"+esc(r.id)+"'>"+
      ["self_report","url","file"].map(function(src){return "<option value='"+src+"'"+(e.source===src?" selected":"")+">"+src.replace("_","-")+"</option>";}).join("")+
      "</select></label></div>";}).join("")+
    "<p class='"+(evaluation.verdict==="ready"?"ok":"warn")+"'><b>"+esc(evaluation.headline)+".</b> "+esc(evaluation.note)+"</p>";
}
$("evaluateBtn").addEventListener("click",function(){
  collectEvidence(); var pr=currentProgram();
  if(!pr){$("evidenceOut").innerHTML="<p class='warn'>Create/select an organizer program with criteria first.</p>";return;}
  var result=L.agentAction(state,"eligibility-check",pr.name);
  state.decisions=state.decisions||[]; state.decisions.push(result.receipt); save(); render();
  $("checkinOut").innerHTML="<p class='"+(result.allowed?"ok":"warn")+"'><b>"+(result.allowed?"Ready to check in.":"Not ready.")+"</b> "+esc(result.reason)+" Decision receipt <code>"+esc(result.receipt.hash)+"</code>.</p>";
});
$("decisionReceiptBtn").addEventListener("click",function(){
  var latest=(state.decisions||[])[(state.decisions||[]).length-1];
  if(!latest){$("checkinOut").innerHTML="<p class='warn'>Evaluate evidence or test policy first to create a decision receipt.</p>";return;}
  download("agent-passport-decision-receipt.json",JSON.stringify(latest,null,2),"application/json");
});
$("ruleBtn").addEventListener("click",function(){
  var name=$("eventName").value.trim().slice(0,60)||$("campaign").value.trim().slice(0,60);
  if(!name){$("rulesOut").innerHTML="<p class='warn'>Enter a program name first.</p>";return;}
  var rule=L.makeRule({label:$("ruleLabel").value,field:$("ruleField").value,operator:$("ruleOperator").value,expected:$("ruleExpected").value,required:$("ruleRequired").checked});
  if(!rule){$("rulesOut").innerHTML="<p class='warn'>Enter an evidence field, e.g. onboarding_status.</p>";return;}
  state.programs=state.programs||[];
  var pr=state.programs.filter(function(x){return x.slug===L.programSlug(name);})[0];
  if(!pr){pr={name:name,slug:L.programSlug(name),purpose:$("programPurpose").value.trim().slice(0,160),channel:$("eventSrc").value,days:Number($("expiryDays").value)||30,scopes:["eligibility-check"],rules:[],createdAt:Date.now()};state.programs.push(pr);}
  pr.rules=L.sanitizeRules((pr.rules||[]).concat([rule]));
  $("campaign").value=pr.name; save(); render();
  $("rulesOut").innerHTML="<p class='ok'>Criterion added to <b>"+esc(pr.name)+"</b>: "+esc(rule.label)+" ("+esc(rule.field)+" "+esc(rule.operator)+" "+esc(rule.expected||"")+")"+(rule.required?" · required":" · optional")+". Participants now submit evidence in Check-in.</p>";
});
window.AgentPassportAgent={attempt:function(action,programName){collectEvidence();var result=L.agentAction(state,action,programName||($("campaign")&&$("campaign").value));state.decisions=state.decisions||[];state.decisions.push(result.receipt);save();render();return result;}};
function renderEligibility(){
  var el=$("eligibilityOut"); if(!el)return;
  var ev=L.eligibilityEvidence(state,$("campaign")?$("campaign").value:"");
  el.innerHTML="<p class='status-label'>Eligibility evidence · accuracy check</p><p class='elig-verdict'><b>"+esc(ev.verdict)+"</b></p><ul class='checks elig-checks'>"+
    ev.checks.map(function(c){return "<li class='"+c.status+"'><span>"+c.status+"</span><div><b>"+esc(c.label)+"</b> — "+esc(c.evidence)+"</div></li>";}).join("")+
    "</ul><p class='sub'>"+esc(ev.note)+"</p>";
  renderEvidence(); renderRules();
}
function renderRules(){
  var el=$("rulesOut"); if(!el)return; var pr=currentProgram();
  if(!pr||!(pr.rules||[]).length){if(!el.innerHTML)el.innerHTML="<p class='sub'>No criteria yet for the selected program.</p>";return;}
  el.innerHTML="<p class='status-label'>Criteria · "+esc(pr.name)+"</p><ul class='checks'>"+pr.rules.map(function(r){return "<li class='unknown'><span>"+(r.required?"Required":"Optional")+"</span><div><b>"+esc(r.label)+"</b> — "+esc(r.field)+" "+esc(r.operator)+" "+esc(r.expected||"")+"</div></li>";}).join("")+"</ul>";
}
$("campaign").addEventListener("input",renderEligibility);
function render() {
  syncAuthUI();
  var f = L.funnel2(state.events);
  $("accountOut").innerHTML=state.account&&state.account.verifiedAt?"<p class='ok'>Signed in as <b>"+esc(state.account.name||"")+"</b> · "+esc(state.account.email)+" (local preview account).</p>":"<p class='sub'>Not signed in.</p>";
  var ms=state.mandates||[]; $("mandatesOut").innerHTML=ms.length?"<h3>Your mandates ("+ms.length+")</h3>"+ms.slice().reverse().map(function(m){return "<div class='card'><span class='tag "+(L.mandateStatus(m)==="active"?"on":"off")+"'>"+L.mandateStatus(m).toUpperCase()+"</span><p><b>"+esc(m.agent)+"</b> · "+m.scopes.map(esc).join(", ")+"</p><p class='sub'>Disclosure: "+(m.disclosure.join(", ")||"passport id only")+" · expires "+new Date(m.expiresAt).toLocaleDateString("en-GB")+"</p></div>";}).join(""):"";
  var om=L.organizerMetrics(state.programs,state.events,[],ms); var oc=L.outcomeSummary(state.events);
  $("dashboardOut").innerHTML="<div class='card'><span class='tag'>PRIVATE ORGANIZER DASHBOARD · "+esc(om.label.toUpperCase())+"</span><p>"+om.programs+" programs · "+om.uniquePassports+" unique passports · "+om.activeMandates+" active mandates · "+om.checkins+" check-ins · "+om.repeatCheckins+" repeat check-ins</p><p class='sub'>Self-reported/local only. Terminal 3-verified: 0 until activation. Headline metric = active mandates + repeat check-ins, never raw signups.</p>"+(oc.total?"<p class='sub'>Participant outcomes (aggregate): "+oc.smooth+" smooth ("+oc.smoothPct+"%) · "+oc.friction+" friction ("+oc.frictionPct+"%) · "+oc.blocked+" blocked ("+oc.blockedPct+"%)</p>":"")+(state.programs||[]).map(function(pr){return "<p><b>"+esc(pr.name)+"</b> · /"+esc(pr.slug)+(pr.purpose?" · "+esc(pr.purpose):"")+"</p><div class='row wrap'><button type='button' class='btn secondary slim' data-act='use-program' data-slug='"+esc(pr.slug)+"'>Use program</button><button type='button' class='btn ghost slim' data-act='clone-program' data-slug='"+esc(pr.slug)+"'>Clone as template</button></div>";}).join("")+"</div>";
  var ef=L.eligibilityFunnel(state);
  $("dashboardOut").innerHTML+="<div class='card'><span class='tag'>ELIGIBILITY FUNNEL · LOCAL</span><p>"+ef.evaluations+" evaluations · "+ef.ready+" ready · "+ef.blocked+" blocked · "+ef.unknown+" unknown · "+ef.denied+" denied actions · "+ef.checkins+" check-ins</p><p class='sub'>"+esc(ef.note)+" Unknown/incomplete is never merged into verified traction.</p></div>";
  var ns = L.nextStep(state); var ast = L.activationStatus(state);
  $("nextStrip").innerHTML = ns === 1 ? "<b>Next step:</b> create an account or sign in, then create your passport on its own page." :
    "<b>"+esc(ast.headline)+".</b> "+esc(ast.detail)+(ast.next?"":" Invite others with code "+L.refCode(state.passport.id)+".")+" <span class='local-chip'>Local mode</span>";
  if (demoMode) { $("demoBanner").classList.remove("hidden"); $("demoBanner").textContent = "Demo mode: synthetic sample data, not a real user. Create your own passport to begin — no reward is promised."; }
  var ex = L.expiryInfo(state.grant);
  if (ex.level === "expiring") $("nextStrip").innerHTML = "<b>Mandate expires soon:</b> " + esc(state.grant.agent) + " has " + ex.days + " days left. Renew, revoke, or download a calendar reminder in the Mandate view.";
  else if (ex.level === "expired") $("nextStrip").innerHTML = "<b>Mandate expired:</b> reactivate it in the Mandate view before the agent acts.";
  if (incomingCampaign) { $("eventBanner").classList.remove("hidden"); $("eventBanner").textContent = (lang === "en" ? "Event: " : "Program: ") + incomingCampaign + (lang === "en" ? " — create your passport, grant limited permission, then check in. No reward promised." : " — create a passport, grant a narrow mandate, then check in. No reward promised."); }
  var streak = L.checkinStreak(state.events);
  if (streak > 1) $("nextStrip").innerHTML += " <b>Check-in streak: " + streak + " days.</b>";
  if (saveFailed) $("nextStrip").innerHTML += " <b>Warning:</b> device storage is full; the latest data may not be saved. Export a backup now.";
  if (incomingRef) { $("refBanner").classList.remove("hidden"); $("refBanner").textContent = "You were invited with code " + incomingRef + ". Create a passport to begin — no reward is promised."; }
  $("stats").innerHTML="<p class='stats-line'>"+esc(L.statsLine(f))+" <span>on this device</span></p>";
  $("reuseBtn").classList.toggle("hidden",!L.reuseMandate(state));
  var actSummary=$("activitySummary"); if(actSummary)actSummary.textContent="Activity history ("+state.events.length+")";
  var ap=L.activationPath(state);
  $("activationPath").innerHTML="<p class='status-label'>Activation path</p><ol class='apath'>"+ap.steps.map(function(st){return "<li class='"+st.status+"'><span>"+(st.status==="done"?"Done":st.status==="next"?"Now":st.status==="recorded"?"Recorded":"Locked")+"</span>"+esc(st.label)+"</li>";}).join("")+"</ol>"+(ap.next?"<button type='button' class='btn primary slim' aria-label='"+esc(ap.next.label)+"' "+(ap.next.key==="receipt"?"data-act='receipt'":"data-goto='"+ap.next.view+"'")+">"+esc(L.activationCta(ap.next.key))+"</button>":"<p class='ok'>Activation complete. Repeat check-ins are the traction signal now.</p>");
  renderEligibility();
  var td=L.todaySummary(state);
  $("todayOut").innerHTML="<div class='card'><p>"+esc(L.mandateCountLine(td.activeMandates,td.totalMandates))+(td.soonestExpiry?" · soonest expiry: <b>"+esc(td.soonestExpiry.agent)+"</b> in "+td.soonestExpiry.days+" days":"")+"</p><p class='sub'>"+(td.canCheckin?(td.nextProgram?"Next eligible program: <b>"+esc(td.nextProgram.name)+"</b>.":"Mandate is active — check in below; programs checked in within 24 hours stay blocked against spam."):"No active check-in mandate yet. Activate one in the Mandate view before an agent acts.")+"</p>"+(td.nextProgram&&td.canCheckin?"<div class='row'><button type='button' class='btn primary slim' data-act='use-program' data-slug='"+esc(L.programSlug(td.nextProgram.name))+"'>Check in to "+esc(td.nextProgram.name)+"</button></div>":"")+"<div class='recent-days' aria-label='Check-ins, last 7 days on this device'>"+L.recentDays(state.events).map(function(d){return "<span class='"+(d.checkins?"on":"")+(d.today?" today":"")+"' title='"+d.checkins+" check-in"+(d.checkins===1?"":"s")+"'><i></i>"+d.label+"</span>";}).join("")+"</div><p class='sub recent-note'>Check-ins · last 7 days · this device only.</p></div>";
  var funnelScale = Math.max(5, f.visits, f.passports, f.grants, f.checkins, f.revokes);
  var mc=L.metricConfidence(state.events);
  var rv=L.referralView(state.events), srcs=Object.keys(L.sourceCounts(state.events)).map(function(k){return k+" "+L.sourceCounts(state.events)[k];}).join(", ")||"direct";
  if(L.tractionEmpty(state.events)){
    $("funnel").innerHTML="<div class='traction-empty'><p><b>No traction yet on this device.</b></p><p class='sub'>Activate a mandate, then check in to a program. Repeat check-ins — not signups — are the signal. Official unique-DID counts come from Terminal 3 credits after activation.</p><button type='button' class='btn primary slim' data-goto='mandate'>Activate a mandate</button></div>";
  } else $("funnel").innerHTML =
(L.tractionHeadline(state.events).showKpis?"<div class='repeat-head'><div><b>"+f.checkins+"</b><span>check-ins</span></div><div><b>"+f.activeDays+"</b><span>active days</span></div></div>":"<p class='traction-note'>"+esc(L.tractionHeadline(state.events).note)+"</p>")+
    "<p class='status-label funnel-title'>Funnel · this device</p>"+
    L.funnelRows(state.events).map(function(r){
      return "<div class='frow"+(mc.early||r.conversionPct==null?" no-conv":"")+"'><span>"+esc(r.label)+"</span><div class='bar' role='img' aria-label='"+esc(r.label)+" "+r.value+"'><i style='width:"+L.funnelBar(r.value,funnelScale)+"%'></i></div><b>"+r.value+"</b>"+(mc.early||r.conversionPct==null?"":"<small>"+r.conversionPct+"%</small>")+"</div>";
    }).join("")+
    "<p class='sub funnel-scale'>"+esc(mc.label)+". Bars scaled to "+funnelScale+" (minimum 5). "+(mc.early?"Rates appear after 5 passports.":"Percentages compare each stage with the previous one.")+"</p>"+
    "<details class='evidence-more'><summary>Referral and source detail</summary><p class='sub'>"+rv.referralVisits+" invite visits → "+rv.passports+" passport · "+rv.checkins+" check-ins. Sources: "+esc(srcs)+". "+esc(rv.note)+"</p></details>";

  if (state.passport) {
    $("passportOut").innerHTML = "<div class='card'><span class='tag'>LOCAL PASSPORT</span><code>" + esc(state.passport.id) + "</code>" +
      (state.passport.displayName ? "<p>" + esc(state.passport.displayName) + "</p>" : "") +
      "<p class='sub'>The official did:t3n is issued after Terminal 3 activation. This local ID is not claimed as a DID. Invite code: <b>" + L.refCode(state.passport.id) + "</b></p>" +
      "<div class='row wrap'><button type='button' class='btn secondary slim' data-act='copy-id'>Copy ID</button>" +
      "<button type='button' class='btn secondary slim' data-act='copy-invite'>Copy invite link</button>" +
      "<button type='button' class='btn primary slim' data-act='share-invite'>Share invite</button>" +
      "<button type='button' class='btn secondary slim' data-act='card'>Download passport card</button>" +
      "<button type='button' class='btn ghost slim' data-act='permission-receipt'>Permission receipt</button></div></div>";
    if (!formFilled) { formFilled = true;
    $("displayName").value = state.passport.displayName || "";
    $("wallet").value = state.passport.wallet || "";
    $("shareName").checked = !!state.passport.shareName;
    $("shareWallet").checked = !!state.passport.shareWallet;
    $("shareRegion").checked = !!state.passport.shareRegion; $("region").value = state.passport.region || "";
    $("consent").checked = true; }
  } else $("passportOut").innerHTML = "";

  renderPermSummary();
  var d = L.disclosure(state.passport, state.grant);
  $("disclosure").innerHTML = "<h3>What a program may see</h3><p>" + d.shared.map(esc).join(" · ") + "</p><h3>Never shared</h3><p>" + d.never.map(esc).join(" · ") + "</p>";

  if (state.grant) {
    var active = L.grantActive(state.grant);
    $("grantOut").innerHTML = "<div class='card'><span class='tag " + (active ? "on" : "off") + "'>" + (active ? "MANDATE ACTIVE" : "MANDATE INACTIVE") + "</span>" +
      "<p><b>" + esc(state.grant.agent) + "</b> · " + state.grant.actions.map(esc).join(", ") + "</p>" +
      "<p class='sub'>Valid until " + new Date(state.grant.expiresAt).toLocaleDateString("en-GB") + " (" + L.daysLeft(state.grant) + " days left)" + (state.grant.revoked ? " · revoked" : "") + "</p>" +
      "<div class='row wrap'><button type='button' class='btn secondary slim' data-act='renew'>Renew 30 days</button>" +
      "<button type='button' class='btn ghost slim' data-act='ics'>Calendar reminder (.ics)</button></div></div>";
  } else $("grantOut").innerHTML = "";

  var acts = state.events.slice(-12).reverse();
  var refs = (state.claimRefs || []).slice(-5).reverse();
  $("claimRefOut").innerHTML = refs.length ? refs.map(function(r){ return "<p class='ok'>Claim receipt saved (user-submitted, unverified): <b>"+esc(r.ref)+"</b>"+(r.campaign?" · "+esc(r.campaign):"")+"</p>"; }).join("") : "";
  $("activity").innerHTML = acts.length ? acts.map(function (e) {
    var nx=L.activityNext(e.type); return "<li><b>" + esc(e.type) + "</b> " + esc(e.detail || "") + " <span>" + new Date(e.at).toLocaleString("en-GB") + "</span> <button type='button' class='linkbtn act-next' data-goto='" + nx.view + "'>" + esc(nx.label) + "</button></li>";
  }).join("") : "<li class='sub'>No activity yet.</li>";
}

if (!demoMode && !sessionStorage.getItem(KEY + "-visited")) {
  sessionStorage.setItem(KEY + "-visited", "1");
  state.events.push({ type: "visit", at: Date.now(), detail: [incomingSrc ? "src:" + incomingSrc : "", incomingRef ? "ref:" + incomingRef : ""].filter(Boolean).join(" ") || (document.referrer ? "referral" : "direct") });
  save();
}
if (demoMode && !state.passport) { $("displayName").value = "Demo Operator"; $("campaign").value = "Community onboarding"; }
if (incomingCampaign) { $("campaign").value = incomingCampaign; $("eventName").value = incomingCampaign; }
render();
showView(isAuthed()?(state.passport?"mandate":"passport"):"signin");
