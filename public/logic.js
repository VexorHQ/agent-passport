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
    if (/^(0x)?[0-9a-fA-F]{64}$/.test(w)) return false; // private-key-shaped, never a public address
    if (w.split(/\s+/).length >= 12) return false; // looks like a seed phrase
    return w.length >= 8 && w.length <= 80 && !/[\s@]/.test(w) && w.indexOf("://")<0;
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
  function disclosure(passport, grant) {
    if (!passport) return { shared: [], never: ["email", "seed phrase", "private key", "password", "government ID"] };
    var shared = ["passport id"];
    if (grant && !grantAllows(grant, "profile-share")) return { shared: shared, never: ["email", "seed phrase", "private key", "password", "government ID", "profile fields (profile-share not granted)"] };
    if (passport.shareName && passport.displayName) shared.push("display name");
    if (passport.shareWallet && passport.wallet) shared.push("public wallet");
    if (passport.shareRegion) shared.push(passport.region ? "region: "+String(passport.region).slice(0,40) : "region");
    return { shared: shared, never: ["email", "seed phrase", "private key", "password", "government ID"] };
  }
  function funnel(events) {
    var f = { visits: 0, passports: 0, grants: 0, checkins: 0, revokes: 0, claims: 0 };
    (events || []).forEach(function (e) {
      if (e.type === "visit") f.visits++;
      else if (e.type === "passport") f.passports++;
      else if (e.type === "grant") f.grants++;
      else if (e.type === "checkin") f.checkins++;
      else if (e.type === "revoke") f.revokes++;
      else if (e.type === "claim") f.claims++;
    });
    f.completionPct = f.visits ? Math.min(100, Math.round((f.passports / f.visits) * 100)) : 0;
    f.returnPct = f.passports ? Math.min(100, Math.round((f.checkins / f.passports) * 100)) : 0;
    return f;
  }
  function sanitizeImport(obj) {
    if (!obj || typeof obj !== "object") return null;
    var p = obj.passport;
    if (p && (typeof p.id !== "string" || !/^passport:local:[0-9a-f]{16}$/.test(p.id) || !isPublicWallet(p.wallet || ""))) return null; // reject imported fake did:t3n claims
    return {
      passport: p ? {
        id: p.id.slice(0, 80),
        displayName: String(p.displayName || "").slice(0, 40),
        wallet: String(p.wallet || "").slice(0, 80),
        shareName: !!p.shareName, shareWallet: !!p.shareWallet, shareRegion: !!p.shareRegion, region: String(p.region||"").replace(/[<>"']/g,"").slice(0,40),
        createdAt: Number(p.createdAt) || Date.now()
      } : null,
      grant: obj.grant && Array.isArray(obj.grant.actions) ? (function(){ var g=makeGrant(obj.grant, Number(obj.grant.createdAt) || Date.now()); g.revoked=!!obj.grant.revoked; if(Number(obj.grant.expiresAt)>0) g.expiresAt=Number(obj.grant.expiresAt); return g; })() : null,
      events: Array.isArray(obj.events) ? obj.events.slice(0, 500).filter(function (e) { return e && ["visit","passport","grant","checkin","revoke","claim","outcome","policy"].indexOf(e.type)>=0; }).map(function(e){return {type:e.type,at:Number(e.at)||Date.now(),detail:String(e.detail||"").slice(0,80)};}) : [],
      account: obj.account&&validEmail(obj.account.email)?{name:String(obj.account.name||'').slice(0,40),email:normalizeEmail(obj.account.email),createdAt:Number(obj.account.createdAt)||null,verifiedAt:Number(obj.account.verifiedAt)||null}:null, mandates: Array.isArray(obj.mandates)?obj.mandates.slice(0,50).filter(function(m){return m&&Array.isArray(m.scopes);}).map(function(m){var x=makeMandate(m,Number(m.createdAt)||Date.now());x.id=String(m.id||x.id).slice(0,40);x.expiresAt=Number(m.expiresAt)||x.expiresAt;x.revokedAt=m.revokedAt?Number(m.revokedAt):null;return x;}):[], programs: Array.isArray(obj.programs)?obj.programs.slice(0,50).map(function(pr){return{name:String((pr&&pr.name)||"").slice(0,60),slug:programSlug(pr&&pr.name),purpose:String((pr&&pr.purpose)||"").slice(0,160),createdAt:Number(pr&&pr.createdAt)||Date.now(),channel:String((pr&&pr.channel)||"event").slice(0,24),days:[7,30,90].indexOf(Number(pr&&pr.days))>=0?Number(pr.days):30,scopes:Array.isArray(pr&&pr.scopes)?pr.scopes.filter(function(x){return ["eligibility-check","task-verify","claim-reminder","profile-share"].indexOf(x)>=0;}):[],rules:sanitizeRules(pr&&pr.rules)};}).filter(function(pr){return pr.name;}):[], evidence:sanitizeEvidence(obj.evidence), decisions:sanitizeDecisions(obj.decisions), policyTestedAt:Number(obj.policyTestedAt)||null, receiptDownloadedAt:Number(obj.receiptDownloadedAt)||null, claimRefs: Array.isArray(obj.claimRefs) ? obj.claimRefs.slice(0, 50).map(function(r){return {ref:validClaimRef(r&&r.ref),campaign:String((r&&r.campaign)||"").slice(0,60),at:Number(r&&r.at)||Date.now()};}).filter(function(r){return !!r.ref;}) : []
    };
  }
  function validClaimRef(ref){
    ref=String(ref||"").trim().slice(0,200);
    if(!ref || /\s/.test(ref) || /^http:\/\//i.test(ref) || /^(0x)?[0-9a-fA-F]{64}$/.test(ref)) return "";
    if(/^https:\/\/[A-Za-z0-9.-]+\.[A-Za-z]{2,}(\/\S*)?$/.test(ref)) return ref;
    if(/^[A-Za-z0-9][A-Za-z0-9._:\/-]{7,}$/.test(ref) && !/^(seed|mnemonic|private)/i.test(ref)) return ref;
    return "";
  }
  function refCode(id){ var h=passportId(id||""); return "AP-"+h.slice(-6).toUpperCase(); }
  function parseRef(search){ var m=String(search||"").match(/[?&]ref=(AP-[A-Z0-9]{6})/i); return m?m[1].toUpperCase():""; }
  var ACTION_LABELS={"eligibility-check":"Check program eligibility","task-verify":"Verify completed tasks","claim-reminder":"Send claim and deadline reminders","profile-share":"Share only selected profile fields","transfer-assets":"Transfer assets"};
  var TEMPLATES={
    checker:{agent:"Program Checker",actions:["eligibility-check","task-verify"],outcome:"Checks eligibility and verifies tasks. Cannot share profile fields, send reminders, or move assets."},
    reminder:{agent:"Deadline Reminder",actions:["claim-reminder"],outcome:"Sends deadline reminders only. Cannot check in, verify tasks, share profile fields, or move assets."},
    full:{agent:"Community Agent",actions:["eligibility-check","task-verify","claim-reminder","profile-share"],outcome:"Broadest mandate here: checks, verifies, reminds, and shares only the fields you selected. Still cannot move assets."}
  };
  function permissionSummary(input,now){
    input=input||{}; var actions=(input.actions||[]).filter(function(a){return ACTION_LABELS[a]&&a!=="transfer-assets";});
    var days=[7,30,90].indexOf(input.days)>=0?input.days:30;
    var warnings=[];
    if(!actions.length)warnings.push("No action selected — this mandate would authorize nothing.");
    if(actions.indexOf("profile-share")>=0)warnings.push("Profile sharing is on: programs may see the fields selected on your passport.");
    if(actions.length>=4)warnings.push("Broad mandate: all four actions are granted. Narrow it if the agent needs less.");
    if(days>=90)warnings.push("Long mandate: 90 days. Shorter is safer; you can renew.");
    return {who:String(input.who||"You").slice(0,40),agent:String(input.agent||"Agent").slice(0,40)||"Agent",
      allowed:actions.map(function(a){return ACTION_LABELS[a];}),actions:actions,days:days,
      expiresAt:new Date((now==null?Date.now():now)+days*86400000).toISOString().slice(0,10),
      never:["Transfer assets","Read email","Use seed phrase, private key, password, or government ID"],warnings:warnings};
  }
  function mandateReadiness(input){
    input=input||{}; var actions=(input.actions||[]).filter(function(a){return ACTION_LABELS[a]&&a!=="transfer-assets";});
    var steps=[
      {label:"Name the agent",done:!!String(input.agent||"").trim()},
      {label:"Select allowed actions",done:actions.length>0},
      {label:"Choose an expiry",done:[7,30,90].indexOf(input.days)>=0}
    ];
    var done=steps.filter(function(x){return x.done;}).length;
    var missing=steps.filter(function(x){return !x.done;})[0];
    return {steps:steps,done:done,total:3,ready:done===3,next:missing?missing.label:"Ready to activate"};
  }
  function policyBreakdown(grant,action,now){
    now=now==null?Date.now():now;
    var checks=[
      {label:"Mandate exists",pass:!!grant,detail:grant?"Agent: "+grant.agent:"No mandate has been activated."},
      {label:"Not revoked",pass:!!grant&&!grant.revoked,detail:grant&&grant.revoked?"Revoked by the passport holder.":"Revocation would stop this immediately."},
      {label:"Not expired",pass:!!grant&&now<grant.expiresAt,detail:grant?"Expires "+new Date(grant.expiresAt).toISOString().slice(0,10)+".":"—"},
      {label:"Action inside scope",pass:!!grant&&grant.actions.indexOf(action)>=0,detail:(ACTION_LABELS[action]||action)+(grant&&grant.actions.indexOf(action)>=0?" is granted.":" is not granted.")},
      {label:"Never grantable here",pass:action!=="transfer-assets",detail:action==="transfer-assets"?"Asset transfers are outside this system by design.":"This action is not an asset transfer."}
    ];
    var r=policyCheck(grant,action,now);
    return {allowed:r.allowed,reason:r.reason,action:action,actionLabel:ACTION_LABELS[action]||action,checks:checks,
      note:"Simulation of the local mandate rules. Browser-side checks are not enforceable authorization; Terminal 3 activation moves enforcement server-side."};
  }
  function outcomeCardText(state,url){
    state=state||{}; var f=funnel2(state.events||[]); var oc=outcomeSummary(state.events||[]);
    var lines=["Agent Passport — delegated authorization, proven by repeat use.",
      f.passports+" passport · "+f.grants+" mandates · "+f.checkins+" check-ins · "+f.campaigns+" programs · "+f.activeDays+" active days"];
    if(oc.total)lines.push("Participant outcomes: "+oc.smoothPct+"% smooth, "+oc.frictionPct+"% friction, "+oc.blockedPct+"% blocked (aggregate only).");
    lines.push("Scoped, expiring, revocable mandates. No private data handed over. No reward promised.");
    lines.push("Self-reported local evidence until Terminal 3 activation.");
    if(url)lines.push(String(url));
    return lines.join("\n");
  }
  function nextStep(state){
    if(!state||!state.passport) return 1;
    if(!grantActive(state.grant)) return 2;
    return 3;
  }
  function daysLeft(grant,now){ if(!grant) return 0; return Math.max(0,Math.ceil((grant.expiresAt-(now==null?Date.now():now))/86400000)); }
  function duplicateCheckin(events,campaign,now){
    now=now==null?Date.now():now; var c=String(campaign||"").trim().toLowerCase();
    return (events||[]).some(function(e){return e.type==="checkin"&&String(e.detail||"").trim().toLowerCase()===c&&(now-e.at)>=0&&(now-e.at)<86400000;});
  }
  function funnel2(events){
    var f=funnel(events), camps={}, days={}, refs=0;
    (events||[]).forEach(function(e){
      if(e.type==="checkin"){ camps[String(e.detail||"").toLowerCase()]=1; days[new Date(e.at).toISOString().slice(0,10)]=1; }
      if(e.type==="visit"&&/(^| )ref:/.test(e.detail||"")) refs++;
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
      "SUMMARY:"+icsEscape("Agent Passport: permission for "+grant.agent+" expires soon"),
      "DESCRIPTION:"+icsEscape("Renew or revoke this agent mandate in Agent Passport. No private data is shared by this reminder."),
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
  function sourceCounts(events){ var out={}; (events||[]).forEach(function(e){ if(e.type!=="visit")return; var d=String(e.detail||"direct"); var m=d.match(/(^| )src:([^ ]+)/); var k=m?m[2]:(/(^| )ref:/.test(d)?"referral":d); out[k]=(out[k]||0)+1; }); return out; }
  function proofSummary(events){ var f=funnel2(events); return "Agent Passport local usage evidence (not an official Terminal 3 DID count): "+f.passports+" passport, "+f.grants+" agent mandates, "+f.checkins+" check-ins, "+f.campaigns+" programs, "+f.activeDays+" active days, "+f.claims+" claim receipts. Official unique DIDs are counted from Terminal 3 credits after activation. No reward is promised."; }

  function policyCheck(grant,action,now){
    if(!grant) return {allowed:false,reason:"No agent mandate exists yet."};
    if(grant.revoked) return {allowed:false,reason:"This mandate has been revoked."};
    if((now==null?Date.now():now)>=grant.expiresAt) return {allowed:false,reason:"This mandate has expired."};
    if(grant.actions.indexOf(action)<0) return {allowed:false,reason:"Action is outside the granted scope: "+action+"."};
    return {allowed:true,reason:"Allowed by an active, scoped mandate until "+new Date(grant.expiresAt).toISOString().slice(0,10)+"."};
  }
  function permissionReceipt(passport,grant,events,now){
    var d=disclosure(passport,grant);
    return {type:"agent-passport-permission-receipt",version:1,generatedAt:new Date(now==null?Date.now():now).toISOString(),
      passportId:passport?passport.id:null,mode:"local-until-terminal3-activation",
      agent:grant?grant.agent:null,actions:grant?grant.actions:[],expiresAt:grant?new Date(grant.expiresAt).toISOString():null,
      status:grant?(grant.revoked?"revoked":(grantActive(grant,now)?"active":"expired")):"none",
      campaignMaySee:d.shared,neverShared:d.never,checkins:funnel2(events).checkins,
      note:"A human-readable mandate record. It is not a credential, signature, or official did:t3n until Terminal 3 activation."};
  }
  function makeTractionReceipt(state,now){
    state=state||{}; var f=funnel2(state.events||[]);
    var seed=(state.passport?state.passport.id:"anonymous")+"|"+f.checkins+"|"+f.campaigns;
    return {type:"agent-passport-traction-receipt",version:1,receiptId:"receipt:"+passportId(seed).slice(-16),
      generatedAt:new Date(now==null?Date.now():now).toISOString(),mode:"self-reported-local",
      passports:f.passports,grants:f.grants,checkins:f.checkins,campaigns:f.campaigns,activeDays:f.activeDays,claims:f.claims,
      note:"Anonymous aggregate only: no name, wallet, email, or passport ID. Self-reported until verified through Terminal 3 credits across unique DIDs."};
  }
  function sanitizeReceipt(obj){
    if(!obj||obj.type!=="agent-passport-traction-receipt"||!/^receipt:[0-9a-f]{16}$/.test(String(obj.receiptId||""))) return null;
    function n(v){ return Math.max(0,Math.min(100000,Math.floor(Number(v)||0))); }
    return {type:obj.type,version:1,receiptId:obj.receiptId,generatedAt:String(obj.generatedAt||"").slice(0,40),mode:"self-reported-local",
      passports:n(obj.passports),grants:n(obj.grants),checkins:n(obj.checkins),campaigns:n(obj.campaigns),activeDays:n(obj.activeDays),claims:n(obj.claims)};
  }
  function aggregateReceipts(list){
    var seen={},out={receipts:0,passports:0,grants:0,checkins:0,campaigns:0,activeDays:0,claims:0};
    (list||[]).forEach(function(r){ var c=sanitizeReceipt(r); if(!c||seen[c.receiptId])return; seen[c.receiptId]=1; out.receipts++;
      ["passports","grants","checkins","campaigns","activeDays","claims"].forEach(function(k){out[k]+=c[k];}); });
    return out;
  }
  function grantAllows(grant,action,now){ return grantActive(grant,now)&&grant.actions.indexOf(action)>=0; }
  function shareText(kind,lang,url,campaign){
    var c=String(campaign||"").slice(0,60), u=String(url||"");
    if(kind==="x") return "Agent Passport is a delegated authorization layer for AI agents: scoped mandates, selective disclosure, expiry, revocation, and auditable usage receipts — without handing over email or private data. Built on @terminal3io. No reward promised. "+u;
    if(kind==="event") return "Join "+(c||"this program")+" with Agent Passport: create a reusable passport, grant an agent a narrow mandate, preview what the organizer may see, then check in. Permission expires and can be revoked. No reward is promised. "+u;
    return "Agent Passport gives people a clear way to authorize AI agents: a reusable passport, scoped and expiring mandates, selective disclosure, one-tap revocation, and evidence of repeat use. No email or private data is handed to programs. No airdrop or reward is promised. Try it: "+u;
  }
  function checkinStreak(events,now){
    var days={}; (events||[]).forEach(function(e){ if(e.type==="checkin") days[new Date(e.at).toISOString().slice(0,10)]=1; });
    var d=new Date(now==null?Date.now():now); d.setUTCHours(0,0,0,0);
    if(!days[d.toISOString().slice(0,10)]) d.setUTCDate(d.getUTCDate()-1);
    var streak=0; while(days[d.toISOString().slice(0,10)]){ streak++; d.setUTCDate(d.getUTCDate()-1); }
    return streak;
  }
  function csvCell(v){ v=String(v==null?"":v); return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v; }
  function tractionReport(events,now){
    var f=funnel2(events), act=activation(events), times=(events||[]).map(function(e){return e.at;}).filter(function(t){return t>0;});
    return { generatedAt:new Date(now==null?Date.now():now).toISOString(),
      from:times.length?new Date(Math.min.apply(null,times)).toISOString():"",
      to:times.length?new Date(Math.max.apply(null,times)).toISOString():"",
      counts:f, activation:act, sources:sourceCounts(events),
      scope:"local device only; official unique DIDs come from Terminal 3 credits after activation" };
  }
  function tractionCsv(events,now){
    var r=tractionReport(events,now), f=r.counts;
    var rows=[["metric","value","definition"],
      ["generated_at",r.generatedAt,"export time"],["date_from",r.from,"first local event"],["date_to",r.to,"last local event"],
      ["visits",f.visits,"browser sessions on this device"],["passports",f.passports,"passports created on this device"],
      ["grants",f.grants,"agent grants activated"],["checkins",f.checkins,"campaign check-ins (24h duplicate blocked)"],
      ["revokes",f.revokes,"grants revoked"],["claim_receipts",f.claims,"user-submitted public claim refs, unverified until Terminal 3 activation"],["campaigns",f.campaigns,"distinct campaign names checked in"],
      ["active_days",f.activeDays,"distinct UTC days with a check-in"],["referral_visits",f.referralVisits,"visits via ?ref= invite code"],
      ["completion_pct",f.completionPct,"passports / visits x100"],["return_pct",f.returnPct,"checkins / passports x100"],
      ["activation_pct",r.activation.pct,"visit-passport-grant-checkin steps completed /4 x100"],
      ["minutes_to_first_checkin",r.activation.minutesToCheckin==null?"":r.activation.minutesToCheckin,"first visit to first check-in"],
      ["sources",Object.keys(r.sources).map(function(k){return k+"="+r.sources[k];}).join("; "),"visit source attribution"],
      ["scope",r.scope,"honesty boundary; never report as official DID count"]];
    return rows.map(function(row){return row.map(csvCell).join(",");}).join("\n")+"\n";
  }
  function referralView(events){
    var f=funnel2(events);
    return { referralVisits:f.referralVisits, passports:f.passports, grants:f.grants, checkins:f.checkins,
      note:"Local device only: referral visits and completions cannot be linked across devices until Terminal 3 activation." };
  }
  function launchKit(name,link,lang){
    var c=String(name||"Agent Passport program").slice(0,60), u=String(link||"");
    return ["# "+c+" — Agent Passport launch kit","","## Announcement (Telegram / WhatsApp / Discord)",shareText("event","en",u,c),"","## X post",shareText("x","en",u),"","## Organizer checklist",
      "1. Open the program link yourself and complete passport + mandate + check-in.",
      "2. Share one channel at a time so source attribution stays clean.",
      "3. Ask participants to reuse the same passport at the next session; repeat use is the signal.",
      "4. Collect anonymous traction receipts and report actual counts only.",
      "5. Never ask for seed phrases, private keys, passwords, or government ID.",
      "6. State clearly that no reward or eligibility is promised.","","Link: "+u,""].join("\n");
  }
  function shareUrls(text,url){
    var clean=String(text||"").split(String(url||"")).join("").trim();
    var t=encodeURIComponent(clean), u=encodeURIComponent(String(url||""));
    return {
      telegram:"https://t.me/share/url?url="+u+"&text="+t,
      whatsapp:"https://wa.me/?text="+encodeURIComponent(String(text||"")),
      x:"https://twitter.com/intent/tweet?text="+encodeURIComponent(String(text||""))
    };
  }

  var SCOPES=["eligibility_check","program_checkin","basic_profile_share","deadline_reminder","task_verify"];
  function normalizeEmail(e){return String(e||"").trim().toLowerCase().slice(0,120);}
  function validEmail(e){e=normalizeEmail(e);return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);}
  function makeMandate(input,now){now=now==null?Date.now():now;var days=[1,7,30,90].indexOf(Number(input.days))>=0?Number(input.days):30;
    var scopes=(input.scopes||[]).filter(function(x){return SCOPES.indexOf(x)>=0;});
    return {id:"mandate:"+passportId(String(input.agent||"")+now+Math.random()).slice(-12),agent:String(input.agent||"Agent").slice(0,40),
    program:String(input.program||"").slice(0,60),scopes:scopes,disclosure:(input.disclosure||[]).filter(function(x){return ["display_name","handle","region","avatar"].indexOf(x)>=0;}),
    createdAt:now,expiresAt:now+days*86400000,revokedAt:null};}
  function mandateStatus(m,now){if(!m)return "none";if(m.revokedAt)return "revoked";return (now==null?Date.now():now)>=m.expiresAt?"expired":"active";}
  function policyCheckMandate(m,action,now){
    if(action==="transfer_assets"||action==="transfer-assets")return{allowed:false,reason:"Asset transfer is never grantable in this MVP."};
    if(!m)return{allowed:false,reason:"No mandate exists yet."};
    var st=mandateStatus(m,now); if(st!=="active")return{allowed:false,reason:"Mandate is "+st+"."};
    if(m.scopes.indexOf(action)<0)return{allowed:false,reason:"Action is outside the granted scope: "+action+"."};
    return{allowed:true,reason:"Allowed by an active scoped mandate until "+new Date(m.expiresAt).toISOString().slice(0,10)+"."};}
  function disclosureFor(passport,m){
    var shared=["passport id"]; if(m&&mandateStatus(m)==="active"&&m.scopes.indexOf("basic_profile_share")>=0){
      if(m.disclosure.indexOf("display_name")>=0&&passport&&passport.displayName)shared.push("display name");
      if(m.disclosure.indexOf("region")>=0&&passport&&passport.region)shared.push("region: "+String(passport.region).slice(0,40));
      if(m.disclosure.indexOf("handle")>=0)shared.push("handle");}
    return{shared:shared,notShared:["email","wallet history","precise location"],never:["seed phrase","private key","password","government ID"]};}
  function programSlug(name){return String(name||"program").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,48)||"program";}
  function organizerMetrics(programs,events,receipts,mandates){
    var agg=aggregateReceipts(receipts||[]);var f=funnel2(events||[]);
    return{programs:(programs||[]).length,uniquePassports:f.passports,activeMandates:(mandates||[]).filter(function(m){return mandateStatus(m)==="active";}).length,checkins:f.checkins,repeatCheckins:Math.max(0,f.checkins-f.campaigns),
    receipts:agg.receipts,selfReported:agg,terminal3Verified:{passports:0,mandates:0,checkins:0},label:(agg.passports>=3?"traction":"early validation")};}

  function funnelBar(value,scale){
    value=Math.max(0,Number(value)||0); scale=Math.max(5,Number(scale)||0);
    if(!value)return 0;
    return Math.min(100,Math.max(4,Math.round(value/scale*100)));
  }
  function activationPath(state){
    state=state||{}; var ev=state.events||[];
    var steps=[
      {key:"passport",label:"Create passport",done:!!state.passport,view:"passport"},
      {key:"mandate",label:"Activate a narrow mandate",done:grantActive(state.grant),view:"mandate"},
      {key:"policy",label:"Test the policy boundary",done:!!state.policyTestedAt,view:"mandate"},
      {key:"checkin",label:"First program check-in",done:ev.some(function(e){return e.type==="checkin";}),view:"activity"},
      {key:"receipt",label:"Download anonymous receipt",done:!!state.receiptDownloadedAt,view:"activity"}];
    var done=steps.filter(function(x){return x.done;}).length;
    var next=steps.filter(function(x){return !x.done;})[0]||null;
    var blocked=false;
    steps.forEach(function(x){
      if(x.done&&!blocked)x.status="done";
      else if(!x.done&&!blocked){x.status="next";blocked=true;}
      else x.status=x.done?"recorded":"locked";
    });
    return {steps:steps,done:done,total:steps.length,pct:Math.round(done/steps.length*100),next:next};
  }
  function activationCta(key){
    return {passport:"Create passport",mandate:"Activate mandate",policy:"Test policy",checkin:"Check in",receipt:"Download receipt"}[key]||"Continue";
  }
  function tractionHeadline(events){
    var f=funnel2(events||[]);
    return {showKpis:f.checkins>0,checkins:f.checkins,activeDays:f.activeDays,
      note:f.checkins>0?"Repeat use on this device.":"No repeat use yet — check in to a program to start the signal."};
  }
  function activationStatus(state){
    var ap=activationPath(state||{});
    if(!ap.next)return {done:ap.done,total:ap.total,next:null,headline:"Activation complete",detail:"Repeat check-ins are the traction signal now."};
    return {done:ap.done,total:ap.total,next:ap.next,headline:"Activation "+ap.done+" of "+ap.total,detail:"Next: "+ap.next.label+"."};
  }
  function metricConfidence(events){
    var f=funnel2(events||[]), n=f.passports;
    return {sample:n,early:n<5,label:n<5?"Early sample — counts, not rates":n<20?"Building sample":"Established sample",
      completion:n<5?String(f.checkins):f.completionPct+"%",
      returnRate:n<5?String(f.activeDays):f.returnPct+"%"};
  }
  function funnelRows(events){
    var f=funnel2(events||[]), rows=[["Visits",f.visits],["Passports",f.passports],["Mandates",f.grants],["Check-ins",f.checkins]]; if(f.revokes>0)rows.push(["Revocations",f.revokes]);
    return rows.map(function(r,i){var prev=i?rows[i-1][1]:r[1];return {label:r[0],value:r[1],conversionPct:i?(prev?Math.min(100,Math.round(r[1]/prev*100)):null):100};});
  }
  function todaySummary(state,now){
    state=state||{}; now=now==null?Date.now():now;
    var ms=state.mandates||[];
    var active=ms.filter(function(m){return mandateStatus(m,now)==="active";});
    var expiring=active.slice().sort(function(a,b){return a.expiresAt-b.expiresAt;})[0]||null;
    var camps={}; (state.events||[]).forEach(function(e){if(e.type==="checkin")camps[String(e.detail||"")]=e.at;});
    var programs=(state.programs||[]).map(function(pr){return {name:pr.name,eligible:!duplicateCheckin(state.events,pr.name,now),lastCheckin:camps[pr.name]||null};});
    var nextProgram=programs.filter(function(x){return x.eligible;})[0]||null;
    return {activeMandates:active.length,totalMandates:ms.length,
      soonestExpiry:expiring?{agent:expiring.agent,expiresAt:expiring.expiresAt,days:Math.max(0,Math.ceil((expiring.expiresAt-now)/86400000))}:null,
      programs:programs,nextProgram:nextProgram,
      canCheckin:!!(state.passport&&grantActive(state.grant,now)&&(grantAllows(state.grant,"eligibility-check",now)||grantAllows(state.grant,"task-verify",now)))};
  }
  function cloneProgram(programs,slug,now){
    var src=(programs||[]).filter(function(pr){return pr.slug===slug;})[0]; if(!src)return null;
    var base=src.name+" copy", name=base, i=2;
    while((programs||[]).some(function(pr){return pr.slug===programSlug(name);})){name=base+" "+i;i++;}
    return {name:name.slice(0,60),slug:programSlug(name),purpose:src.purpose||"",channel:src.channel||"event",days:src.days||30,scopes:(src.scopes||[]).slice(),rules:sanitizeRules(src.rules),createdAt:now==null?Date.now():now,clonedFrom:src.slug};
  }
  function verifyReceipt(obj,now){
    if(!obj||typeof obj!=="object")return {valid:false,reason:"Not a receipt object."};
    if(obj.type==="agent-passport-decision-receipt")return verifyDecisionReceipt(obj);
    if(obj.type==="agent-passport-traction-receipt"){
      var c=sanitizeReceipt(obj); if(!c)return {valid:false,reason:"Traction receipt failed structural checks."};
      return {valid:true,kind:"traction",mode:"self-reported-local",summary:c.receipts===undefined?c.passports+" passports · "+c.grants+" mandates · "+c.checkins+" check-ins · "+c.campaigns+" programs":"",counts:c,
        warning:"Anonymous aggregate, self-reported. Not an official Terminal 3 DID count."};
    }
    if(obj.type==="agent-passport-permission-receipt"){
      if(!/^passport:local:[0-9a-f]{16}$/.test(String(obj.passportId||"")))return {valid:false,reason:"Permission receipt has no valid local passport ID (official did:t3n is not claimed here)."};
      var actions=(obj.actions||[]).filter(function(a){return ["eligibility-check","task-verify","claim-reminder","profile-share"].indexOf(a)>=0;});
      var exp=Date.parse(obj.expiresAt||"");
      var status=obj.status==="revoked"?"revoked":(exp&&(now==null?Date.now():now)>=exp?"expired":String(obj.status||"unknown"));
      return {valid:true,kind:"permission",mode:"local-until-terminal3-activation",status:status,agent:String(obj.agent||"").slice(0,40),actions:actions,
        expiresAt:obj.expiresAt||null,maySee:Array.isArray(obj.campaignMaySee)?obj.campaignMaySee.slice(0,8):[],neverShared:Array.isArray(obj.neverShared)?obj.neverShared.slice(0,8):[],
        warning:"Human-readable mandate record. Not a credential, signature, or official did:t3n."};
    }
    return {valid:false,reason:"Unknown receipt type."};
  }
  function outcomeSummary(events){
    var out={smooth:0,friction:0,blocked:0,total:0};
    (events||[]).forEach(function(e){if(e.type!=="outcome")return;var k=String(e.detail||"").split(":")[0];if(out[k]!=null){out[k]++;out.total++;}});
    ["smooth","friction","blocked"].forEach(function(k){out[k+"Pct"]=out.total?Math.round(out[k]/out.total*100):0;});
    return out;
  }
  function embedSnippet(agg,url,now){
    agg=agg||{}; var u=String(url||"").replace(/"/g,"");
    var line=(agg.passports||0)+" passports · "+(agg.grants||0)+" mandates · "+(agg.checkins||0)+" check-ins · "+(agg.campaigns||0)+" programs";
    return '<div style="font-family:system-ui;border:1px solid #b9c4bc;border-top:4px solid #315c52;padding:14px 16px;max-width:420px">'
      +'<b>Agent Passport traction</b><br>'+line
      +'<br><small>Anonymous aggregate · self-reported local evidence · '+new Date(now==null?Date.now():now).toISOString().slice(0,10)+' · no reward promised</small>'
      +(u?'<br><a href="'+u+'">Open Agent Passport</a>':"")+'</div>';
  }
  function activityNext(type){
    var map={passport:{view:"mandate",label:"Grant a mandate"},grant:{view:"activity",label:"Use it in a program"},mandate:{view:"activity",label:"Use it in a program"},checkin:{view:"activity",label:"Check in again"},claim:{view:"activity",label:"Add evidence"},outcome:{view:"activity",label:"Share outcome"},visit:{view:"passport",label:"Open passport"},referral:{view:"activity",label:"Invite again"},receipt:{view:"activity",label:"Verify a receipt"}};
    return map[String(type||"")]||{view:"activity",label:"Continue"};
  }
  function reuseMandate(state){
    state=state||{}; var ms=state.mandates||[]; var m=ms[ms.length-1]||null;
    var rev={"eligibility_check":"eligibility-check","task_verify":"task-verify","deadline_reminder":"claim-reminder","basic_profile_share":"profile-share"};
    if(m){var days=m.createdAt&&m.expiresAt?Math.round((m.expiresAt-m.createdAt)/86400000):30;
      return {agent:String(m.agent||"").slice(0,40),actions:(m.scopes||[]).map(function(s){return rev[s]||s;}).filter(function(a){return ["eligibility-check","task-verify","claim-reminder","profile-share"].indexOf(a)>=0;}),days:[7,30,90].indexOf(days)>=0?days:30};}
    if(state.grant)return {agent:String(state.grant.agent||"").slice(0,40),actions:(state.grant.actions||[]).slice(),days:30};
    return null;
  }
  function mandateCountLine(active,total){ active=active||0; total=total||0; if(total===0)return "No mandates yet"; if(active===total)return active+" active mandate"+(active===1?"":"s"); return active+" of "+total+" mandates active"; }
  function tractionEmpty(events){var f=funnel2(events||[]);return f.passports===0&&f.grants===0&&f.checkins===0;}
  function plural(n,one,many){ return n+" "+(n===1?one:many); }
  function statsLine(f){ f=f||{}; return plural(f.passports||0,"passport","passports")+" \u00b7 "+plural(f.grants||0,"mandate","mandates")+" \u00b7 "+plural(f.checkins||0,"check-in","check-ins")+" \u00b7 "+plural(f.campaigns||0,"program","programs"); }
  function recentDays(events,now){ now=now||Date.now(); var days=[]; for(var i=6;i>=0;i--){ var d=new Date(now-i*86400000); var key=d.getFullYear()+"-"+d.getMonth()+"-"+d.getDate(); var n=(events||[]).filter(function(e){ if(e.type!=="checkin")return false; var t=new Date(e.at); return t.getFullYear()+"-"+t.getMonth()+"-"+t.getDate()===key; }).length; days.push({label:["Su","Mo","Tu","We","Th","Fr","Sa"][d.getDay()],checkins:n,today:i===0}); } return days; }

  function sanitizeRules(rules){
    return (Array.isArray(rules)?rules:[]).slice(0,20).map(function(r,i){
      r=r||{}; var op=["equals","includes","gte","exists"].indexOf(r.operator)>=0?r.operator:"exists";
      var field=String(r.field||"").toLowerCase().replace(/[^a-z0-9_-]/g,"").slice(0,40);
      return {id:String(r.id||("rule-"+(i+1))).replace(/[^a-zA-Z0-9_-]/g,"").slice(0,40)||("rule-"+(i+1)),
        label:String(r.label||field||"Criterion").replace(/[<>"']/g,"").slice(0,80),field:field,operator:op,
        expected:String(r.expected==null?"":r.expected).replace(/[<>"']/g,"").slice(0,120),required:r.required!==false};
    }).filter(function(r){return r.field;});
  }
  function makeRule(input){
    var r=sanitizeRules([input])[0]; if(!r)return null;
    if(!input||!input.id)r.id="rule-"+passportId(r.field+r.operator+r.expected+Date.now()+Math.random()).slice(-8);
    return r;
  }
  function sanitizeEvidence(obj){
    var out={}; if(!obj||typeof obj!=="object")return out;
    Object.keys(obj).slice(0,50).forEach(function(slug){
      var cleanSlug=programSlug(slug), items=obj[slug]; if(!items||typeof items!=="object")return; out[cleanSlug]={};
      Object.keys(items).slice(0,20).forEach(function(id){
        var e=items[id]||{}; var source=["self_report","url","file"].indexOf(e.source)>=0?e.source:"self_report";
        var value=String(e.value==null?"":e.value).replace(/[<>"']/g,"").slice(0,300);
        if(value&&!/(seed phrase|private key|mnemonic)/i.test(value))out[cleanSlug][String(id).replace(/[^a-zA-Z0-9_-]/g,"").slice(0,40)]={value:value,source:source,at:Number(e.at)||Date.now()};
      });
    }); return out;
  }
  function evaluateRule(rule,evidence){
    var e=evidence||null, value=e?String(e.value==null?"":e.value).trim():"";
    if(!value)return {ruleId:rule.id,label:rule.label,field:rule.field,required:rule.required,status:"unknown",evidence:"No evidence submitted yet",source:null,expected:rule.expected,operator:rule.operator};
    var pass=false, expected=String(rule.expected||"").trim();
    if(rule.operator==="exists")pass=!!value;
    else if(rule.operator==="equals")pass=value.toLowerCase()===expected.toLowerCase();
    else if(rule.operator==="includes")pass=value.toLowerCase().indexOf(expected.toLowerCase())>=0;
    else if(rule.operator==="gte")pass=isFinite(Number(value))&&isFinite(Number(expected))&&Number(value)>=Number(expected);
    return {ruleId:rule.id,label:rule.label,field:rule.field,required:rule.required,status:pass?"pass":"fail",
      evidence:value,source:e.source||"self_report",at:e.at||null,expected:expected,operator:rule.operator};
  }
  function evaluateEligibility(program,evidenceByRule){
    var rules=sanitizeRules(program&&program.rules), checks=rules.map(function(r){return evaluateRule(r,(evidenceByRule||{})[r.id]);});
    var required=checks.filter(function(c){return c.required;});
    var verdict=!rules.length?"unknown":required.some(function(c){return c.status==="fail";})?"blocked":required.some(function(c){return c.status==="unknown";})?"unknown":"ready";
    return {program:program?program.name:null,slug:program?program.slug:null,rules:rules,checks:checks,verdict:verdict,
      headline:verdict==="ready"?"Ready to check — criteria evidence passes locally":verdict==="blocked"?"Blocked — a required criterion failed":rules.length?"Unknown — required evidence is missing":"Unknown — organizer has not defined criteria",
      note:"Local evidence evaluation only. Self-reported, URL, and file evidence are not Terminal 3-verified and never prove official eligibility."};
  }
  function canonical(v){
    if(Array.isArray(v))return "["+v.map(canonical).join(",")+"]";
    if(v&&typeof v==="object")return "{"+Object.keys(v).sort().map(function(k){return JSON.stringify(k)+":"+canonical(v[k]);}).join(",")+"}";
    return JSON.stringify(v);
  }
  function decisionHash(receipt){
    var copy={}; Object.keys(receipt||{}).forEach(function(k){if(k!=="hash")copy[k]=receipt[k];});
    return passportId(canonical(copy)).slice(-16);
  }
  function sanitizeDecisions(list){
    return (Array.isArray(list)?list:[]).slice(-200).map(function(r){
      if(!r||r.type!=="agent-passport-decision-receipt")return null;
      var out={type:r.type,version:1,id:String(r.id||"").slice(0,60),at:String(r.at||"").slice(0,40),program:String(r.program||"").slice(0,60),
        action:String(r.action||"").slice(0,40),allowed:!!r.allowed,reason:String(r.reason||"").slice(0,240),verdict:String(r.verdict||"").slice(0,20),
        prevHash:String(r.prevHash||"genesis").slice(0,32),hash:String(r.hash||"").slice(0,32),mode:"local-tamper-evident-not-a-signature"};
      return /^[0-9a-f]{16}$/.test(out.hash)&&decisionHash(out)===out.hash?out:null;
    }).filter(Boolean);
  }
  function agentAction(state,action,programName,now){
    state=state||{}; now=now==null?Date.now():now;
    var aliases={"eligibility_check":"eligibility-check","task_verify":"task-verify","deadline_reminder":"claim-reminder","basic_profile_share":"profile-share","transfer_assets":"transfer-assets"};
    action=aliases[action]||String(action||"");
    var program=(state.programs||[]).filter(function(pr){return pr.name===programName||pr.slug===programSlug(programName);})[0]||null;
    var policy=policyBreakdown(state.grant,action,now);
    var evaluation=program?evaluateEligibility(program,(state.evidence||{})[program.slug]):null;
    var allowed=policy.allowed, reason=policy.reason;
    if(allowed&&action==="eligibility-check"&&evaluation&&evaluation.rules.length&&evaluation.verdict!=="ready"){
      allowed=false; reason=evaluation.headline+".";
    }
    if(allowed&&action==="eligibility-check"&&!program){allowed=false;reason="No organizer program/criteria record exists for this eligibility check.";}
    var prev=(state.decisions||[])[(state.decisions||[]).length-1];
    var receipt={type:"agent-passport-decision-receipt",version:1,id:"decision:"+passportId(action+programName+now+Math.random()).slice(-12),
      at:new Date(now).toISOString(),program:program?program.name:String(programName||"").slice(0,60),action:action,allowed:allowed,reason:reason,
      verdict:evaluation?evaluation.verdict:"",prevHash:prev?prev.hash:"genesis",mode:"local-tamper-evident-not-a-signature"};
    receipt.hash=decisionHash(receipt);
    return {allowed:allowed,reason:reason,action:action,policy:policy,evaluation:evaluation,receipt:receipt};
  }
  function verifyDecisionReceipt(receipt){
    var clean=sanitizeDecisions([receipt])[0];
    return clean?{valid:true,kind:"decision",mode:clean.mode,receipt:clean,warning:"Hash-chain integrity only. This is not a signature, credential, or official did:t3n."}
      :{valid:false,reason:"Decision receipt hash does not match its contents (tampered or malformed)."};
  }
  function eligibilityFunnel(state){
    state=state||{}; var d=state.decisions||[], ev=state.events||[];
    return {evaluations:d.filter(function(x){return x.action==="eligibility-check";}).length,
      ready:d.filter(function(x){return x.action==="eligibility-check"&&x.verdict==="ready";}).length,
      blocked:d.filter(function(x){return x.action==="eligibility-check"&&x.verdict==="blocked";}).length,
      unknown:d.filter(function(x){return x.action==="eligibility-check"&&x.verdict==="unknown";}).length,
      denied:d.filter(function(x){return !x.allowed;}).length,
      checkins:ev.filter(function(x){return x.type==="checkin";}).length,
      note:"This browser only; separated from Terminal 3-verified traction."};
  }
  function eligibilityEvidence(state,programName,now){
    state=state||{}; now=now==null?Date.now():now;
    var name=String(programName||"").trim().slice(0,60);
    var program=(state.programs||[]).filter(function(pr){return pr.name===name||pr.slug===programSlug(name);})[0]||null;
    var grant=state.grant||null;
    var scopeOk=!!(grant&&(grantAllows(grant,"eligibility-check",now)||grantAllows(grant,"task-verify",now)));
    var dup=name?duplicateCheckin(state.events,name,now):false;
    var checks=[
      {label:"Passport",status:state.passport?"pass":"fail",evidence:state.passport?"Local passport on this device":"No passport created yet"},
      {label:"Mandate active",status:grantActive(grant,now)?"pass":"fail",evidence:grant?("Agent "+String(grant.agent||"").slice(0,40)+" · expires "+new Date(grant.expiresAt).toISOString().slice(0,10)):"No mandate granted"},
      {label:"Eligibility scope",status:scopeOk?"pass":"fail",evidence:scopeOk?"eligibility-check or task-verify is inside the mandate":"Neither eligibility-check nor task-verify is granted"},
      {label:"Program criteria",status:"unknown",evidence:program?("Organizer record exists on this device"+(program.purpose?" · "+String(program.purpose).slice(0,80):"")+" — external criteria are not connected yet"):"No organizer criteria connected for this program yet"},
      {label:"Duplicate guard",status:name?(dup?"fail":"pass"):"unknown",evidence:name?(dup?"Already checked in within 24 hours":"No check-in for this program in the last 24 hours"):"Choose a program to test the 24-hour guard"},
      {label:"External verification",status:"unknown",evidence:"Terminal 3 DID/credit verification is not active yet — local checks never claim official eligibility"}
    ];
    var failed=checks.some(function(c){return c.status==="fail";});
    return {program:name||null,checks:checks,verdict:failed?"Blocked — fix the failed checks first":"Ready to check — not yet eligible",
      note:"Accuracy rule: each program defines its own criteria. The agent may only test criteria inside its mandate, show the evidence used, and report Unknown instead of guessing."};
  }
  var api = { sanitizeRules:sanitizeRules, makeRule:makeRule, sanitizeEvidence:sanitizeEvidence, evaluateRule:evaluateRule, evaluateEligibility:evaluateEligibility, agentAction:agentAction, verifyDecisionReceipt:verifyDecisionReceipt, eligibilityFunnel:eligibilityFunnel, eligibilityEvidence:eligibilityEvidence, mandateCountLine:mandateCountLine, plural:plural, statsLine:statsLine, recentDays:recentDays, reuseMandate:reuseMandate, tractionEmpty:tractionEmpty, activityNext:activityNext, activationStatus:activationStatus, activationCta:activationCta, tractionHeadline:tractionHeadline, funnelRows:funnelRows, metricConfidence:metricConfidence, mandateReadiness:mandateReadiness, ACTION_LABELS:ACTION_LABELS, permissionSummary:permissionSummary, policyBreakdown:policyBreakdown, outcomeCardText:outcomeCardText, activationPath:activationPath, funnelBar:funnelBar, todaySummary:todaySummary, cloneProgram:cloneProgram, verifyReceipt:verifyReceipt, outcomeSummary:outcomeSummary, embedSnippet:embedSnippet, SCOPES:SCOPES, normalizeEmail:normalizeEmail, validEmail:validEmail, makeMandate:makeMandate, mandateStatus:mandateStatus, policyCheckMandate:policyCheckMandate, disclosureFor:disclosureFor, programSlug:programSlug, organizerMetrics:organizerMetrics, policyCheck:policyCheck, permissionReceipt:permissionReceipt, makeTractionReceipt:makeTractionReceipt, sanitizeReceipt:sanitizeReceipt, aggregateReceipts:aggregateReceipts, shareUrls:shareUrls, validClaimRef:validClaimRef, tractionReport:tractionReport, tractionCsv:tractionCsv, referralView:referralView, launchKit:launchKit, grantAllows:grantAllows, shareText:shareText, checkinStreak:checkinStreak, expiryInfo:expiryInfo, icsReminder:icsReminder, activation:activation, parseDemo:parseDemo, parseCampaign:parseCampaign, parseSrc:parseSrc, eventLink:eventLink, sourceCounts:sourceCounts, proofSummary:proofSummary, passportId: passportId, isPublicWallet: isPublicWallet, makeGrant: makeGrant, grantActive: grantActive, disclosure: disclosure, funnel: funnel, funnel2:funnel2, sanitizeImport: sanitizeImport, refCode:refCode, parseRef:parseRef, TEMPLATES:TEMPLATES, nextStep:nextStep, daysLeft:daysLeft, duplicateCheckin:duplicateCheckin };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.PassportLogic = api;
})(typeof window !== "undefined" ? window : globalThis);
