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
    now = now == null ? Date.now() : now;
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
    return (now == null ? Date.now() : now) < grant.expiresAt && grant.actions.length > 0;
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
      grant: obj.grant && Array.isArray(obj.grant.actions) ? (function(){ var g=makeGrant(obj.grant, Number(obj.grant.createdAt) || Date.now()); g.revoked=!!obj.grant.revoked; if(Number(obj.grant.expiresAt)>0) g.expiresAt=Number(obj.grant.expiresAt); return g; })() : null,
      events: Array.isArray(obj.events) ? obj.events.slice(0, 500).filter(function (e) { return e && ["visit","passport","grant","checkin","revoke"].indexOf(e.type)>=0; }).map(function(e){return {type:e.type,at:Number(e.at)||Date.now(),detail:String(e.detail||"").slice(0,80)};}) : []
    };
  }
  function refCode(id){ var h=passportId(id||""); return "AP-"+h.slice(-6).toUpperCase(); }
  function parseRef(search){ var m=String(search||"").match(/[?&]ref=(AP-[A-Z0-9]{6})/i); return m?m[1].toUpperCase():""; }
  var TEMPLATES={
    checker:{agent:"Claim Checker",actions:["eligibility-check","task-verify"]},
    reminder:{agent:"Claim Reminder",actions:["claim-reminder"]},
    full:{agent:"Community Agent",actions:["eligibility-check","task-verify","claim-reminder","profile-share"]}
  };
  function nextStep(state){
    if(!state||!state.passport) return 1;
    if(!grantActive(state.grant)) return 2;
    return 3;
  }
  function daysLeft(grant,now){ if(!grant) return 0; return Math.max(0,Math.ceil((grant.expiresAt-(now==null?Date.now():now))/86400000)); }
  function duplicateCheckin(events,campaign,now){
    now=now==null?Date.now():now; var c=String(campaign||"").trim().toLowerCase();
    return (events||[]).some(function(e){return e.type==="checkin"&&String(e.detail||"").trim().toLowerCase()===c&&(now-e.at)<86400000;});
  }
  function funnel2(events){
    var f=funnel(events), camps={}, days={}, refs=0;
    (events||[]).forEach(function(e){
      if(e.type==="checkin"){ camps[String(e.detail||"").toLowerCase()]=1; days[new Date(e.at).toISOString().slice(0,10)]=1; }
      if(e.type==="visit"&&/^ref:/.test(e.detail||"")) refs++;
    });
    f.campaigns=Object.keys(camps).length; f.activeDays=Object.keys(days).length; f.referralVisits=refs;
    return f;
  }
  function expiryInfo(grant,now){
    now=now==null?Date.now():now;
    if(!grant) return {level:"none",days:0};
    if(grant.revoked) return {level:"revoked",days:0};
    var days=daysLeft(grant,now);
    if(now>=grant.expiresAt) return {level:"expired",days:0};
    return {level:days<=7?"expiring":"active",days:days};
  }
  function icsEscape(t){return String(t||"").replace(/\\/g,"\\\\").replace(/;/g,"\\;").replace(/,/g,"\\,").replace(/\n/g,"\\n");}
  function icsStamp(ms){return new Date(ms).toISOString().replace(/[-:]/g,"").replace(/\.\d{3}/,"");}
  function icsReminder(grant,passportId){
    if(!grant) return "";
    var start=Math.max(Date.now(),grant.expiresAt-86400000);
    return ["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Agent Passport//EN","BEGIN:VEVENT",
      "UID:agent-passport-"+icsEscape(passportId||"local")+"-"+grant.expiresAt+"@vexorhq.github.io",
      "DTSTAMP:"+icsStamp(Date.now()),"DTSTART:"+icsStamp(start),"DTEND:"+icsStamp(start+1800000),
      "SUMMARY:"+icsEscape("Agent Passport: izin "+grant.agent+" segera kedaluwarsa"),
      "DESCRIPTION:"+icsEscape("Perpanjang atau cabut izin agent di Agent Passport. Tidak ada data pribadi dibagikan."),
      "END:VEVENT","END:VCALENDAR"].join("\r\n")+"\r\n";
  }
  function activation(events){
    var first={},order=["visit","passport","grant","checkin"];
    (events||[]).forEach(function(e){ if(order.indexOf(e.type)>=0&&first[e.type]==null) first[e.type]=e.at; });
    var done=order.filter(function(k){return first[k]!=null;}).length;
    return {stepsDone:done,stepsTotal:4,pct:Math.round(done/4*100),
      minutesToCheckin:(first.visit!=null&&first.checkin!=null)?Math.max(0,Math.round((first.checkin-first.visit)/60000)):null};
  }
  function parseDemo(search){ return /[?&]demo=1(&|$)/.test(String(search||"")); }
  function parseParam(search,key,max){ var m=String(search||"").match(new RegExp("[?&]"+key+"=([^&#]+)")); if(!m) return ""; try{return decodeURIComponent(m[1].replace(/\+/g," ")).replace(/[<>"']/g,"").trim().slice(0,max||60);}catch(e){return "";} }
  function parseCampaign(search){ return parseParam(search,"c",60); }
  function parseSrc(search){ var v=parseParam(search,"src",24).toLowerCase().replace(/[^a-z0-9-]/g,""); return v; }
  function eventLink(origin,path,campaign,ref,src){ var q=[]; if(campaign)q.push("c="+encodeURIComponent(String(campaign).slice(0,60))); if(ref)q.push("ref="+encodeURIComponent(ref)); if(src)q.push("src="+encodeURIComponent(src)); return origin+path+(q.length?"?"+q.join("&"):""); }
  function sourceCounts(events){ var out={}; (events||[]).forEach(function(e){ if(e.type!=="visit")return; var d=String(e.detail||"direct"); var k=d.indexOf("src:")===0?d.slice(4):(d.indexOf("ref:")===0?"referral":d); out[k]=(out[k]||0)+1; }); return out; }
  function proofSummary(events){ var f=funnel2(events); return "Agent Passport — bukti pemakaian lokal (bukan DID resmi Terminal 3): "+f.passports+" passport, "+f.grants+" izin agent, "+f.checkins+" check-in, "+f.campaigns+" campaign, "+f.activeDays+" hari aktif. DID unik resmi dihitung dari kredit Terminal 3 setelah aktivasi. Tidak ada janji reward."; }
  var api = { expiryInfo:expiryInfo, icsReminder:icsReminder, activation:activation, parseDemo:parseDemo, parseCampaign:parseCampaign, parseSrc:parseSrc, eventLink:eventLink, sourceCounts:sourceCounts, proofSummary:proofSummary, passportId: passportId, isPublicWallet: isPublicWallet, makeGrant: makeGrant, grantActive: grantActive, disclosure: disclosure, funnel: funnel, funnel2:funnel2, sanitizeImport: sanitizeImport, refCode:refCode, parseRef:parseRef, TEMPLATES:TEMPLATES, nextStep:nextStep, daysLeft:daysLeft, duplicateCheckin:duplicateCheckin };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.PassportLogic = api;
})(typeof window !== "undefined" ? window : globalThis);
