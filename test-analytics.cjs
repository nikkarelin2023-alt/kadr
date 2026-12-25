const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const calls=[], listeners={};
const el={classList:{toggle(){},remove(){}},querySelector(){return el},querySelectorAll(){return []},addEventListener(){},append(){},setAttribute(){}};
const ctx=vm.createContext({document:{visibilityState:'visible',currentScript:{dataset:{counter:'123',environment:'test'}},
 referrer:'https://outside.test/',addEventListener:(k,v)=>listeners[k]=v,createElement:()=>({}),querySelector:()=>el,querySelectorAll:()=>[],body:el},
 window:{ym:(...args)=>calls.push(args)},location:{pathname:'/',origin:'http://localhost'},URL,
 localStorage:{getItem(){},setItem(){}},queueMicrotask,URLSearchParams,CatalogRules:require('./catalog-rules.js'),setTimeout(){},clearTimeout(){}});
const run=s=>vm.runInContext(s,ctx);
for(const file of ['analytics.js','app.js','discovery.js','collection.js','auth.js'])
 run(fs.readFileSync(file,'utf8').split("document.querySelector('#account-button').onclick")[0]);
const count=name=>calls.filter(c=>c[2]===name).length;
(async()=>{
 run(`render();page='search';render();render();page='discover';render();
 toast=render=()=>{}; kadrMetrics.session(null);
 queue=films.slice();act('save');undoSwipe();
 ok=async()=>({ok:true,json:async()=>({items:[],ok:true,user:{id:'private'},created:true})});
 fetch=ok`);
 assert.equal(calls.filter(c=>c[1]==='init').length,1);
 assert.equal(calls.filter(c=>c[1]==='hit').length,3);
 assert.equal(count('item_saved_discover'),1);assert.equal(count('save_undone'),1);
 await run("authRequest('code','/api/auth/code',{})");
 await run("authRequest('verify','/api/auth/verify',{})");
 await run("loadAccount({id:'private'})");
 run("queue=films.slice();act('save');undoSwipe()");
 await run('syncAccount()');
 assert.equal(count('item_saved_discover'),1);
 run("act('save');fetch=()=>new Promise(r=>release=r);flight=syncAccount();undoSwipe()");
 await run("fetch=ok;release(ok());flight");
 await run('syncAccount()');
 assert.equal(count('item_saved_discover'),2);assert.equal(count('save_undone'),2);
 run("page='search';rememberItem(films[1],'saved');page='discover';fetch=async()=>({ok:false,status:429,json:async()=>({error:'private'})})");
 await run('syncAccount()');assert.equal(count('item_saved_search'),0);
 assert.equal(calls.at(-1)[3].error_class,'rate_limited');
 await run('fetch=ok;syncAccount()');
 assert.equal(calls.at(-1)[3].screen,'search');
 run("rememberItem(films[1],'saved');state.saved.push(9900);for(let id=500;id<555;id++)rememberItem({id},'saved')");
 await run('syncAccount()');await run('syncAccount()');
 assert.equal(count('item_saved_search'),56);
 run("rememberItem({id:900},'saved');fetch=()=>new Promise(r=>release=r);flight=syncAccount();account.version++;kadrMetrics.session(null)");
 await run("release(ok());flight");
 assert.equal(count('item_saved_search'),56);
 run("document.visibilityState='hidden';kadrMetrics.session({});kadrMetrics.quiz();kadrMetrics.quiz();started=true;kadrMetrics.start(generation);kadrMetrics.screen()");
 assert.equal(count('first_card_shown'),0);
 ctx.document.visibilityState='visible';listeners.visibilitychange();listeners.visibilitychange();
 for(const name of ['login_success','signup_success','auth_code_requested','quiz_started','discovery_requested','first_card_shown','operation_failed'])assert.equal(count(name),1,name);
 assert.equal(count('auth_session_confirmed'),2);
 assert.equal(count('item_saved'),0);
 assert.doesNotMatch(JSON.stringify(calls),/private|9900|@|film_id/);
 for(const [,method,,params] of calls)if(method==='reachGoal')
   for(const key of Object.keys(params))assert.ok(['schema_version','release','environment','screen','source','auth_mode','operation','error_class'].includes(key));
 run("window.ym=()=>{throw Error()};kadrMetrics.session(null);account.user=null;rememberItem({id:999},'saved')");
 assert.ok(run('state.saved.includes(999)'));
 console.log('Analytics VM passed');
})().catch(e=>{console.error(e);process.exitCode=1});
