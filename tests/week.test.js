// Regressionstests der Wochenplanung im echten Browser, mit gestellter Uhr. Start: node tests/week.test.js
const L=require('./lib.js');const cp=require('child_process'),fs=require('fs'),os=require('os'),path=require('path');
// APP_DIR: andere Programmversion pruefen (Gegenprobe)
const ROOT=path.join(__dirname,'..'),N=process.env.APP_DIR||ROOT;
// Fruehere Veroeffentlichungen fuer den Umstiegstest (braucht die vollstaendige Git-Historie)
const OLD={v4:'ae3d4e4',v5:'2c184ee'},TMP=fs.mkdtempSync(path.join(os.tmpdir(),'prio-'));
for(const [v,c] of Object.entries(OLD)){fs.mkdirSync(path.join(TMP,v));cp.execSync(`git -C "${ROOT}" archive ${c} | tar x -C "${path.join(TMP,v)}"`);}
let n=0,bad=0;
const ok=(t,c,x)=>{n++;if(!c)bad++;console.log((c?'ok   ':'FAIL ')+t+(c?'':' '+JSON.stringify(x)));};
const seed=(cur,x)=>({cur,backlog:[],tracking:[],values:{answers:[]},...x});
(async()=>{const st={dir:N};const s=await L.serve(st,8102);const SUN='2026-12-27T14:05:00+01:00',MON='2026-12-28T08:00:00+01:00';
const AB=()=>L.wk('2026-12-21',[L.proj('a','A'),L.proj('b','B')]);
for(const now of ['2026-12-23T10:00:00+01:00','2026-12-25T10:00:00+01:00',SUN,'2026-12-27T23:59:30+01:00']){const h=await L.launch(now,8102);await h.seed(seed(AB()));
 await h.p.click('#wNext');await h.add('N53');await h.p.click('#wNext');await h.add('N1');await h.p.reload();let q=await h.st();
 ok(now+' KW52 bleibt, KW53+KW1 geplant',q.cur==='2026-12-21: A/open, B/open'&&q.plan.length===2&&!q.weeks.length&&!h.dlg.length&&!h.errs.length,{q,d:h.dlg,e:h.errs});await h.b.close();}
// Montag: nichts automatisch, Abschluss uebernimmt
let h=await L.launch(MON,8102);await h.seed(seed(AB(),{plan:[L.wk('2026-12-28',[L.proj('n','N53',{ahead:true})])]}));let q=await h.st();ok('Montag: nicht automatisch abgeschlossen',q.cur.startsWith('2026-12-21')&&!q.weeks.length,q);
await h.p.waitForTimeout(900);await h.p.click('[data-cd=go]');await h.p.click('#wNewWeek');await h.p.evaluate(()=>PVApp.go(2));q=await h.st();ok('Montag: Abschluss, Uebernahme + Vorausplanung',q.cur==='2026-12-28: A/open, B/open, N53/open'&&q.weeks.length===1,q);await h.b.close();
// Zettel: ein Klick schliesst die abgelaufene Woche ab und zeigt die aktuelle Planung (an jedem Wochentag)
await Promise.all(['2026-12-28','2026-12-31','2027-01-01','2027-01-03'].map(async d=>{for(const weg of ['dialog','leiste']){const h=await L.launch(d+'T10:00:00+01:00',8102);
 await h.seed(seed(L.wk('2026-12-21',[L.proj('a','A'),L.proj('b','B',{status:'done'})]),{plan:weg==='leiste'?[L.wk('2026-12-28',[L.proj('n','N53',{ahead:true})])]:[]}));
 const alt=await h.p.textContent('#wPlanTitle');await h.p.waitForSelector('#closeDlg[open]');
 if(weg==='dialog')await h.p.click('[data-cd=finish]');else{await h.p.click('#cdX');await h.p.click('#wstep2 [data-wnote=finish]');}
 const q=await h.st(),t=await h.p.textContent('#wPlanTitle');ok('Zettel '+d+' '+weg,alt.startsWith('Letzte Wochenplanung (KW 52')&&await h.p.isVisible('#wstep2')&&t==='Aktuelle Wochenplanung'&&q.angezeigt.startsWith('KW 53')&&q.cur==='2026-12-28: A/open'+(weg==='leiste'?', N53/open':'')&&q.weeks.length===1&&await h.p.isDisabled('#wPrev')&&!h.errs.length,{q,alt,t,e:h.errs});await h.b.close();}}));
// Zukunftswoche nicht abschliessbar
h=await L.launch(SUN,8102);await h.seed(seed(L.wk('2026-12-28',[L.proj('a','A')])));await h.p.evaluate(()=>PVApp.go(5));ok('Zukunftswoche: kein Abschluss-Button',!(await h.p.isVisible('#wNewWeek')),await h.p.textContent('#wCloseText'));await h.b.close();
// „Zur laufenden Woche“ = heutige Kalenderwoche, egal welcher Tag und welche Planung gespeichert ist
await Promise.all(['2026-12-23','2026-12-25','2026-12-27','2026-12-28'].map(async d=>{const mo=d<'2026-12-28';
 const alt=L.wk('2026-12-21',[L.proj('b','B',{status:'done'})]),zu={...alt,closedAt:'2026-12-25T10:00:00Z'};
 for(const [k,W] of [['leer',seed(null)],['KW52',seed(AB())],['KW53',seed(L.wk('2026-12-28',[L.proj('a','A')]))],['KW52 zu',seed(L.wk('2026-12-28',[L.proj('a','A')]),{weeks:[zu]})]]){
  const h=await L.launch(d+'T14:00:00+01:00',8102);await h.seed(W);await h.p.evaluate(d=>{PVWeek.data().snooze=d;const c=document.getElementById('closeDlg');if(c.open)c.close();},d);
  await h.p.click('#wNext');await h.p.click('#wNext');await h.p.evaluate(()=>PVApp.go(6));const l=await h.p.textContent('#wHistLive');await h.p.click('#wHistLive');
  const soll=!mo||k==='KW52 zu'?'KW 53':'KW 52',q=await h.st();ok(d+' '+k+': laufende Woche = '+soll,q.angezeigt.startsWith(soll)&&l.includes(soll),{l,q});await h.b.close();}}));
// Betroffene Daten: KW53 zu frueh zu, Kopien in KW1
const shut=()=>({...L.wk('2026-12-28',[L.proj('a','A',{status:'moved',keep:true}),L.proj('b','B',{status:'done',keep:true}),L.proj('x','X',{status:'moved'})]),closedAt:'2026-12-27T13:00:00Z'});
h=await L.launch(SUN,8102);await h.seed(seed(L.wk('2027-01-04',[L.proj('a','A neu',{shifts:1,carried:true}),L.proj('x','X',{shifts:1,carried:true}),L.proj('j','Jan')]),{weeks:[shut()]}));
await h.p.click('#wPickBtn');await h.p.click('[data-quick="7"]');q=await h.st();ok('KW53 wieder geoeffnet, Januar bleibt',q.cur==='2026-12-28: A neu/open, B/done, X/moved'&&q.plan[0]==='2027-01-04: Jan/open'&&!q.weeks.length&&/53/.test(q.angezeigt),{q,d:h.dlg});
await h.add('N');await h.p.reload();q=await h.st();ok('danach Projekt in KW53 moeglich',/N\/open/.test(q.cur),q);ok('keine Fehler',!h.errs.length,h.errs);await h.b.close();
// Kopien, die in der Folgewoche schon bearbeitet wurden, duerfen beim Wiederoeffnen nicht doppelt sein
h=await L.launch(SUN,8102);const mv=i=>L.proj(i,i,{status:'moved',keep:true}),cp=(i,s)=>L.proj(i,i,{status:s,carried:true,shifts:1});
await h.seed(seed(L.wk('2027-01-04',[cp('o','open'),cp('m','moved'),cp('s','dropped'),cp('e','done')]),{weeks:[{...L.wk('2026-12-28',['o','m','s','e'].map(mv)),closedAt:'2026-12-27T13:00:00Z'}]}));
await h.p.click('#wPrev');q=await h.st();ok('Wiederoeffnen ohne doppelte Projekte',q.cur==='2026-12-28: o/open, m/moved, s/dropped'&&q.plan.join()==='2027-01-04: e/done',q);await h.b.close();
// Heute (So) abgeschlossen, dann wieder oeffnen (Rundreise) auch ueber Verlauf
h=await L.launch(SUN,8102);await h.seed(seed(AB()));await h.p.evaluate(()=>PVApp.go(5));await h.p.click('#wNewWeek');await h.p.click('[data-hist=view]');await h.p.click('#wstep4 [data-wnote=reopen]');q=await h.st();ok('Verlauf: abschliessen und wieder oeffnen verlustfrei',q.cur==='2026-12-21: A/open, B/open'&&!q.weeks.length&&!q.backlog.length&&!q.plan.length,q);ok('keine Fehler',!h.errs.length,h.errs);await h.b.close();
// Umstieg v4/v5 -> neu mit Service Worker
for(const v of ['v4','v5']){st.dir=path.join(TMP,v);h=await L.launch(null,8102,'allow');await h.p.goto(h.url);await h.p.waitForTimeout(1500);await h.p.reload();await h.p.waitForTimeout(500);
 st.dir=N;await h.p.reload();await h.p.waitForTimeout(3500);const c=await h.p.evaluate(async()=>[await caches.keys(),(await(await fetch('week.js')).text()).includes('reopenWeek'),PVWeek.setData.toString().length,performance.getEntriesByType('navigation')[0].type, JSON.parse(localStorage.getItem('prio-sync-v1')||'{}').schema]);
 ok(v+' -> neu ohne Zutun im selben Besuch',c[0].join()===fs.readFileSync(path.join(N,'sw.js'),'utf8').match(/CACHE = '([^']+)'/)[1]&&c[1]&&c[4]===6,c);
 await h.c.setOffline(true);await new Promise(r=>s.close(r)&&s.closeAllConnections());await h.p.reload();ok(v+': danach offline startbar',await h.p.isVisible('#steps'));await h.b.close();await new Promise(r=>s.listen(8102,r));}
// Ab-/Anmelden mit nachgebautem Supabase; jsonb sortiert Schluessel um
h=await L.launch(SUN,8102);await h.p.addInitScript(()=>{const sort=v=>Array.isArray(v)?v.map(sort):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort((a,b)=>a.length-b.length||(a<b?-1:1)).map(k=>[k,sort(v[k])])):v;
 let cb,row=null;window.__row=()=>row;window.__in=()=>cb('SIGNED_IN',{user:{id:'u',email:'x@example.com'}});let ed=0;window.__edit=f=>{f(row.data);row.updated_at=new Date(Date.now()+1000*++ed).toISOString();};
 const q=t=>{const o={select:()=>o,eq:()=>o,in:()=>o,order:()=>o,delete:()=>o,upsert:r=>{if(t==='user_state')row={...r,data:sort(JSON.parse(JSON.stringify(r.data)))};return o;},single:async()=>({data:row}),maybeSingle:async()=>({data:row}),then:f=>f({data:[]})};return o;};
 Object.defineProperty(window,'supabase',{value:{createClient:()=>({from:q,rpc:async()=>({}),auth:{onAuthStateChange:f=>{cb=f;},signOut:async()=>cb('SIGNED_OUT',null)}})}});});
await h.seed(seed(AB(),{plan:[L.wk('2026-12-28',[L.proj('n','N53',{ahead:true})])]}));await h.p.evaluate(()=>__in());await h.p.waitForTimeout(300);
const relog=async()=>{await h.p.click('#acctBtn');await h.p.click('[data-a=logout]');await h.p.waitForTimeout(100);await h.p.click('#acctClose');};
await relog();await h.p.evaluate(()=>PVApp.go(5));await h.p.evaluate(()=>__in());await h.p.waitForTimeout(300);
ok('Ab-/Anmelden ohne Konflikt-Dialog',!(await h.p.isVisible('[data-a=useRemote]')),0);q=await h.st();ok('Ab-/Anmelden: Daten vollstaendig',q.cur.includes('A/open')&&q.plan.length===1,q);
// Altes Geraet speichert ohne Entscheidungen: hier bleiben sie erhalten und kommen zurueck ins Konto; geleerte bleiben leer
const abgleich=async f=>{await h.p.waitForTimeout(1500);await h.p.evaluate(f);await h.p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));await h.p.waitForTimeout(1600);return h.p.evaluate(()=>[PVApp.getState().multi.items[0],(__row().data.app.multi||{items:['fehlt']}).items[0],PVApp.getState().title]);};
await h.p.evaluate(()=>{PVApp.multi().items[0]='Opt';PVApp.save();});
q=await abgleich(()=>__edit(d=>{delete d.app.multi;d.app.title='vom alten Geraet';}));ok('altes Geraet loescht keine Entscheidung',q.join()==='Opt,Opt,vom alten Geraet',q);
q=await abgleich(()=>__edit(d=>{d.app.multi.items[0]='';}));ok('auf anderem Geraet geleert: auch hier leer',q[0]===''&&q[1]==='',q);
await relog();await h.p.evaluate(()=>{__edit(d=>{d.week.cur.projects[0].label='anders';});__in();});await h.p.waitForTimeout(300);ok('echter Unterschied fragt weiterhin',await h.p.isVisible('[data-a=useRemote]'),0);ok('keine Fehler',!h.errs.length,h.errs);await h.b.close();
console.log(n+' Pruefungen, '+bad+' fehlgeschlagen');s.close();process.exit(bad?1:0);})().catch(e=>{console.error(e);process.exit(1)});
