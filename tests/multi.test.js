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
// Entscheidung mit bekannter „Wahrheit“: Skalen je Vergleich, Stufe = Differenz
await p.evaluate(()=>PVApp.go(1));await p.check('input[value=multi]');await p.click('#toStep2');ok('Start gesperrt ohne Eingaben',await p.isDisabled('#mStart'));
await p.fill('#mTitle','Büro <b>');for(const [i,t] of ['Mitte','Süd','Nord'].entries())await p.fill(`#mOptions input >> nth=${i}`,t);for(const [i,t] of ['Lage','niedrige Kosten'].entries())await p.fill(`#mCriteria input >> nth=${i}`,t);
await p.click('#mStart');
const W={'*':{A:2,B:0},A:{a:3,b:0,c:1},B:{a:0,b:2,c:1}};
const play=async()=>{let k=0;while(await p.isVisible('#mstep3')){const [d,x,y]=await p.evaluate(()=>{const l=[...document.querySelectorAll('#mQuestion .ltr')].map(e=>e.textContent),b=document.querySelector('#mQuestion .runbadge').textContent.match(/^Kriterium (.):/);return [b?b[1]:'*',...l];});
 const v=W[d][x]-W[d][y];await p.click(`#mQuestion .gpick[data-x="${v>0?1:0}"][data-g="${Math.abs(v)}"]`);if(++k>20)throw Error('endlos');}return k;};
await play();
const w=shares([2,0]),A=shares([3,0,1]),B=shares([0,2,1]),soll=[0,1,2].map(i=>w[0]*A[i]+w[1]*B[i]),f=v=>String(Math.round(v*1000)/10).replace('.',',')+' %';
const rang=()=>p.locator('#mRank tbody tr').evaluateAll(r=>r.map(t=>[t.cells[1].textContent,t.cells[3].textContent]));
const erw=['a','b','c'].map((l,i)=>[l,soll[i]]).sort((x,y)=>y[1]-x[1]).map(([l,v])=>[l,f(v)]);
let r=await rang();ok('Gesamtwerte nachgerechnet',JSON.stringify(r)===JSON.stringify(erw),{r,erw});
ok('Ausschlaggebendes Kriterium genannt',/Ohne das Kriterium „Lage“ läge „Süd“ vorn/.test(await p.textContent('#mSummary')),await p.textContent('#mSummary'));
ok('Titel wird nicht als HTML gelesen',(await p.textContent('#mResTitle'))==='Büro <b>');
await p.reload();ok('nach Neuladen gleich',JSON.stringify(await rang())===JSON.stringify(erw));
await p.click('#mBack3');ok('Antwort zuruecknehmen',await p.isVisible('#mstep3'));await play();ok('danach wieder gleich',JSON.stringify(await rang())===JSON.stringify(erw));
// Kriterium ergaenzen fragt nur Fehlendes, entfernen stellt Ergebnis wieder her
await p.click('#mEdit');await p.fill('#mCriteria input >> nth=2','Größe');await p.click('#mStart');W['*'].C=1;W.C={a:0,b:1,c:2};const k=await play();ok('neues Kriterium: nur neue Fragen',k<=5,k);
await p.click('#mEdit');await p.fill('#mCriteria input >> nth=2','');await p.click('#mStart');ok('Kriterium entfernt: wie vorher',JSON.stringify(await rang())===JSON.stringify(erw),await rang());
// Kategorien beeinflussen sich nicht
await p.evaluate(()=>PVApp.go(1));await p.check('input[value=prio]');await p.click('#resetBtn');let q=await p.evaluate(()=>PVApp.getState());ok('Neu beginnen (Priorisieren) laesst Entscheidung stehen',q.multi.options[0]==='Mitte'&&!q.answers.length,q);
await p.check('input[value=multi]');await p.click('#resetBtn');q=await p.evaluate(()=>PVApp.getState());ok('Neu beginnen (Entscheidung) leert nur sie',q.multi.options.every(o=>!o)&&!q.multi.crit.length,q);
// Zufall: beliebige Antworten, alle Groessen, immer Summe 100 %, nie Endlosschleife
q=await p.evaluate(()=>{let bad=[];let r=7;const rnd=n=>(r=(r*48271)%2147483647)%n;for(let t=0;t<40;t++){const m=PVApp.multi();Object.assign(m,PVMulti.blank());const o=2+rnd(9),c=2+rnd(7);for(let i=0;i<o;i++)m.options[i]='O'+i;for(let i=0;i<c;i++)m.criteria[i]='K'+i;PVApp.go(3);let k=0;while(PVApp.step()===3&&k++<500){const b=document.querySelectorAll('#mQuestion .gpick');b[rnd(6)].click();if(rnd(9)===0&&PVApp.step()===3)document.getElementById('mUndo').click();}
 const s=[...document.querySelectorAll('#mRank tbody tr')].reduce((a,x)=>a+parseFloat(x.cells[3].textContent.replace(',','.')),0);if(PVApp.step()!==4||Math.abs(s-100)>.6)bad.push([o,c,k,s]);}return bad;});ok('40 Zufallsentscheidungen',!q.length,q);
await p.setViewportSize({width:375,height:800});for(const st of [1,2,4]){await p.evaluate(x=>PVApp.go(x),st);const o=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);ok('Handybreite Schritt '+st,o<=0,o);}
ok('keine Fehler',!h.errs.length,h.errs);console.log(n+' Pruefungen, '+bad+' fehlgeschlagen');await h.b.close();s.close();process.exit(bad?1:0);})().catch(e=>{console.error(e.message);process.exit(1);});
