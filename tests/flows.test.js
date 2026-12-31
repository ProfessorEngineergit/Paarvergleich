// Abläufe quer durch alle Kategorien und der Abgleich zwischen zwei Geräten. Start: node tests/flows.test.js
const L=require('./lib.js'),path=require('path');const N=process.env.APP_DIR||path.join(__dirname,'..'),PORT=+process.env.PORT||8109;let n=0,bad=0;
const ok=(t,c,x)=>{n++;if(!c)bad++;console.log((c?'ok   ':'FAIL ')+t+(c?'':' '+JSON.stringify(x)));};
const seed=(cur,x)=>({cur,backlog:[],tracking:[],values:{answers:[]},...x}),NOW='2026-12-31T10:00:00+01:00';
const run=async(name,f)=>{const h=await L.launch(NOW,PORT);h.p.setDefaultTimeout(4000);h.S=()=>h.p.evaluate(()=>JSON.parse(JSON.stringify(PVApp.getState())));h.go=k=>h.p.evaluate(k=>PVApp.go(k),k);h.vis=q=>h.p.isVisible(q);
 h.keys=async(sec,key)=>{let q='',k=0;while(await h.vis(sec)&&k++<90){q+=await h.p.textContent(sec);await h.p.keyboard.press(key||String(1+k%6));}return q;};
 try{await f(h);ok(name+': keine Fehler',!h.errs.length,h.errs);}catch(e){ok(name,false,e.message.slice(0,170));}await h.b.close();};
const cat=async(h,c)=>{await h.p.goto(h.url);await h.p.check(`input[name=cat][value=${c}]`);};
const items=async(h,box,l)=>{for(let i=0;i<l.length;i++)await h.p.fill(`${box} input[data-i="${i}"]`,l[i]);};
// Konto-Nachbau: eine Zeile, jsonb sortiert Schlüssel um; __edit = ein anderes Gerät speichert
const konto=h=>h.p.addInitScript(()=>{const sort=v=>Array.isArray(v)?v.map(sort):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort((a,b)=>a.length-b.length||(a<b?-1:1)).map(k=>[k,sort(v[k])])):v;
 let cb,k=0,row=JSON.parse(localStorage.getItem('__row')||'null');const keep=()=>localStorage.setItem('__row',JSON.stringify(row));window.__lag=0;window.__down=false;window.__writes=0;const lag=()=>new Promise(r=>setTimeout(r,window.__lag));
 const at=()=>new Date(Date.now()+(++k)+performance.timeOrigin%1e6).toISOString();window.__row=()=>row;window.__edit=(f,t)=>{f(row.data);row.updated_at=t||at();keep();};
 const q=t=>{let up=null;const o={select:()=>o,eq:()=>o,in:()=>o,order:()=>o,delete:()=>o,upsert:r=>{up=t==='user_state'&&{...r,updated_at:at(),data:sort(JSON.parse(JSON.stringify(r.data)))};return o;},
  single:async()=>{await lag();if(window.__down)return{error:{message:'fetch failed'}};if(up){row=up;window.__writes++;keep();}return{data:row};},maybeSingle:async()=>{await lag();return window.__down?{error:{message:'fetch failed'}}:{data:row&&JSON.parse(JSON.stringify(row))};},then:f=>f({data:[]})};return o;};
 const ses=()=>localStorage.getItem('__in')?{user:{id:'u',email:'x@example.com'}}:null;window.__login=()=>{localStorage.setItem('__in','1');cb('SIGNED_IN',ses());};
 Object.defineProperty(window,'supabase',{value:{createClient:()=>({from:q,rpc:async()=>({}),auth:{onAuthStateChange:f=>{cb=f;setTimeout(()=>f('INITIAL_SESSION',ses()),30);},signOut:async()=>{localStorage.removeItem('__in');cb('SIGNED_OUT',null);}}})}});});
const back=h=>h.p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
const wait=(h,t=1700)=>h.p.waitForTimeout(t);
const angemeldet=async h=>{await konto(h);await h.seed(seed(L.wk('2026-12-28',[L.proj('a','A'),L.proj('b','B')])));await h.p.evaluate(()=>__login());await wait(h,400);};
const lab=h=>h.p.evaluate(()=>[PVWeek.data().cur.projects.map(p=>p.label).join(),(__row().data.week.cur||{projects:[]}).projects.map(p=>p.label).join()].join(' | '));
(async()=>{const s=await L.serve({dir:N},PORT);
const all=[
()=>run('Einzelperson',async h=>{await cat(h,'prio');await h.p.click('#toStep2');await items(h,'#itemRows',['Auto','Haus','Boot']);await h.p.click('#toStep3');await h.keys('#step3');ok('Einzelperson: Ergebnis',await h.vis('#step4'));
 await h.go(2);await h.p.fill('#itemRows input[data-i="0"]','Autoo');await h.p.click('#toStep3');ok('Tippfehler korrigiert: Antworten bleiben',await h.vis('#step4'));
 await h.go(2);await h.p.fill('#itemRows input[data-i="1"]','Fahrrad');await h.p.click('#toStep3');ok('Stichwort ersetzt: wird neu gefragt',await h.vis('#step3'));const q=await h.keys('#step3');ok('nur zum neuen Stichwort',q.includes('Fahrrad')&&await h.vis('#step4'));
 await h.go(2);await h.p.click('.paste summary');await h.p.click('#pasteBtn');ok('Leere Liste einfügen löscht nichts',(await h.S()).labels.filter(Boolean).length===3);
 await h.p.fill('#pasteArea','Boot\nAutoo\nZug');await h.p.click('#pasteBtn');const st=await h.S();ok('Liste eingefügt: Antworten folgen dem Stichwort',st.labels[0]==='Boot'&&st.answers.every(a=>'ab'.includes(a.a)&&'ab'.includes(a.b)),st.answers);
 await h.p.click('#toStep3');ok('Neues in der Liste wird gefragt',await h.vis('#step3'));await h.p.keyboard.press('Control+1');ok('Browser-Kürzel beantwortet nichts',(await h.S()).answers.length===st.answers.length);
 await h.p.click('#acctBtn');await h.p.focus('#acctClose');await h.p.keyboard.press('1');ok('Tasten im Dialog beantworten nichts',(await h.S()).answers.length===st.answers.length);}),
()=>run('Gruppe',async h=>{await cat(h,'prio');await h.p.check('input[name=mode][value=group]');await h.p.click('#toStep2');await items(h,'#itemRows',['X1','Y2','Z3']);await h.p.click('#toStep3');let k=0;while(await h.vis('#step3')&&k++<9){await h.p.fill('#va','5');await h.p.keyboard.press('Enter');}
 ok('Gruppe: Ergebnis',await h.vis('#step4'));await h.p.click('#back3');ok('Gruppe: zurücknehmen',await h.vis('#step3'));}),
()=>run('Mehrere Kriterien',async h=>{await cat(h,'multi');await h.p.click('#toStep2');await items(h,'#mCriteria',['Preis','Lage']);await h.p.click('#mToWeights');await h.p.keyboard.press('1');await h.p.click('#mToItems');await items(h,'#mItems',['Berlin','Mainz','Kiel']);await h.p.click('#mToCompare');await h.keys('#mstep5');ok('Kriterien: Ergebnis',await h.vis('#mstep6'));
 await h.p.click('#steps li[data-step="3"]');ok('Gewichtung bleibt ansehbar',await h.vis('#mstep3'));await h.p.click('#steps li[data-step="4"]');await h.p.fill('#mItems input[data-i="0"]','Zürich');await h.p.click('#mToCompare');const q=await h.keys('#mstep5');ok('Item ersetzt: wird je Kriterium neu gefragt',q.includes('Zürich')&&q.includes('Preis')&&q.includes('Lage')&&await h.vis('#mstep6'));
 await h.go(2);await h.p.fill('#mCriteria input[data-i="1"]','Größe');await h.p.click('#mToWeights');ok('Kriterium ersetzt: wird neu gewichtet',await h.vis('#mWQuestion .gpick'));}),
()=>run('Sitzung laden',async h=>{await h.seed(seed(L.wk('2026-12-28',[L.proj('a','A')])));const f=t=>h.p.setInputFiles('#importFile',{name:'x.json',mimeType:'application/json',buffer:Buffer.from(t)}).then(()=>h.p.waitForTimeout(200));
 await f('{"foo":1}');await f('[]');await f('kaputt');ok('Fremde Datei ändert nichts',(await h.p.evaluate(()=>PVWeek.data().cur.projects.length))===1&&h.dlg.length===3,h.dlg);
 await f(JSON.stringify({mode:'week',step:2,week:seed(L.wk('2026-12-28',[L.proj('z','Z')]))}));ok('Sitzung laden fragt und ersetzt',(await h.p.evaluate(()=>PVWeek.data().cur.projects[0].label))==='Z'&&h.dlg.length===4,h.dlg);}),
()=>run('Woche: Zurücknehmen',async h=>{await h.seed(seed(L.wk('2026-12-28',['P1','P2','P3','P4'].map(x=>L.proj(x,x)))));await h.p.fill('#wHours','');await h.p.click('#wToCompare');ok('Keine Rückfrage ohne Gesamtzeit',!h.dlg.length&&await h.vis('#wstep3'));await h.keys('#wstep3');
 await h.p.click('#wGroups .prow[data-id=P2] [data-act=drop]');await h.p.click('#wBack3');ok('Zurücknehmen führt immer zu einer Frage',await h.vis('#wstep3'));ok('Wertbereiche eingeklappt',!(await h.go(2),await h.vis('[data-vact=start]')));await h.p.click('#wValBox summary');await h.p.click('[data-vact=start]');let k=0;while(await h.vis('#wValues .gpick')&&k++<12)await h.p.click('#wValues .gpick >> nth=0');ok('Gewichtet: Zuordnung erscheint',await h.vis('#wTags')&&(await h.p.textContent('#wValSum')).includes('%'));}),
()=>run('Abgleich: alter Stand',async h=>{await angemeldet(h);await h.p.evaluate(()=>{__edit(d=>{d.week.cur.projects[0].label='A neu';});__lag=250;});await back(h);await h.p.click('#steps li[data-step="6"]');await wait(h,2200);
 ok('Klick auf einen Reiter überschreibt das Konto nicht',await lab(h)==='A neu,B | A neu,B',await lab(h));ok('Man bleibt, wo man ist',await h.vis('#wstep6'));}),
()=>run('Abgleich: Uhr',async h=>{await angemeldet(h);await h.p.evaluate(()=>__edit(d=>{d.week.cur.projects[0].label='A neu';},'2026-12-01T00:00:00.000Z'));await back(h);await wait(h,400);ok('Gerät mit falscher Uhr: Änderung kommt an',await lab(h)==='A neu,B | A neu,B',await lab(h));}),
()=>run('Abgleich: beide geändert',async h=>{await angemeldet(h);await h.p.evaluate(()=>__edit(d=>{d.week.cur.projects[0].label='Handy';}));await h.add('Laptop');await wait(h);ok('Beide Geräte geändert: Rückfrage statt Überschreiben',await h.vis('[data-a=useRemote]')&&await lab(h)==='A,B,Laptop | Handy,B',await lab(h));
 await h.p.click('[data-a=useLocal]');await wait(h,300);ok('Entscheidung wird gespeichert',await lab(h)==='A,B,Laptop | A,B,Laptop',await lab(h));await h.p.click('#acctClose');await h.add('Neu');await wait(h);ok('danach läuft der Abgleich weiter',await lab(h)==='A,B,Laptop,Neu | A,B,Laptop,Neu',await lab(h));}),
()=>run('Abgleich: laufend',async h=>{await angemeldet(h);await h.p.evaluate(()=>{__lag=500;});await h.add('N1');await wait(h,1500);await h.add('N2');await wait(h,4200);ok('Während des Speicherns Geändertes kommt mit',await lab(h)==='A,B,N1,N2 | A,B,N1,N2',await lab(h));
 const w=await h.p.evaluate(()=>__writes);await h.go(6);await h.go(2);await wait(h,2600);ok('Blättern speichert nicht',await h.p.evaluate(()=>__writes)===w);
 await h.p.reload();await h.add('N3');await wait(h,2600);ok('Nach dem Neuladen sofort Geändertes kommt mit',await lab(h)==='A,B,N1,N2,N3 | A,B,N1,N2,N3',await lab(h));
 await h.p.evaluate(()=>{__down=true;__lag=0;});await h.add('N4');await wait(h);h.dlg.length=0;await h.p.click('#acctBtn');await h.p.click('[data-a=logoutWipe]');await wait(h,300);ok('Abmelden mit Löschen warnt vor Datenverlust',h.dlg.some(d=>d.includes('noch nicht im Konto')),h.dlg);}),
];
for(let i=0;i<all.length;i+=5)await Promise.all(all.slice(i,i+5).map(f=>f()));
s.close();console.log(`${n-bad}/${n} bestanden`);process.exit(bad?1:0);})();
