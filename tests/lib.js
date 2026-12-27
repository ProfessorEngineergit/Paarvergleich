const { chromium } = require('playwright'); const http=require('http'),fs=require('fs'),path=require('path');
const T={'.js':'text/javascript','.html':'text/html','.css':'text/css','.webmanifest':'application/json','.png':'image/png'};
exports.serve=(st,port)=>new Promise(r=>{const s=http.createServer((q,a)=>{let p=q.url.split('?')[0];if(p==='/')p='/index.html';const f=path.join(st.dir,p);if(!fs.existsSync(f)){a.writeHead(404);return a.end();}a.writeHead(200,{'content-type':T[path.extname(f)]||'text/plain'});a.end(fs.readFileSync(f));}).listen(port,()=>r(s));});
exports.proj=(id,l,x={})=>({id,label:l,hours:2,desc:'',kind:'work',values:[],status:'open',shifts:0,carried:false,keep:false,ahead:false,...x});
exports.wk=(start,projects)=>({start,hours:10,imp:[],urg:[],log:[],projects});
exports.launch=async(now,port,sw='block')=>{const b=await chromium.launch();const c=await b.newContext({timezoneId:'Europe/Berlin',locale:'de-DE',reducedMotion:'reduce',serviceWorkers:sw});const p=await c.newPage();const errs=[],dlg=[];p.on('pageerror',e=>errs.push(e.message));p.on('dialog',d=>{dlg.push(d.message().replace(/\n+/g,' | '));d.accept();});if(now)await p.clock.setFixedTime(new Date(now));await c.route(u=>u.hostname!=='localhost',r=>r.abort());
 const url='http://localhost:'+port+'/';
 return {b,c,p,errs,dlg,url,
 seed:async W=>{await p.goto(url);await p.evaluate(W=>{localStorage.setItem('paarvergleich-v1',JSON.stringify({mode:'week',step:2}));localStorage.setItem('wochenplanung-v1',JSON.stringify(W));},W);await p.reload();await p.waitForTimeout(150);},
 add:async l=>{await p.fill('#aLabel',l);await p.fill('#aHours','2');await p.click('#aAdd');},
 st:()=>p.evaluate(()=>{const W=JSON.parse(localStorage.getItem('wochenplanung-v1'));const f=w=>w&&w.start+': '+w.projects.map(p=>p.label+'/'+p.status).join(', ');return {angezeigt:document.getElementById('wPickBtn').textContent,cur:f(W.cur),plan:(W.plan||[]).map(f),weeks:(W.weeks||[]).map(f),backlog:W.backlog.map(p=>p.label)};})};};
