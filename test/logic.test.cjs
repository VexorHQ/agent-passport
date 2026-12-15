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
  const s = L.sanitizeImport({ passport: { id: "passport:local:0123456789abcdef", wallet: "0x12345678" }, events: [{ type: "visit" }, { nope: 1 }] });
  assert.strictEqual(s.events.length, 1);
});
t("referral code + parse", () => {
  const code = L.refCode("passport:local:abc");
  assert.ok(/^AP-[A-Z0-9]{6}$/.test(code));
  assert.strictEqual(L.parseRef("?ref=" + code.toLowerCase()), code);
  assert.strictEqual(L.parseRef("?ref=evil"), "");
});
t("templates + next step + days left", () => {
  assert.deepStrictEqual(L.TEMPLATES.reminder.actions, ["claim-reminder"]);
  assert.strictEqual(L.nextStep({ passport: null, grant: null }), 1);
  assert.strictEqual(L.nextStep({ passport: {}, grant: null }), 2);
  const g = L.makeGrant({ agent: "A", actions: ["task-verify"], days: 7 }, 0);
  assert.strictEqual(L.nextStep({ passport: {}, grant: g }), 2); // expired at real now
  assert.strictEqual(L.daysLeft(g, 0), 7);
});
t("duplicate checkin 24h + funnel2", () => {
  const ev = [{ type: "visit", at: 0, detail: "ref:AP-ABC123" }, { type: "checkin", at: 1000, detail: "Member Program" }];
  assert.strictEqual(L.duplicateCheckin(ev, "member program", 2000), true);
  assert.strictEqual(L.duplicateCheckin(ev, "member program", 1000 + 86400001), false);
  const f = L.funnel2(ev);
  assert.deepStrictEqual([f.campaigns, f.referralVisits], [1, 1]);
});
t("sanitize preserves revoked grant, drops unknown events", () => {
  const s = L.sanitizeImport({ passport: null, grant: { agent: "A", actions: ["task-verify"], days: 30, createdAt: 1000, expiresAt: 9999, revoked: true }, events: [{ type: "hack", at: 1 }, { type: "visit", at: 2, detail: "x".repeat(200) }] });
  assert.strictEqual(s.grant.revoked, true);
  assert.strictEqual(s.grant.expiresAt, 9999);
  assert.strictEqual(s.events.length, 1);
  assert.strictEqual(s.events[0].detail.length, 80);
});
t("expiry info levels", () => {
  const g = L.makeGrant({ agent: "A", actions: ["task-verify"], days: 7 }, 0);
  assert.strictEqual(L.expiryInfo(g, 0).level, "expiring");
  assert.strictEqual(L.expiryInfo(g, g.expiresAt + 1).level, "expired");
  g.revoked = true; assert.strictEqual(L.expiryInfo(g, 0).level, "revoked");
  assert.strictEqual(L.expiryInfo(null).level, "none");
});
t("ics reminder escaped + valid", () => {
  const g = L.makeGrant({ agent: "A;B,C", actions: ["task-verify"], days: 30 });
  const ics = L.icsReminder(g, "passport:local:x");
  assert.ok(ics.startsWith("BEGIN:VCALENDAR") && ics.includes("A\\;B\\,C") && ics.includes("DTSTART:"));
  assert.strictEqual(L.icsReminder(null), "");
});
t("activation + demo parse", () => {
  const a = L.activation([{type:"visit",at:0},{type:"passport",at:60000},{type:"grant",at:120000},{type:"checkin",at:300000}]);
  assert.deepStrictEqual([a.pct, a.minutesToCheckin], [100, 5]);
  assert.strictEqual(L.activation([]).minutesToCheckin, null);
  assert.strictEqual(L.parseDemo("?demo=1&ref=AP-ABC123"), true);
  assert.strictEqual(L.parseDemo("?demo=0"), false);
});
t("deep link campaign/src + event link", () => {
  assert.strictEqual(L.parseCampaign("?c=Free%20mint+Sabtu&src=TG"), "Free mint Sabtu");
  assert.strictEqual(L.parseSrc("?src=Telegram!"), "telegram");
  assert.strictEqual(L.parseCampaign("?c=%3Cscript%3E"), "script");
  assert.ok(L.eventLink("https://x.io","/p/","A B","AP-ABC123","event").includes("c=A%20B&ref=AP-ABC123&src=event"));
});
t("source counts + proof summary honest", () => {
  const ev=[{type:"visit",detail:"src:tg"},{type:"visit",detail:"ref:AP-ABC123"},{type:"passport"},{type:"checkin",detail:"A",at:0}];
  assert.deepStrictEqual(L.sourceCounts(ev), {tg:1, referral:1});
  assert.ok(L.proofSummary(ev).includes("not an official Terminal 3 DID count"));
});
t("private-key wallet + fake DID import rejected", () => {
  assert.strictEqual(L.isPublicWallet("0x" + "a".repeat(64)), false);
  assert.strictEqual(L.isPublicWallet("b".repeat(64)), false);
  assert.strictEqual(L.sanitizeImport({ passport: { id: "did:t3n:fake", wallet: "" } }), null);
});
t("grant scope + bilingual share text honest", () => {
  const g = L.makeGrant({ agent: "A", actions: ["claim-reminder"], days: 7 });
  assert.strictEqual(L.grantAllows(g, "claim-reminder"), true);
  assert.strictEqual(L.grantAllows(g, "task-verify"), false);
  assert.ok(L.shareText("x", "en", "https://x.io").includes("@terminal3io"));
  assert.ok(L.shareText("event", "en", "https://x.io", "Member Session").includes("Member Session"));
  assert.ok(L.shareText("tg", "en", "https://x.io").includes("No airdrop or reward is promised"));
});
t("checkin streak consecutive days", () => {
  const day = 86400000, now = Date.UTC(2026, 11, 15, 12);
  const ev = [{type:"checkin",at:now},{type:"checkin",at:now-day},{type:"checkin",at:now-2*day},{type:"checkin",at:now-4*day}];
  assert.strictEqual(L.checkinStreak(ev, now), 3);
  assert.strictEqual(L.checkinStreak([], now), 0);
});
t("traction evidence csv defined + honest scope", () => {
  const ev=[{type:"visit",at:1000,detail:"src:tg"},{type:"passport",at:2000},{type:"checkin",at:3000,detail:"A, B"}];
  const csv=L.tractionCsv(ev,4000);
  assert.ok(csv.startsWith("metric,value,definition"));
  assert.ok(csv.includes("date_from") && csv.includes("local device only"));
  assert.ok(csv.includes('"A, B"')===false); // campaign names not exported raw
  const r=L.tractionReport(ev,4000); assert.strictEqual(r.counts.checkins,1);
});
t("referral view local-only caveat", () => {
  const v=L.referralView([{type:"visit",detail:"ref:AP-ABC123"},{type:"passport"}]);
  assert.deepStrictEqual([v.referralVisits,v.passports],[1,1]);
  assert.ok(v.note.includes("cannot be linked across devices"));
});
t("launch kit bilingual honest", () => {
  const kit=L.launchKit("Member Session","https://x.io/?c=Mint","en");
  assert.ok(kit.includes("Member Session") && kit.includes("no reward or eligibility is promised") && kit.includes("https://x.io/?c=Mint"));
  assert.ok(L.launchKit("Mint","https://x.io","en").includes("Organizer checklist"));
});
t("claim receipt valid + sanitize + funnel", () => {
  assert.strictEqual(L.validClaimRef("https://example.com/tx/abc"), "https://example.com/tx/abc");
  assert.strictEqual(L.validClaimRef("tx:abc12345"), "tx:abc12345");
  assert.strictEqual(L.validClaimRef("seed phrase here"), "");
  assert.strictEqual(L.validClaimRef("http://insecure.example/x"), "");
  const s = L.sanitizeImport({ passport:null, events:[{type:"claim",at:1}], claimRefs:[{ref:"https://example.com/a",campaign:"Mint"},{ref:"bad ref"}] });
  assert.strictEqual(s.claimRefs.length, 1);
  assert.strictEqual(L.funnel(s.events).claims, 1);
  assert.ok(L.tractionCsv(s.events).includes("claim_receipts"));
});
t("disclosure respects profile-share scope + wallet email rejected", () => {
  const p={displayName:"H",wallet:"0x12345678",shareName:true,shareWallet:true,shareRegion:true};
  const g=L.makeGrant({agent:"A",actions:["task-verify"],days:7});
  assert.deepStrictEqual(L.disclosure(p,g).shared, ["passport id"]);
  const g2=L.makeGrant({agent:"A",actions:["profile-share"],days:7});
  assert.ok(L.disclosure(p,g2).shared.includes("public wallet"));
  assert.strictEqual(L.isPublicWallet("user@example.com"), false);
  assert.strictEqual(L.duplicateCheckin([{type:"checkin",at:9999999999999,detail:"A"}],"A",1000), false);
});
t("share urls encoded, no secret", () => {
  const u = L.shareUrls("Hello & welcome https://example.com/?c=a b", "https://example.com/?c=a b");
  assert.ok(u.telegram.startsWith("https://t.me/share/url?url="));
  assert.ok(u.whatsapp.includes(encodeURIComponent("Hello & welcome https://example.com/?c=a b"))); assert.ok(!decodeURIComponent(u.telegram).includes("https://example.com/?c=a b&text=Hello & welcome https://"));
  assert.ok(u.x.includes("twitter.com/intent/tweet"));
  assert.ok(!JSON.stringify(u).includes("seed"));
});

t("policy simulator fails closed", () => {
  const g=L.makeGrant({agent:"A",actions:["task-verify"],days:7});
  assert.strictEqual(L.policyCheck(g,"task-verify").allowed,true);
  assert.strictEqual(L.policyCheck(g,"transfer-assets").allowed,false);
  g.revoked=true; assert.strictEqual(L.policyCheck(g,"task-verify").allowed,false);
});
t("permission + anonymous traction receipts aggregate", () => {
  const state={passport:{id:"passport:local:0123456789abcdef",displayName:"Secret Name",wallet:"0x12345678",shareName:false,shareWallet:false,shareRegion:true,region:"Global"},
    grant:L.makeGrant({agent:"A",actions:["task-verify","profile-share"],days:7}),
    events:[{type:"passport",at:1},{type:"grant",at:2},{type:"checkin",at:3,detail:"Program"}]};
  const pr=L.permissionReceipt(state.passport,state.grant,state.events);
  assert.ok(pr.campaignMaySee.includes("region: Global") && !JSON.stringify(pr).includes("Secret Name"));
  const r=L.makeTractionReceipt(state,4000);
  assert.ok(!JSON.stringify(r).includes(state.passport.id) && !JSON.stringify(r).includes("0x12345678"));
  assert.deepStrictEqual(L.aggregateReceipts([r,r,{bad:1}]).receipts,1);
  assert.strictEqual(L.aggregateReceipts([r]).checkins,1);
});
t("combined source and referral attribution", () => {
  const ev=[{type:"visit",detail:"src:telegram ref:AP-ABC123"}];
  assert.deepStrictEqual(L.sourceCounts(ev),{telegram:1});
  assert.strictEqual(L.funnel2(ev).referralVisits,1);
  assert.strictEqual(L.validClaimRef("0x"+"a".repeat(64)),"");
  assert.strictEqual(L.funnel([{type:"visit"},{type:"passport"},{type:"passport"}]).completionPct,100);
});

console.log(n + "/" + n + " tests passed");
// PRD v2
assert(L.validEmail(" A@B.co ")&&!L.validEmail("nope"),"email normalize/validate");
var md=L.makeMandate({agent:"A",scopes:["eligibility_check","transfer_assets"],disclosure:["display_name","email"],days:7},1000);
assert(md.scopes.length===1&&md.disclosure.length===1,"mandate controlled scopes/disclosure");
assert(L.policyCheckMandate(md,"transfer_assets",2000).allowed===false,"transfer blocked");
assert(L.policyCheckMandate(md,"eligibility_check",2000).allowed===true,"mandate allowed");
md.revokedAt=3000;assert(L.mandateStatus(md,4000)==="revoked"&&!L.policyCheckMandate(md,"eligibility_check",4000).allowed,"revoke fails closed");
assert(L.programSlug("Member Program!")==="member-program","program slug");
assert(L.organizerMetrics([{name:"P"}],[],[]).terminal3Verified.checkins===0,"verified split honest");
console.log("PRD v2 tests passed");

// v2.6 JarvisAI-ranked: activation, today, templates, verifier, embed, outcomes
(function(){
  var now=Date.now();
  var grant=L.makeGrant({agent:"A",actions:["task-verify"],days:30},now);
  var state={passport:{id:"passport:local:0123456789abcdef"},grant:grant,policyTestedAt:now,events:[{type:"checkin",at:now,detail:"Member Program"}],
    mandates:[L.makeMandate({agent:"A",scopes:["task_verify"],days:7},now),Object.assign(L.makeMandate({agent:"B",scopes:["task_verify"],days:7},now),{revokedAt:now})],
    programs:[{name:"Member Program",slug:"member-program",purpose:"Onboarding",channel:"telegram",days:30,scopes:["task-verify"]},{name:"Research Panel",slug:"research-panel"}]};
  var ap=L.activationPath(state);
  assert.deepStrictEqual([ap.done,ap.next.key],[4,"receipt"],"activation path progress");
  var td=L.todaySummary(state,now);
  assert.strictEqual(td.activeMandates,1,"today active mandates");
  assert.strictEqual(td.nextProgram.name,"Research Panel","today skips 24h duplicate program");
  assert.strictEqual(td.canCheckin,true,"today can checkin");
  var clone=L.cloneProgram(state.programs,"member-program",now);
  assert.strictEqual(clone.name,"Member Program copy","clone name");
  assert.deepStrictEqual(clone.scopes,["task-verify"],"clone keeps template scopes");
  assert.strictEqual(state.programs.length,2,"clone does not mutate original list");
  var pr=L.permissionReceipt(state.passport,grant,state.events,now);
  var v=L.verifyReceipt(pr,now);
  assert(v.valid&&v.kind==="permission"&&v.status==="active","verify permission receipt");
  assert.strictEqual(L.verifyReceipt(Object.assign({},pr,{status:"revoked"}),now).status,"revoked","verify revoked receipt");
  assert.strictEqual(L.verifyReceipt({type:"agent-passport-permission-receipt",passportId:"did:t3n:fake"}).valid,false,"fake DID receipt rejected");
  var tr=L.makeTractionReceipt(state,now);
  assert(L.verifyReceipt(tr,now).valid,"verify traction receipt");
  assert.strictEqual(L.verifyReceipt({type:"nope"}).valid,false,"unknown receipt rejected");
  var oc=L.outcomeSummary([{type:"outcome",detail:"smooth:A"},{type:"outcome",detail:"smooth:B"},{type:"outcome",detail:"blocked:A"},{type:"checkin",detail:"A"}]);
  assert.deepStrictEqual([oc.total,oc.smoothPct,oc.blockedPct],[3,67,33],"outcome aggregate");
  var emb=L.embedSnippet({passports:3,grants:2,checkins:5,campaigns:2},"https://example.com/",now);
  assert(emb.includes("3 passports")&&emb.includes("self-reported")&&!emb.includes("passport:local"),"embed aggregate honest, no identity");
  assert.strictEqual(L.organizerMetrics(state.programs,state.events,[],state.mandates).activeMandates,1,"organizer active mandates real");
  var s=L.sanitizeImport({passport:null,policyTestedAt:123,receiptDownloadedAt:456,events:[{type:"outcome",at:1,detail:"smooth:A"}],programs:state.programs});
  assert.strictEqual(s.policyTestedAt,123,"sanitize policy progress");
  assert.strictEqual(s.events.length,1,"sanitize outcome event");
  assert.strictEqual(s.programs[0].channel,"telegram","sanitize program template channel");
  console.log("v2.6 tests passed");
})();

// v2.7 JarvisAI-ranked: permission summary, explainable policy, outcome card
(function(){
  var now=Date.now();
  var s=L.permissionSummary({who:"Alex",agent:"Program Checker",actions:["eligibility-check","transfer-assets"],days:90},now);
  assert.deepStrictEqual(s.allowed,["Check program eligibility"],"summary excludes transfer-assets");
  assert(s.warnings.some(function(w){return /90 days/.test(w);}),"summary warns long mandate");
  assert.strictEqual(L.permissionSummary({actions:[]}).warnings.length>=1,true,"summary warns empty scope");
  assert(L.TEMPLATES.checker.outcome.includes("Cannot"),"template outcome explains limits");
  var g=L.makeGrant({agent:"A",actions:["task-verify"],days:30},now);
  var ok=L.policyBreakdown(g,"task-verify",now);
  assert(ok.allowed&&ok.checks.every(function(c){return c.pass;}),"policy breakdown all pass");
  var bad=L.policyBreakdown(g,"transfer-assets",now);
  assert(!bad.allowed&&bad.checks.filter(function(c){return !c.pass;}).length===2,"transfer fails scope + never-grantable");
  var rev=L.policyBreakdown(Object.assign({},g,{revoked:true}),"task-verify",now);
  assert(!rev.allowed&&rev.checks[1].pass===false,"revoked breakdown");
  var card=L.outcomeCardText({events:[{type:"passport",at:now},{type:"checkin",at:now,detail:"P"},{type:"outcome",at:now,detail:"smooth:P"}]},"https://example.com/?ref=AP-ABC123");
  assert(card.includes("check-ins")&&card.includes("No reward promised")&&!card.includes("passport:local"),"outcome card aggregate, no identity");
  console.log("v2.7 tests passed");
})();

// v2.8 visual audit: activity next-step routing
(function(){
  assert.deepStrictEqual(L.activityNext("passport"),{view:"mandate",label:"Grant a mandate"});
  assert.strictEqual(L.activityNext("checkin").view,"activity");
  assert.strictEqual(L.activityNext("unknown").label,"Continue");
  console.log("v2.8 tests passed");
})();

// v2.9 visual audit: sequential activation + honest funnel scale
(function(){
  var now=Date.now();
  var ap=L.activationPath({passport:{id:"passport:local:0123456789abcdef"},grant:null,events:[{type:"checkin",at:now,detail:"P"}]});
  assert.deepStrictEqual(ap.steps.map(function(x){return x.status;}),["done","next","locked","recorded","locked"],"activation sequential states");
  assert.strictEqual(L.funnelBar(0,5),0,"funnel zero empty");
  assert.strictEqual(L.funnelBar(1,5),20,"one early user is not a full bar");
  assert.strictEqual(L.funnelBar(1,1),20,"funnel minimum scale 5");
  assert.strictEqual(L.funnelBar(50,10),100,"funnel capped");
  console.log("v2.9 tests passed");
})();

// v3.0 visual audit: unified activation status + funnel rows
(function(){
  var now=Date.now();
  var st=L.activationStatus({passport:{id:"passport:local:0123456789abcdef"},grant:L.makeGrant({agent:"Program Checker",actions:["eligibility-check"],days:30},now),policyTestedAt:now,events:[{type:"checkin",at:now,detail:"P"}]});
  assert.strictEqual(st.headline,"Activation 4 of 5");
  assert.strictEqual(st.detail,"Next: Download anonymous receipt.");
  var rows=L.funnelRows([{type:"visit",at:now},{type:"visit",at:now},{type:"passport",at:now},{type:"checkin",at:now,detail:"P"}]);
  assert.deepStrictEqual(rows.map(function(r){return r.label;}),["Visits","Passports","Mandates","Check-ins"]);
  assert.strictEqual(rows[1].conversionPct,50);
  assert.strictEqual(rows[3].conversionPct,null,"no fake conversion from a zero previous stage");
  console.log("v3.0 tests passed");
})();

// v3.1 visual audit: honest metrics for early samples
(function(){
  var now=Date.now();
  var mc=L.metricConfidence([{type:"passport",at:now},{type:"checkin",at:now,detail:"P"}]);
  assert.strictEqual(mc.early,true); assert.ok(!mc.completion.includes("%"),"no 100% claim on n=1");
  assert.ok(mc.label.includes("Early sample"));
  var many=[]; for(var i=0;i<6;i++)many.push({type:"passport",at:now});
  assert.strictEqual(L.metricConfidence(many).early,false);
  console.log("v3.1 tests passed");
})();

// v3.2 visual audit: mandate readiness
(function(){
  var r=L.mandateReadiness({agent:"",actions:[],days:30});
  assert.strictEqual(r.done,1); assert.strictEqual(r.next,"Name the agent"); assert.strictEqual(r.ready,false);
  r=L.mandateReadiness({agent:"Checker",actions:["transfer-assets"],days:30});
  assert.strictEqual(r.done,2,"transfer-assets never counts as scope");
  r=L.mandateReadiness({agent:"Checker",actions:["task-verify"],days:7});
  assert.strictEqual(r.ready,true); assert.strictEqual(r.next,"Ready to activate");
  console.log("v3.2 tests passed");
})();

// v3.3 visual audit: compact traction empty state
(function(){
  assert.strictEqual(L.tractionEmpty([]),true);
  assert.strictEqual(L.tractionEmpty([{type:"visit",at:Date.now()}]),true,"visits alone are not traction");
  assert.strictEqual(L.tractionEmpty([{type:"checkin",at:Date.now(),detail:"P"}]),false);
  console.log("v3.3 tests passed");
})();

// v3.4 visual audit: reuse last mandate
(function(){
  var now=Date.now(); var m=L.makeMandate({agent:"Checker",scopes:["task_verify"],days:7},now);
  var r=L.reuseMandate({mandates:[m]});
  assert.strictEqual(r.agent,"Checker"); assert.deepStrictEqual(r.actions,["task-verify"]); assert.strictEqual(r.days,7);
  assert.strictEqual(L.reuseMandate({}),null);
  console.log("v3.4 tests passed");
})();

// v3.5 visual audit helpers
assert.strictEqual(L.activationCta("mandate"),"Activate mandate");
assert.strictEqual(L.activationCta("receipt"),"Download receipt");
assert.strictEqual(L.tractionHeadline([{type:"passport",at:Date.now()}]).showKpis,false,"zero check-ins hide KPI theatre");
assert.strictEqual(L.tractionHeadline([{type:"checkin",at:Date.now(),detail:"P"}]).showKpis,true);
console.log("v3.5 visual audit helpers ok");

// v3.7 visual audit: plural stats + recent days
assert.strictEqual(L.statsLine({passports:1,grants:1,checkins:1,campaigns:1}),"1 passport \u00b7 1 mandate \u00b7 1 check-in \u00b7 1 program");
assert.strictEqual(L.statsLine({passports:2,grants:0,checkins:3,campaigns:2}),"2 passports \u00b7 0 mandates \u00b7 3 check-ins \u00b7 2 programs");
(function(){var now=Date.now();var d=L.recentDays([{type:"checkin",at:now},{type:"checkin",at:now-86400000},{type:"visit",at:now}],now);assert.strictEqual(d.length,7);assert.strictEqual(d[6].checkins,1);assert.strictEqual(d[6].today,true);assert.strictEqual(d[5].checkins,1);assert.strictEqual(d[0].checkins,0);})();
console.log("v3.7 tests passed");

// v3.8 visual audit: readable week + no zero revocation row
(function(){var rows=L.funnelRows([{type:"passport",at:Date.now()}]);assert.strictEqual(rows.some(function(r){return r.label==="Revocations";}),false,"zero revocations hidden");
var rows2=L.funnelRows([{type:"revoke",at:Date.now()}]);assert.strictEqual(rows2[rows2.length-1].label,"Revocations");assert.strictEqual(rows2[rows2.length-1].value,1);
var d=L.recentDays([],Date.UTC(2026,11,15,12));assert.ok(d.every(function(x){return x.label.length===2;}));assert.strictEqual(d[6].label,["Su","Mo","Tu","We","Th","Fr","Sa"][new Date(Date.UTC(2026,11,15,12)).getDay()]);})();
console.log("v3.8 tests passed");

// v3.9 visual audit: non-redundant mandate count
assert.strictEqual(L.mandateCountLine(1,1),"1 active mandate");
assert.strictEqual(L.mandateCountLine(2,2),"2 active mandates");
assert.strictEqual(L.mandateCountLine(1,3),"1 of 3 mandates active");
assert.strictEqual(L.mandateCountLine(0,0),"No mandates yet");
console.log("v3.9 tests passed");

// v4.0 eligibility evidence: local pass never claims official eligibility
(function(){var now=Date.now();var st={passport:{id:"passport:local:0123456789abcdef"},grant:L.makeGrant({agent:"Checker",actions:["eligibility-check"],days:30},now),programs:[{name:"Member program",slug:"member-program",purpose:"Onboarding"}],events:[]};
var ev=L.eligibilityEvidence(st,"Member program",now);
assert.strictEqual(ev.verdict,"Ready to check \u2014 not yet eligible");
assert.strictEqual(ev.checks.filter(function(c){return c.status==="pass";}).length,4);
assert.strictEqual(ev.checks.filter(function(c){return c.status==="unknown";}).length,2);
var blocked=L.eligibilityEvidence({events:[]},"Member program",now);
assert.ok(blocked.verdict.indexOf("Blocked")===0);
var dup=L.eligibilityEvidence(Object.assign({},st,{events:[{type:"checkin",at:now,detail:"Member program"}]}),"Member program",now);
assert.strictEqual(dup.checks[4].status,"fail");})();
console.log("v4.0 tests passed");

// v4.1 function rebuild: rules engine, evidence, agent action API, decision receipts
(function(){
  const now=Date.now();
  const rule=L.makeRule({label:"Onboarding complete",field:"onboarding_status",operator:"equals",expected:"completed",required:true});
  const score=L.makeRule({label:"Tasks",field:"tasks",operator:"gte",expected:"3",required:true});
  const program={name:"Member Program",slug:"member-program",rules:[rule,score]};
  assert.strictEqual(L.evaluateEligibility(program,{}).verdict,"unknown","missing evidence unknown");
  assert.strictEqual(L.evaluateEligibility(program,{[rule.id]:{value:"pending",source:"self_report",at:now},[score.id]:{value:"5",source:"url",at:now}}).verdict,"blocked","required fail blocked");
  const evidence={[rule.id]:{value:"Completed",source:"self_report",at:now},[score.id]:{value:"3",source:"file",at:now}};
  assert.strictEqual(L.evaluateEligibility(program,evidence).verdict,"ready","evidence passes locally");
  const state={passport:{id:"passport:local:0123456789abcdef"},grant:L.makeGrant({agent:"A",actions:["eligibility-check"],days:30},now),programs:[program],evidence:{"member-program":evidence},decisions:[],events:[]};
  const ok=L.agentAction(state,"eligibility-check","Member Program",now);
  assert.strictEqual(ok.allowed,true,"agent action allowed when ready");
  assert.strictEqual(L.verifyDecisionReceipt(ok.receipt).valid,true,"decision receipt hash valid");
  assert.strictEqual(L.verifyDecisionReceipt({...ok.receipt,allowed:false}).valid,false,"tampered decision rejected");
  state.decisions.push(ok.receipt);
  const denied=L.agentAction(state,"transfer-assets","Member Program",now);
  assert.strictEqual(denied.allowed,false,"transfer denied by agent API");
  assert.strictEqual(denied.receipt.prevHash,ok.receipt.hash,"decision hash chain");
  state.decisions.push(denied.receipt);
  assert.deepStrictEqual([L.eligibilityFunnel(state).ready,L.eligibilityFunnel(state).denied],[1,1],"eligibility funnel honest");
  const clean=L.sanitizeImport({passport:null,programs:[program],evidence:state.evidence,decisions:state.decisions});
  assert.strictEqual(clean.programs[0].rules.length,2,"sanitize rules");
  assert.strictEqual(clean.decisions.length,2,"sanitize valid decisions");
  console.log("v4.1 function tests passed");
})();
