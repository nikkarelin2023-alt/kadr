// Standalone Windows smoke test. All application data and destinations are synthetic.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawn}=require('node:child_process'),assert=require('node:assert/strict');
const {SQLiteRepository}=require('./database.cjs');
const db=new SQLiteRepository(':memory:');
let otp, fail=true, mode;
const framePolicy="sandbox allow-scripts; default-src 'none'; script-src 'self'; connect-src 'self'";
const handler=require('./account.cjs').createAccountHandler({repository:db,
 env:{SMTP_HOST:'mock',SMTP_USER:'mock',SMTP_PASS:'mock',SMTP_FROM:'mock@example.test'},
 sendCode:async(_,code)=>{otp=code}});
const payload=[];
async function smoke(){
 const q=s=>document.querySelector(s),click=s=>q(s).click();
 const wait=async fn=>{for(let i=0;i<300;i++){if(fn())return;await new Promise(r=>setTimeout(r,20))}throw Error(String(fn))};
 await wait(()=>account.checked);
 for(let i=0;i<4;i++)click('#next');
 if(window.calls){await wait(()=>q('#retry'));click('#retry')}
 await wait(()=>q('#save'));click('#save');click('#undo');
 click('[data-page=search]');q('#search-input').value='secret-query';click('#search-form button');
 await wait(()=>q('[data-add]'));click('[data-add]');click('[data-page=saved]');click('[data-page=watched]');
 if(!window.calls){if(Boolean(window.kadrMetrics)!==Boolean(document.querySelector('[data-counter]')))throw Error('wrong mode');return;}
 for(let i=0;i<2;i++){
  if(!q('#account-email'))click('#account-button');
  q('#account-email').value='private@example.test';click('#account-form button');
  await wait(()=>q('#account-code')&&!account.busy);
  q('#account-code').value=await (await fetch('/otp')).text();click('#account-form button');
  await wait(()=>account.user&&!account.busy);
  if(!i){click('#import-guest');await syncAccount();click('#logout-account');await wait(()=>!account.sessionUser&&!account.busy);account.resendAt=0;click('#change-email')}
 }
}
const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,'http://localhost'),p=url.pathname;
 if(await handler(req,res,url))return;
 if(['/source-secret','/app/saved'].includes(p)){
  res.setHeader('Referrer-Policy','unsafe-url');
  res.setHeader('Content-Type','text/html');
  return res.end('<script>location.href='+JSON.stringify('http://127.0.0.1:'+server.address().port+'/?secret-entry=1#secret-fragment')+'</script>');
 }
 if(p==='/analytics-frame'){
  res.writeHead(200,{'Content-Type':'text/html','Content-Security-Policy':framePolicy,'Referrer-Policy':'no-referrer'});
  return res.end('<script src="/analytics-frame.js" data-counter="123"></script>');
 }
 if(p==='/analytics-frame.js'){
  res.setHeader('Content-Type','text/javascript');
  const source=fs.readFileSync('analytics-frame.js','utf8');
  return res.end(mode==='blocked'?source:source.replace("'https://mc.yandex.ru/metrika/tag.js?id=' + counter","'/probe.js'"));
 }
 if(p==='/probe.js'){
  res.setHeader('Content-Type','text/javascript');
  return res.end(`const pending=ym.a;
   let parentBlocked=false, storageBlocked=false;
   try{void parent.location.href}catch{parentBlocked=true}
   try{void localStorage.length}catch{storageBlocked=true}
   window.ym=(...a)=>fetch('/event',{method:'POST',mode:'no-cors',body:JSON.stringify({a,url:location.href,referrer:document.referrer,parentBlocked,storageBlocked})});
   pending.forEach(args=>ym(...args));`);
 }
 if(p==='/otp')return res.end(otp);
 if(p==='/event'){let body='';for await(const data of req)body+=data;payload.push([body,req.headers.referer]);return res.end()}
 if(p==='/api/discover'&&fail){fail=false;res.writeHead(502);return res.end('{}')}
 if(['/api/discover','/api/search'].includes(p))return res.end(JSON.stringify({items:Array.from({length:6},(_,i)=>({id:i+1,title:'secret-title',release_date:'2020-01-01',status:'Released',genres:[{id:35,name:'комедия'}]}))}));
 if(p==='/'){
  res.setHeader('Content-Security-Policy',"default-src 'self' 'unsafe-inline'; frame-src 'self'");
  res.setHeader('Content-Type','text/html;charset=utf-8');
  const stub=mode==='stub'?`<script>window.calls=[];window.ym=(...a)=>calls.push(fetch('/event',{method:'POST',body:JSON.stringify(a)}))</script>`:'';
  const tag=mode==='off'?'':'<script src="analytics.js" data-counter="123" data-environment="test"></script>';
  return res.end(fs.readFileSync('index.html','utf8').replace('<script',stub+tag+'<script').replace('</body>',`<script>
   (${smoke})().then(()=>Promise.all(window.calls||[])).then(()=>document.title='PASS').catch(e=>document.title='FAIL '+e.message)</script></body>`));
 }
 if(/^\/(app|analytics|catalog-rules|auth|collection|discovery)\.js$/.test(p)||p==='/style.css'){
  res.setHeader('Content-Type',p.endsWith('css')?'text/css':'text/javascript');return res.end(fs.readFileSync(p.slice(1)))}
 res.writeHead(404);res.end();
});
server.listen(0,'127.0.0.1',async()=>{
 try{
 for(mode of ['stub','blocked','off','frame-internal','frame-external']){
  const entry=mode==='frame-internal'?'/app/saved?secret-ref=2':mode==='frame-external'?'/source-secret?secret-ref=2':'/';
  const host=mode==='frame-external'?'localhost':'127.0.0.1';
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'kadr-chrome-'));
  const child=spawn(process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',
   ['--headless','--disable-background-networking','--no-first-run','--user-data-dir='+dir,'--virtual-time-budget=20000','--dump-dom','http://'+host+':'+server.address().port+entry],{windowsHide:true});
  let html='', stderr='';child.stdout.on('data',d=>html+=d);child.stderr.on('data',d=>stderr+=d);
  await new Promise((resolve,reject)=>{child.on('close',resolve);child.on('error',reject)});
  // Chromium profile is disposable and kept in the OS temp directory if still locked.
  try { fs.rmSync(dir,{recursive:true,force:true,maxRetries:3}); } catch {}
  const result=html.match(/<title>(.*?)<\/title>/)?.[1];
  console.log(mode,result);if(!result)console.error(stderr.slice(-3000));assert.equal(result,'PASS');
 }
 const probes=payload.map(([body])=>JSON.parse(body)).filter(x=>!Array.isArray(x));
 assert.equal(probes.filter(x=>x.a[2]==='item_saved_search').length,2);
 const initial=probes.filter(x=>x.a[1]==='hit'&&x.a[2]==='/app/discover');
 assert.deepEqual(initial.map(x=>x.a[3].referer),['/app/saved', 'http://localhost:'+server.address().port]);
 for(const probe of probes){
  assert.equal(new URL(probe.url).pathname,'/analytics-frame');
  assert.equal(new URL(probe.url).search+new URL(probe.url).hash,'');
  assert.equal(probe.referrer,'');
  assert.ok(probe.parentBlocked&&probe.storageBlocked);
 }
 const names=payload.map(([body])=>JSON.parse(body)).filter(Array.isArray).map(x=>x[2]);
 for(const name of ['signup_success','item_saved_search','item_saved_discover','save_undone','operation_failed','first_card_shown'])assert.equal(names.filter(n=>n===name).length,1,name);
 assert.equal(names.filter(n=>n==='login_success').length,2);
 assert.doesNotMatch(JSON.stringify(payload),/private|secret-|@|mode=|kadr_session/);
 for(const [,referrer] of payload)if(referrer)assert.equal(new URL(referrer).search+new URL(referrer).hash,'');
 console.log('Mock requests passed',payload.length);
 }catch(e){console.error(e);process.exitCode=1}finally{server.close();db.close()}
});
