// In die Priorisierung kommen nur Projekte dieser Woche; Übriggebliebenes erst nach „übernehmen“. Start: node tests/carry.test.js
const L=require('./lib.js'),path=require('path');const N=process.env.APP_DIR||path.join(__dirname,'..');let n=0,bad=0;
const ok=(t,c,x)=>{n++;if(!c)bad++;console.log((c?'ok   ':'FAIL ')+t+(c?'':' '+JSON.stringify(x)));};
const seed=(cur,x)=>({cur,backlog:[],tracking:[],values:{answers:[]},...x}),NOW='2026-12-31T10:00:00+01:00';
const step=h=>h.p.evaluate(()=>PVApp.step()),W=h=>h.p.evaluate(()=>JSON.parse(JSON.stringify(PVWeek.data()))),stat=(w,l)=>(w.projects.find(p=>p.label===l)||{}).status;
const txt=(h,q)=>h.p.$eval(q,e=>e.textContent.replace(/\s+/g,' '));
const compare=async h=>{await h.p.click('#wToCompare');let q='',k=0;while(await h.p.isVisible('#wstep3')&&k++<60){q+=await txt(h,'#wQuestion');await h.p.keyboard.press(String(1+k%6));}return q;};
const run=async(name,f)=>{const h=await L.launch(NOW,8107);h.p.setDefaultTimeout(4000);try{await f(h);ok(name+': keine Fehler',!h.errs.length,h.errs);}catch(e){ok(name,false,e.message.slice(0,160));}await h.b.close();};
const alt=()=>L.wk('2026-12-21',[L.proj('a','AltA'),L.proj('b','AltB'),L.proj('c','AltC',{status:'done'})]);
(async()=>{const s=await L.serve({dir:N},8107);
const jobs=[
()=>run('Abschluss',async h=>{await h.seed(seed(alt(),{snooze:'2026-12-31'}));
 ok('Abgelaufene Woche: keine Eingabe, keine Vergleiche',!(await h.p.isVisible('#aLabel'))&&!(await h.p.isVisible('#wToCompare')));
 await h.p.click('#steps li[data-step="3"]',{force:true});ok('Abgelaufene Woche: Reiter Vergleiche gesperrt',await step(h)===2);
 await h.p.click('#wstep2 [data-wnote=finish]');
 let w=await W(h);ok('Aktuelle Woche: Altes wartet',w.cur.start==='2026-12-28'&&stat(w.cur,'AltA')==='wait'&&stat(w.cur,'AltB')==='wait'&&!stat(w.cur,'AltC'),w.cur);
 await h.add('Neu1');await h.add('Neu2');ok('Zeit nur aus dieser Woche',(await txt(h,'#wTotal')).includes('4 h'),await txt(h,'#wTotal'));
 let q=await compare(h);ok('Vergleiche nur mit Projekten dieser Woche',q.includes('Neu1')&&!q.includes('Alt')&&await step(h)===4,await step(h));
 ok('Ergebnis nur mit Projekten dieser Woche',!(await txt(h,'#wstep4')).includes('Alt'));
 await h.p.evaluate(()=>PVApp.go(2));await h.p.click('#wCarried .prow:first-child [data-act=take]');q=await compare(h);
 ok('Übernommenes zählt mit, das andere nicht',q.includes('AltA')&&!q.includes('AltB')&&(await txt(h,'#wGroups')).includes('AltA'));
 await h.p.reload();w=await W(h);ok('Übersteht Neuladen',stat(w.cur,'AltA')==='open'&&stat(w.cur,'AltB')==='wait');
 await h.p.evaluate(()=>PVApp.go(5));await h.p.click('#wNewWeek');w=await W(h);const v=w.weeks[0];ok('Abschluss: Nicht Übernommenes wartet weiter',w.backlog.some(p=>p.label==='AltB'&&p.shifts===2)&&stat(v,'AltB')==='wait',w.backlog);
 ok('Verlauf zählt nur Geplantes',(await txt(h,'#wHistList')).includes('0 von 3 erledigt'),await txt(h,'#wHistList'));
 await h.p.click('.hweek [data-hist=view]');ok('Verlauf: Auswertung vollständig, ohne Übriggebliebenes',await h.p.isVisible('#wMatrix')&&!(await txt(h,'#wGroups')).includes('AltB'));
 await h.p.click('#wstep4 [data-wnote=reopen]');w=await W(h);ok('Wieder öffnen: Stand wie vorher',stat(w.cur,'AltB')==='wait'&&stat(w.cur,'AltA')==='open'&&!w.backlog.length,w);}),
()=>run('Alle übernehmen',async h=>{await h.seed(seed(L.wk('2026-12-28',[L.proj('a','AltA',{carried:true}),L.proj('b','AltB',{carried:true}),L.proj('n','Neu')])));
 let w=await W(h);ok('Bestehende Daten: Altes ohne Auswahl wartet',stat(w.cur,'AltA')==='wait'&&stat(w.cur,'Neu')==='open',w.cur);
 await h.p.click('#wTakeAll');w=await W(h);ok('Alle übernehmen',w.cur.projects.every(p=>p.status==='open'));}),
()=>run('Verschieben',async h=>{await h.seed(seed(L.wk('2026-12-28',['P1','P2','P3'].map(x=>L.proj(x,x)))));await compare(h);await h.p.click('#wGroups .prow[data-id=P2] [data-act=move]');
 ok('Verschoben: Ergebnis bleibt, zählt nicht mehr mit',await step(h)===4&&(await txt(h,'#wKpis')).includes('je 1 Paare'),await txt(h,'#wKpis'));
 await h.p.evaluate(()=>PVApp.go(2));await h.add('P4');const q=await compare(h);ok('Neues Projekt: keine Frage zum verschobenen',q.includes('P4')&&!q.includes('P2'));
 await h.p.evaluate(()=>PVApp.go(5));await h.p.click('#wNewWeek');await h.p.click('.hweek [data-hist=view]');ok('Verlauf bleibt vollständig ausgewertet',await h.p.isVisible('#wMatrix'));}),
()=>run('Stand prüfen',async h=>{await h.seed(seed(L.wk('2026-12-21',[L.proj('a','A'),L.proj('b','B',{carried:true,status:'wait'})]),{snooze:'2026-12-31'}));await h.p.evaluate(()=>PVApp.go(5));
 await h.p.click('#wStDone .prow[data-id=b] [data-act=done]');let w=await W(h);ok('Nicht Übernommenes lässt sich trotzdem abhaken',stat(w.cur,'B')==='done'&&w.tracking.length===1);
 await h.p.click('#wNewWeek');w=await W(h);ok('Erledigtes kommt nicht wieder',!stat(w.cur,'B')&&stat(w.cur,'A')==='wait',w.cur);}),
()=>run('Nur Übriges',async h=>{await h.seed(seed(L.wk('2026-12-21',[L.proj('b','B',{carried:true,status:'wait',shifts:1})])));await h.p.waitForTimeout(900);const w=await W(h);
 ok('Woche ohne eigene Planung: kein Abschluss nötig',!(await h.p.isVisible('#closeDlg'))&&w.cur.start==='2026-12-28'&&stat(w.cur,'B')==='wait'&&w.cur.projects[0].shifts===2&&!w.weeks.length,w);}),
// Bereits begonnene Planungen aus älteren Versionen: Altes darf nie in den Vergleich
...[['schon verglichen',{carried:true},true],['Kennzeichen fehlt, steht im Verlauf',{},true],['Kennzeichen fehlt, als vorausgeplant markiert',{ahead:true},true],['Kennzeichen fehlt, nicht im Verlauf',{},false]].map(([t,x,hist])=>()=>run('Alte Planung ('+t+')',async h=>{
 const ts=d=>'p'+Date.parse(d).toString(36)+'abcde',A=ts('2026-12-15T10:00:00Z'),B=ts('2026-12-16T10:00:00Z'),C=ts('2026-12-29T10:00:00Z'),E=ts('2026-12-29T11:00:00Z');
 const w=L.wk('2026-12-28',[L.proj(A,'AltA',x),L.proj(B,'AltB',x),L.proj(C,'Neu1'),L.proj(E,'Neu2')]),v=[A,B,C,E];for(let i=0;i<4;i++)for(let j=i+1;j<4;j++){w.imp.push({a:v[i],b:v[j],x:1,g:1});w.urg.push({a:v[i],b:v[j],x:1,g:1});}
 await h.seed(seed(w,hist?{weeks:[{...L.wk('2026-12-21',[L.proj(A,'AltA',{status:'moved',keep:true}),L.proj(B,'AltB',{status:'moved',keep:true})]),closedAt:'2026-12-28T08:00:00Z'}]}:{}));
 await h.add('Neu3');const q=await compare(h);ok(t+': Vergleich nur mit dieser Woche',q.includes('Neu3')&&!q.includes('Alt')&&await step(h)===4,q.match(/Alt./));ok(t+': Ergebnis nur mit dieser Woche',!(await txt(h,'#wGroups')).includes('Alt'));
 await h.p.evaluate(()=>PVApp.go(2));await h.p.click('#wCarried .prow:first-child [data-act=take]');await h.p.reload();ok(t+': Übernommenes bleibt nach Neuladen',stat((await W(h)).cur,'AltA')==='open'&&stat((await W(h)).cur,'AltB')==='wait');})),
()=>run('Mittwochs schon nächste Woche',async h=>{await h.p.clock.setFixedTime(new Date('2026-12-30T10:00:00+01:00'));await h.seed(seed(L.wk('2026-12-28',[L.proj('a','A',{status:'done'})])));await h.p.evaluate(()=>PVApp.go(5));await h.p.click('#wNewWeek');await h.p.evaluate(()=>PVApp.go(2));await h.add('Früh');await h.p.reload();
 ok('Früh Geplantes bleibt in der Planung',stat((await W(h)).cur,'Früh')==='open',(await W(h)).cur);}),
()=>run('Erledigtes',async h=>{await h.seed(seed(L.wk('2026-12-28',['P1','P2','P3'].map(x=>L.proj(x,x)))));await compare(h);await h.p.evaluate(()=>PVApp.go(5));await h.p.click('#wStGroups .prow[data-id=P2] [data-act=done]');await h.p.evaluate(()=>PVApp.go(2));await h.add('P4');const q=await compare(h);
 ok('Neues Projekt: keine Frage zu Erledigtem',q.includes('P4')&&!q.includes('P2')&&await step(h)===4,q.match(/P2/));await h.p.evaluate(()=>PVApp.go(5));await h.p.click('#wNewWeek');await h.p.click('.hweek [data-hist=view]');const g=await txt(h,'#wGroups');ok('Verlauf zeigt trotzdem alle vier',await h.p.isVisible('#wMatrix')&&['P1','P2','P3','P4'].every(x=>g.includes(x)),g);
 await h.p.evaluate(()=>PVApp.go(5));ok('Verlauf, Projektstand ebenso',(await txt(h,'#wStGroups')).includes('P2'));}),
];
for(let i=0;i<jobs.length;i+=4)await Promise.all(jobs.slice(i,i+4).map(f=>f()));
s.close();console.log(`${n-bad}/${n} bestanden`);process.exit(bad?1:0);})();
