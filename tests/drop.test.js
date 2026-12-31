// Gestrichene Projekte zählen nirgends mit und lösen keine neuen Fragen aus. Start: node tests/drop.test.js
const L=require('./lib.js'),path=require('path');require('../engine.js');const PV=globalThis.PV;
const N=process.env.APP_DIR||path.join(__dirname,'..');let n=0,bad=0;
const ok=(t,c,x)=>{n++;if(!c)bad++;console.log((c?'ok   ':'FAIL ')+t+(c?'':' '+JSON.stringify(x)));};
// Alle nötigen Fragen nach einer festen Rangfolge beantworten
const solve=(ids,val,have=[])=>{const it=ids.map(i=>({letter:i,label:i})),a=have.slice();for(;;){const q=PV.analyze(it,a,1,false,true).next;if(!q)return a;const x=ids[q.i],y=ids[q.j],d=val[x]-val[y];a.push({a:x,b:y,x:d>0?1:0,g:Math.min(3,Math.abs(d))});}};
(async()=>{
// Rechenkern: beliebige Items entfernen -> vollständig, gleiche Reihenfolge
if(PV.without){let f=null;for(let r=0;r<400&&!f;r++){const k=3+r%10,ids=[...'abcdefghijklm'].slice(0,k),v={};ids.map(i=>[Math.random(),i]).sort().forEach(([,i],p)=>v[i]=p);
 const a=solve(ids,v),out=ids.filter(()=>Math.random()<.4).slice(0,k-2),rest=ids.filter(i=>!out.includes(i));
 const A=PV.analyze(rest.map(i=>({letter:i,label:i})),PV.without(a,out),1,false,true);
 const soll=rest.slice().sort((x,y)=>v[y]-v[x]).join(''),ist=PV.ranking(A).map(x=>x.letter).join('');if(!A.complete||soll!==ist)f={soll,ist,c:A.complete};}
 ok('Rechenkern: 400 Zufallsfälle vollständig und in gleicher Reihenfolge',!f,f);}
const s=await L.serve({dir:N},8105),ids=['a','b','c','d','e'],vi={a:4,b:1,c:2,d:3,e:0},vu={a:0,b:3,c:2,d:1,e:4};
const mk=(x={},st='2026-12-21')=>{const w=L.wk(st,ids.map(i=>L.proj(i,'P'+i.toUpperCase(),{hours:2,...x[i]})));w.imp=solve(ids,vi);w.urg=solve(ids,vu);w.log=[...w.imp.map(()=>'imp'),...w.urg.map(()=>'urg')];return w;};
const seed=(cur,x)=>({cur,backlog:[],tracking:[],values:{answers:[]},...x});
const NOW='2026-12-23T10:00:00+01:00',txt=(h,q)=>h.p.$eval(q,e=>e.textContent.replace(/\s+/g,' '));
const go=(h,k)=>h.p.evaluate(k=>PVApp.go(k),k),W=h=>h.p.evaluate(()=>PVWeek.data());
let h=await L.launch(NOW,8105);await h.seed(seed(mk()));await go(h,4);ok('Ausgangslage: Ergebnis mit 5 Projekten',await h.p.isVisible('#wstep4')&&(await txt(h,'#wKpis')).includes('je 10 Paare'));
await h.p.click('#wGroups .prow[data-id=c] [data-act=drop]');
ok('Streichen: Ergebnis bleibt, keine neuen Fragen',await h.p.isVisible('#wstep4'),await h.p.evaluate(()=>PVApp.step()));
ok('Streichen: nur noch 6 Paare',(await txt(h,'#wKpis')).includes('je 6 Paare'),await txt(h,'#wKpis'));
const det=(await txt(h,'#wDetImp'))+(await txt(h,'#wDetUrg'))+(await txt(h,'#wMatrix'))+(await txt(h,'#wGroups'));
ok('Streichen: weg aus Rangliste, Skala, Matrix, Listen',!det.includes('PC')&&det.includes('PA'));
ok('Reihenfolge der übrigen unverändert',(await h.p.$$eval('#wDetImp .rank .kw',e=>e.map(x=>x.textContent).join()))==='PA,PD,PB,PE',await h.p.$$eval('#wDetImp .rank .kw',e=>e.map(x=>x.textContent)));
ok('Geplante Stunden ohne Gestrichenes',(await txt(h,'#wKpis')).includes('8 h'),await txt(h,'#wKpis'));
await go(h,2);await h.add('NEU');await h.p.click('#wToCompare');let q='',k=0;while(await h.p.isVisible('#wstep3')&&k++<40){q+=await txt(h,'#wQuestion');await h.p.keyboard.press('2');}
ok('Neues Projekt: keine Frage zum gestrichenen',k>0&&q.includes('NEU')&&!q.includes('PC')&&await h.p.isVisible('#wstep4'),k);
await h.p.click('#wParked4 [data-act=restore]');ok('Zurückholen möglich',(await W(h)).cur.projects.find(p=>p.id==='c').status==='open'&&!h.errs.length,h.errs);await h.b.close();
// Schon früher gestrichen (gespeicherte Daten mit keep)
h=await L.launch(NOW,8105);await h.seed(seed(mk({c:{status:'dropped',keep:true}})));await go(h,4);ok('Bestehende Daten: Gestrichenes zählt nicht mit',(await txt(h,'#wKpis')).includes('je 6 Paare')&&!(await txt(h,'#wDetImp')).includes('PC'));
await h.p.click('#wParked4 [data-act=restore]');ok('Zurückholen ohne neue Vergleiche',await h.p.isVisible('#wstep4')&&(await txt(h,'#wKpis')).includes('je 10 Paare'));
await h.p.click('#wGroups .prow[data-id=e] [data-act=drop]');const l0=await W(h);await h.p.click('#wBack3');const l1=await W(h);
ok('Zurücknehmen: trifft eine Antwort ohne Gestrichenes',l1.cur.imp.length+l1.cur.urg.length===l0.cur.imp.length+l0.cur.urg.length-1&&l1.cur.log.length===l0.cur.log.length-1&&['imp','urg'].every(d=>l1.cur[d].filter(a=>a.a==='e'||a.b==='e').length===l0.cur[d].filter(a=>a.a==='e'||a.b==='e').length));await h.b.close();
// Abgeschlossene Woche
h=await L.launch(NOW,8105);await h.seed(seed(null,{weeks:[{...mk({a:{status:'done',keep:true},b:{status:'done',keep:true},c:{status:'dropped',keep:true},d:{status:'moved',keep:true},e:{status:'done',keep:true}},'2026-12-14'),closedAt:'2026-12-21T08:00:00Z'}]}));
await go(h,6);ok('Verlauf: zählt 3 von 4',(await txt(h,'#wHistList')).includes('3 von 4 erledigt'),await txt(h,'#wHistList'));
await h.p.click('[data-hist=view]');ok('Verlauf: Auswertung ohne Gestrichenes, separat aufgeführt',!(await txt(h,'#wGroups')).includes('PC')&&(await txt(h,'#wParked4')).includes('PC')&&(await txt(h,'#wKpis')).includes('je 6 Paare'));
await go(h,5);await h.p.click('#wStDone .prow[data-id=c] [data-act=done]');ok('Verlauf: nachträglich doch erledigt zählt wieder',(await txt(h,'#wStGroups')).includes('PC')&&!h.errs.length,h.errs);await h.b.close();
s.close();console.log(`${n-bad}/${n} bestanden`);process.exit(bad?1:0);})();
