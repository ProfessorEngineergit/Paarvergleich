// Zufallstest: klickt sich durch Wochen, Eingaben, Abschluss, Wiederöffnen, Neuladen und Tageswechsel
// und prüft nach jedem Schritt feste Regeln. Start: node tests/random.test.js [Schritte] [Läufe]
const L=require('./lib.js'),path=require('path');
const STEPS=+process.argv[2]||120,RUNS=+process.argv[3]||8,PORT=+process.env.PORT||8104,SEED=+process.env.SEED||0;
const iso=d=>d.toISOString().slice(0,10),day=(s,n)=>{const d=new Date(s+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return iso(d);};
const monday=s=>day(s,-((new Date(s+'T12:00:00Z').getUTCDay()+6)%7));
async function run(seed){
 let r=seed*7919+1;const rnd=n=>{r=(r*48271)%2147483647;return r%n;};
 let today=day('2026-12-21',seed%7),n=0;const trail=[],added=new Set();
 const h=await L.launch(today+'T14:00:00+01:00',PORT),p=h.p;p.setDefaultTimeout(5000);
 const read=()=>p.evaluate(()=>{const W=JSON.parse(JSON.stringify(PVWeek.data()));return {W,shown:document.querySelector('#wPickBtn').textContent};});
 const where=W=>{const m={};[W.cur,...W.plan].filter(Boolean).forEach(w=>w.projects.forEach(q=>{(m[q.label]=m[q.label]||[]).push(w.start);}));W.backlog.forEach(q=>{(m[q.label]=m[q.label]||[]).push('backlog');});W.weeks.forEach(w=>w.projects.forEach(q=>{if(q.status!=='moved'&&q.status!=='wait')(m[q.label]=m[q.label]||[]).push('zu '+w.start);}));return m;};
 const shownStart=W=>W.sel||(W.cur&&W.cur.start);
 const need=(c,t)=>{if(!c)throw new Error(t);};
 const quiet=()=>p.evaluate(t=>{PVWeek.data().snooze=t;const c=document.getElementById('closeDlg');if(c.open)c.close();},today); // Erinnerung wegklicken
 const toPlan=async()=>{await quiet();if(!(await p.isVisible('#wstep2')))await p.evaluate(()=>{document.querySelector('[data-hist=open]')||PVApp.go(6);const b=document.getElementById('wHistLive');b.click();});};
 try{
  await p.goto(h.url);await p.evaluate(()=>PVApp.showWeek(2));
  for(let i=0;i<STEPS;i++){
   await toPlan();const a=await read(),A=where(a.W);
   const act=['next','prev','next','quick0','quick7','add','add','add','live','histlive','status','done','close','reopen','reload','day','take','compare'][rnd(18)];trail.push(today+' '+act);
   let moves=false;const zu=k=>a.W.weeks.some(w=>w.start===k); // Auswahl einer abgeschlossenen Woche öffnet sie wieder
   if(act==='next'){moves=zu(day(shownStart(a.W),7));await p.click('#wNext');}
   else if(act==='prev'){moves=zu(day(shownStart(a.W),-7));if(await p.isEnabled('#wPrev'))await p.click('#wPrev');}
   else if(act==='quick0'||act==='quick7'){const key=day(monday(today),act==='quick0'?0:7);moves=zu(key);await p.click('#wPickBtn');await p.click(`[data-quick="${act.slice(5)}"]`);}
   else if(act==='add'){if(await p.isVisible('#aAdd')&&(await p.getAttribute('#aAdd','aria-disabled'))!=='true'){const l='P'+(++n),ziel=shownStart(a.W);await h.add(l);added.add(l);const b=await read();need(where(b.W)[l]&&where(b.W)[l][0]===ziel,`${l} landet in ${where(b.W)[l]} statt ${ziel}`);moves=true;}}
   else if(act==='live'||act==='histlive'){
    if(act==='live'){if(!(await p.locator('#wstep2 [data-wnote=live]').count()))continue;await p.click('#wstep2 [data-wnote=live]');}
    else{await p.evaluate(()=>PVApp.go(6));await p.click('#wHistLive');}
    const b=await read(),zu=b.W.weeks.some(w=>w.start===monday(today));need(zu||shownStart(b.W)===monday(today),`laufende Woche zeigt ${shownStart(b.W)}, heute ist ${today}`);}
   else if(act==='status'){const btn=p.locator('#wstep2 .prow [data-act=drop], #wstep2 .prow [data-act=move]');const c=await btn.count();if(c)await btn.nth(rnd(c)).click();}
   else if(act==='done'){await p.evaluate(()=>PVApp.go(5));const btn=p.locator('#wstep5 [data-act=done]:visible');const c=await btn.count();if(c)await btn.nth(rnd(c)).click();}
   else if(act==='close'){await p.evaluate(()=>PVApp.go(5));if(await p.isVisible('#wNewWeek')){const c=a.W.cur;need(c.start<=monday(today),'Zukunftswoche abschliessbar');await p.click('#wNewWeek');moves=true;}}
   else if(act==='reopen'){const w=a.W.weeks.find(w=>w.start===monday(today));if(w){await p.evaluate(()=>PVApp.go(6));await p.click(`.hweek[data-key="${w.closedAt}"] [data-hist=view]`);await p.click('#wstep4 [data-wnote=reopen]');moves=true;}}
   else if(act==='take'){const btn=p.locator('#wCarried [data-act=take]');const c=await btn.count();if(c)await btn.nth(rnd(c)).click();}
   else if(act==='compare'){if(await p.isVisible('#wToCompare')&&(await p.getAttribute('#wToCompare','aria-disabled'))!=='true'){await p.click('#wToCompare');
     const w=[a.W.cur,...a.W.plan].find(x=>x&&x.start===shownStart(a.W)),fremd=w.projects.filter(q=>['wait','moved','dropped'].includes(q.status)).map(q=>q.label);
     for(let k=0;k<200&&await p.isVisible('#wstep3');k++){const t=await p.$$eval('#wQuestion .pl',e=>e.map(x=>x.textContent));need(!t.some(x=>fremd.includes(x)),'fragt nach '+t);await p.keyboard.press(String(1+rnd(6)));}
     need(await p.isVisible('#wstep4'),'Vergleiche enden nicht im Ergebnis');const t=await p.$$eval('#wGroups .pl',e=>e.map(x=>x.textContent)),soll=w.projects.filter(q=>q.status==='open').map(q=>q.label);need(t.sort().join()===soll.sort().join(),`Ergebnis zeigt ${t} statt ${soll}`);}}
   else if(act==='reload')await p.reload();
   else if(act==='day'){today=day(today,1+rnd(3));await p.clock.setFixedTime(new Date(today+'T14:00:00+01:00'));await p.reload();moves=true;}
   await quiet();const b=await read(),B=where(b.W);
   for(const l of added)need(B[l]&&B[l].length===1,`${l}: ${JSON.stringify(B[l]||'verloren')}`);
   if(!moves)need(JSON.stringify(Object.entries(A).sort())===JSON.stringify(Object.entries(B).sort()),'Projekte haben die Woche gewechselt');
   if(!['close','reopen','quick0','quick7','prev','next'].includes(act))need(a.W.weeks.length===b.W.weeks.length,'Woche ohne Zutun abgeschlossen');
   const st=[b.W.cur,...b.W.plan,...b.W.weeks].filter(Boolean).map(w=>w.start);need(new Set(st).size===st.length,'Woche doppelt: '+st);
   need(!h.errs.length,h.errs.join());
  }
  console.log(`ok   Lauf ${seed}: ${STEPS} Schritte, ${n} Projekte`);return 0;
 }catch(e){
  const z=await p.evaluate(()=>{const W=PVWeek.data();return JSON.stringify({schritt:PVApp.step(),sichtbar:[...document.querySelectorAll('.step')].filter(x=>!x.hidden).map(x=>x.id),cur:W.cur&&W.cur.start,sel:W.sel,weeks:W.weeks.map(w=>[w.start,w.closedAt]),hinweis:[...document.querySelectorAll('.step:not([hidden]) [data-wnote]')].map(x=>x.dataset.wnote),toast:!document.getElementById('toast').hidden,dialog:!!document.querySelector('dialog[open]'),fokus:document.activeElement.id||document.activeElement.className});}).catch(()=>'nicht lesbar');
  console.log('     Zustand '+z);console.log(`FAIL Lauf ${seed}: ${e.message.slice(0,400)}\n     ${trail.slice(-8).join(' > ')}`);return 1;}
 finally{await h.b.close();}
}
(async()=>{const s=await L.serve({dir:process.env.APP_DIR||path.join(__dirname,'..')},PORT);let bad=0;
 for(let i=0;i<RUNS;i+=4)bad+=(await Promise.all([0,1,2,3].filter(k=>i+k<RUNS).map(k=>run(SEED+i+k+1)))).reduce((a,b)=>a+b,0);
 console.log(`${RUNS} Laeufe, ${bad} fehlgeschlagen`);s.close();process.exit(bad?1:0);})();
