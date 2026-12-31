// Kategorien und Entscheidungen mit mehreren Kriterien. Start: node tests/multi.test.js
const L=require('./lib.js'),path=require('path');let n=0,bad=0;
const ok=(t,c,x)=>{n++;if(!c)bad++;console.log((c?'ok   ':'FAIL ')+t+(c?'':' '+JSON.stringify(x)));};
const shares=v=>{const s=v.reduce((a,b)=>a+b+1,0);return v.map(x=>(x+1)/s);};
(async()=>{const s=await L.serve({dir:process.env.APP_DIR||path.join(__dirname,'..')},8106);const h=await L.launch('2026-12-31T10:00:00+01:00',8106),p=h.p;p.setDefaultTimeout(5000);
await p.goto(h.url);
ok('drei Kategorien',(await p.locator('input[name=cat]').count())===3&&(await p.locator('#step1 .choice').first().innerText()).replace(/\n[^\n]*\n*/g,'|').startsWith('Priorisieren|Entscheidungen mit mehreren Kriterien|Wochenplanung'),await p.locator('#step1 .choice').first().innerText());
// Priorisieren wie bisher, inkl. Gruppe
await p.check('input[value=prio]');ok('Priorisieren: Einzelperson vorgewaehlt',await p.isChecked('input[value=single]'));
await p.check('input[value=group]');await p.check('input[value=week]');await p.check('input[value=prio]');ok('Gruppe bleibt nach Kategoriewechsel',await p.isChecked('input[value=group]'));
await p.check('input[value=single]');await p.click('#toStep2');await p.fill('#itemRows input >> nth=0','X');await p.fill('#itemRows input >> nth=1','Y');await p.click('#toStep3');await p.click('#question .gpick >> nth=0');ok('Priorisieren bis zum Ergebnis',await p.isVisible('#step4'));
// Entscheidung mit bekannter „Wahrheit“ (Skala je Vergleich, Stufe = Differenz) und von Hand gerechnetem Ergebnis
await p.evaluate(()=>PVApp.go(1));await p.check('input[value=multi]');await p.click('#toStep2');ok('gesperrt ohne Kriterien',(await p.getAttribute('#mToWeights','aria-disabled'))==='true');ok('hoechstens 7 Kriterien',(await p.locator('#mCriteria input').count())===7);
await p.fill('#mTitle','Büro <b>');for(const [i,t] of ['Lage','niedrige Kosten','Größe'].entries())await p.fill(`#mCriteria input >> nth=${i}`,t);await p.click('#mToWeights');
const W={W:{B:3,A:2,C:0},A:{a:3,b:0,c:1},B:{a:0,b:2,c:1},C:{a:1,b:0,c:2}};let folge=[];
const play=async st=>{let k=0;while(await p.locator(`#mstep${st} .gpick:visible`).count()){const [d,x,y]=await p.evaluate(s=>{const r=document.getElementById('mstep'+s),l=[...r.querySelectorAll('.gitem .ltr')].map(e=>e.textContent),b=r.querySelector('.runbadge').textContent.match(/^Kriterium (.):/);return [b?b[1]:'W',...l];},st);
 if(folge[folge.length-1]!==d)folge.push(d);const v=W[d][x]-W[d][y];await p.click(`#mstep${st} .gpick[data-x="${v>0?1:0}"][data-g="${Math.abs(v)}"]`);if(++k>40)throw Error('endlos');}return k;};
await play(3);ok('Rangfolge der Kriterien',(await p.locator('#mWQuestion tbody tr').allInnerTexts()).map(t=>t.replace(/\s+/g,' ').trim()).join('|')==='1. B · niedrige Kosten 3 (50 %)|2. A · Lage 2 (33 %)|3. C · Größe 1 (17 %)',await p.locator('#mWQuestion tbody tr').allInnerTexts());
await p.click('#mToItems');for(const [i,t] of ['Mitte','Süd','Nord'].entries())await p.fill(`#mItems input >> nth=${i}`,t);await p.click('#mToCompare');await play(5);
ok('Kriterien nach Rang abgefragt',folge.join()==='W,B,A,C',folge);
// B(3): b3 c2 a1 | A(2): a3 c2 b1 | C(1): c3 a2 b1  =>  a 3+6+2=11, b 9+2+1=12, c 6+4+3=13
const matrix=()=>p.locator('#mMatrix tbody tr').evaluateAll(r=>r.map(t=>[...t.querySelectorAll('.mcell')].map(c=>c.querySelector('b').textContent+(c.querySelector('small')?c.querySelector('small').textContent:'')+getComputedStyle(c).backgroundColor).join(' ')).join('|'));
const ma='rgba(233, 72, 116, 0.5)',or='rgba(250, 156, 0, 0.5)',gr='rgba(76, 177, 97, 0.5)',erw=[`c13 Punkte${ma} b${or} a${gr} c${ma}`,`b12 Punkte${or} c${ma} c${ma} a${gr}`,`a11 Punkte${gr} a${gr} b${or} b${or}`].join('|');
ok('Matrix: Punkte, Reihenfolge, Farben',(await matrix())===erw,{ist:await matrix(),erw});
ok('Spalten nach Gewicht',(await p.locator('#mMatrix thead th').allInnerTexts()).map(t=>t.split('\n')[0]).join()==='Rang,Gesamtergebnis,niedrige Kosten,Lage,Größe');
ok('Strahl Gesamtergebnis',/c · Nord \(13\)/.test(await p.textContent('#mScale')));await p.click('[data-scale=A]');ok('Strahl je Kriterium',/a · Mitte \(3\)/.test(await p.textContent('#mScale'))&&(await p.getAttribute('[data-scale=A]','aria-pressed'))==='true',await p.textContent('#mScale'));
ok('Titel wird nicht als HTML gelesen',(await p.textContent('#mResTitle'))==='Büro <b>');
await p.reload();ok('nach Neuladen gleich',(await matrix())===erw);
await p.click('#mBack5');ok('Antwort zuruecknehmen',await p.isVisible('#mstep5'));await play(5);ok('danach wieder gleich',(await matrix())===erw);
await p.click('#mEditCrit');await p.fill('#mCriteria input >> nth=3','Licht');await p.click('#mToWeights');W.W.D=1;W.D={a:0,b:1,c:2};const k=await play(3);await p.click('#mToItems');await p.click('#mToCompare');const k2=await play(5);ok('neues Kriterium: nur neue Fragen',k<=3&&k2<=3,[k,k2]);
await p.click('#mEditCrit');await p.fill('#mCriteria input >> nth=3','');await p.click('#mKeepWeights');if(await p.isVisible('#mstep6'))await p.evaluate(()=>PVApp.go(4));await p.click('#mToCompare');ok('Kriterium entfernt: wie vorher',(await matrix())===erw,await matrix());
// Kategorien beeinflussen sich nicht
await p.evaluate(()=>PVApp.go(1));await p.check('input[value=prio]');await p.click('#resetBtn');let q=await p.evaluate(()=>PVApp.getState());ok('Neu beginnen (Priorisieren) laesst Entscheidung stehen',q.multi.items[0]==='Mitte'&&!q.answers.length,q);
await p.check('input[value=multi]');await p.click('#resetBtn');q=await p.evaluate(()=>PVApp.getState());ok('Neu beginnen (Entscheidung) leert nur sie',q.multi.items.every(o=>!o)&&!q.multi.crit.length,q);
// Zufall: beliebige Antworten, alle Groessen, Punktsumme und Spalten stimmen, nie Endlosschleife
q=await p.evaluate(()=>{const bad=[];let r=7;const rnd=n=>(r=(r*48271)%2147483647)%n;for(let t=0;t<40;t++){const m=PVApp.multi();Object.assign(m,PVMulti.blank());const n=2+rnd(9),c=2+rnd(6);for(let i=0;i<n;i++)m.items[i]='O'+i;for(let i=0;i<c;i++)m.criteria[i]='K'+i;let k=0;
 for(const st of [3,5]){PVApp.go(st);for(let b;k++<900&&PVApp.step()===st&&(b=document.querySelectorAll('#mstep'+st+' .gpick')).length;){b[rnd(6)].click();if(rnd(9)===0&&PVApp.step()===st)document.getElementById(st===3?'mWUndo':'mUndo').click();}}
 // Punktsumme aller Items ist fest: Summe der Gewichte x Summe der Rangpunkte; jede Spalte enthaelt jedes Item genau einmal
 const rows=[...document.querySelectorAll('#mMatrix tbody tr')].map(x=>[...x.querySelectorAll('.mcell')]),s=rows.reduce((a,x)=>a+parseInt(x[0].querySelector('small').textContent),0),soll=c*(c+1)/2*n*(n+1)/2;
 const spalten=[...Array(c+1)].every((_,j)=>new Set(rows.map(x=>x[j].querySelector('b').textContent)).size===n);if(PVApp.step()!==6||s!==soll||!spalten)bad.push([n,c,k,s,soll]);}return bad;});ok('40 Zufallsentscheidungen',!q.length,q);
await p.setViewportSize({width:375,height:800});for(const st of [1,2,4,6]){await p.evaluate(x=>PVApp.go(x),st);const o=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);ok('Handybreite Schritt '+st,o<=0,o);}
ok('keine Fehler',!h.errs.length,h.errs);console.log(n+' Pruefungen, '+bad+' fehlgeschlagen');await h.b.close();s.close();process.exit(bad?1:0);})().catch(e=>{console.error(e.message);process.exit(1);});
