const assert=require('node:assert/strict'),{Readable}=require('node:stream');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createAccountHandler}=require('./account.cjs'),{SQLiteRepository}=require('./database.cjs');
async function call(handler,route,{method='GET',body,cookie,origin='http://localhost:8080'}={}){const req=Readable.from(body===undefined?[]:[Buffer.from(JSON.stringify(body))]);req.method=method;req.socket={remoteAddress:'127.0.0.1'};req.headers={host:'localhost:8080',origin,'content-type':'application/json',cookie};const res={writeHead(status,headers){this.status=status;this.headers=headers},end(data){this.data=JSON.parse(data)}};await handler(req,res,new URL(route,'http://localhost:8080'));return res}
(async()=>{
 const db=new SQLiteRepository(':memory:');let delivery;
 const env={SMTP_HOST:'smtp.example.com',SMTP_USER:'test',SMTP_PASS:'test',SMTP_FROM:'test@example.com',NODE_ENV:'production',APP_ORIGIN:'http://localhost:8080'};
 const handler=createAccountHandler({repository:db,env,sendCode:async(email,code)=>{delivery={email,code}}});
 assert.equal((await call(handler,'/api/health')).status,200);
 assert.equal((await call(handler,'/api/auth/code',{method:'POST',body:{email:'test@example.com'},origin:'https://evil.example'})).status,403);assert.equal(delivery,undefined);
 assert.equal((await call(handler,'/api/auth/code',{method:'POST',body:{email:'test@example.com'}})).status,200);assert(/^\d{6}$/.test(delivery.code));
 const code=delivery.code;const verify=await call(handler,'/api/auth/verify',{method:'POST',body:{email:delivery.email,code}});assert.equal(verify.status,200);assert.equal(verify.data.created,true);assert(!JSON.stringify(verify.data).includes(code));const cookie=verify.headers['Set-Cookie'].split(';')[0];assert(verify.headers['Set-Cookie'].includes('HttpOnly'));assert(verify.headers['Set-Cookie'].includes('Secure'));
 assert.equal((await call(handler,'/api/auth/verify',{method:'POST',body:{email:delivery.email,code}})).status,400);
 const row={id:42,user_id:'other-user',status:'saved',rating:null,corrections:{light:true},card:{id:42,title:'<script>bad</script>',type:'movie',countryCodes:['RU'],score:'<img>'}};
 assert.equal((await call(handler,'/api/account/items',{method:'POST',cookie,body:{changes:[row]}})).status,200);
 const a=(await call(handler,'/api/account/items',{cookie})).data.items;assert.equal(a[0].user_id,verify.data.user.id);assert(!a[0].card.title.includes('<script>'));assert.equal(a[0].card.score,null);
 db.issueCode('second@example.com','234567');const second=await call(handler,'/api/auth/verify',{method:'POST',body:{email:'second@example.com',code:'234567'}});assert.equal(second.status,200);const cookie2=second.headers['Set-Cookie'].split(';')[0];assert.equal((await call(handler,'/api/account/items',{cookie:cookie2})).data.items.length,0);
 assert.equal((await call(handler,'/api/account/items')).status,401);
 await call(handler,'/api/auth/logout',{method:'POST',cookie,body:{}});assert.equal((await call(handler,'/api/auth/session',{cookie})).data.user,null);assert((await call(handler,'/api/auth/session',{cookie:cookie2})).data.user);
 db.issueCode('attempts@example.com','333333');for(let i=0;i<5;i++)assert.equal(db.verifyCode('attempts@example.com','000000'),null);assert.equal(db.verifyCode('attempts@example.com','333333'),null);
 db.issueCode('expired@example.com','444444',1000);assert.equal(db.verifyCode('expired@example.com','444444',601001),null);
 db.issueCode(delivery.email,'123456');
 assert.equal(db.verifyCode(delivery.email,'123456').created,false);
 const before=db.items(verify.data.user.id).length;assert.throws(()=>db.saveItems(verify.data.user.id,[{item_id:99,status:'saved',rating:null,corrections:{},card:null},{item_id:100,status:'INVALID',rating:null,corrections:{},card:null}]));assert.equal(db.items(verify.data.user.id).length,before);db.close();
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'kadr-sqlite-test-')),file=path.join(dir,'source.sqlite'),backup=path.join(dir,'backup.sqlite');let persistent,restored;
 try{persistent=new SQLiteRepository(file);persistent.issueCode('persist@example.com','555555');const login=persistent.verifyCode('persist@example.com','555555');persistent.saveItems(login.user.id,[{item_id:7,status:'saved',rating:'like',corrections:{light:true},card:{id:7,title:'Кино 🎬'}}]);assert(persistent.limit('limit',1,10000));assert(!persistent.limit('limit',1,10000));await persistent.backup(backup);persistent.close();persistent=new SQLiteRepository(file);assert(persistent.session(login.token));assert.equal(persistent.items(login.user.id)[0].card.title,'Кино 🎬');assert.equal(persistent.db.prepare('SELECT count(*) AS n FROM schema_migrations').get().n,1);restored=new SQLiteRepository(backup);assert.equal(restored.items(login.user.id).length,1);assert.equal(restored.db.prepare('PRAGMA quick_check').get().quick_check,'ok');assert.equal(restored.db.prepare('SELECT count(*) AS n FROM sessions WHERE token_hash=?').get(login.token).n,0)}finally{persistent?.close();restored?.close();for(const name of fs.readdirSync(dir))fs.unlinkSync(path.join(dir,name));fs.rmdirSync(dir)}
 const noMail=createAccountHandler({repository:new SQLiteRepository(':memory:'),env:{}});assert.equal((await call(noMail,'/api/auth/config')).data.configured,false);assert.equal((await call(noMail,'/api/auth/code',{method:'POST',body:{email:'a@example.com'}})).status,503);noMail.close();
 console.log('Passed: SQLite migration/restart/backup, user isolation, atomic rollback, hashed sessions, OTP expiry/replay/attempt limits, CSRF, SMTP-unconfigured state');
})().catch(error=>{console.error(error);process.exitCode=1});
