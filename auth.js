const account={configured:false,checked:false,user:null,sessionUser:null,busy:false,error:'',email:'',codeSent:false,resendAt:0,syncing:false,syncError:'',baseline:new Map(),timer:null,version:0,imported:false};
const guestPersist=persist;
let accountDialog=null,authTimer=null;
function cloneState(value){return JSON.parse(JSON.stringify(value))}
function blankState(){return {saved:[],watched:[],ratings:{},entries:{},moodCorrections:{}}}
function readGuest(){try{return {...blankState(),...JSON.parse(localStorage.getItem('kadr-v1')||'{}')}}catch{return blankState()}}
function rowsFor(value){const rows=new Map();const ids=new Set([...value.saved,...value.watched,...Object.keys(value.ratings),...Object.keys(value.moodCorrections||{})].map(Number));for(const id of ids)rows.set(id,{id,status:value.watched.includes(id)?'watched':value.saved.includes(id)?'saved':null,rating:value.ratings[id]||null,corrections:value.moodCorrections?.[id]||{},card:value.entries[id]||films.find(f=>f.id===id)||null});return rows}
function stateFromRows(rows){const out=blankState();rows.forEach(row=>{if(row.status==='saved')out.saved.push(row.item_id);if(row.status==='watched')out.watched.push(row.item_id);if(row.rating)out.ratings[row.item_id]=row.rating;if(row.card)out.entries[row.item_id]=row.card;if(Object.keys(row.corrections||{}).length)out.moodCorrections[row.item_id]=row.corrections});return out}
async function accountApi(path,body){const response=await fetch(path,{method:body===undefined?'GET':'POST',credentials:'same-origin',headers:body===undefined?{}:{'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});const data=await response.json();if(!response.ok)throw Object.assign(Error(data.error||'Не удалось выполнить запрос'),{status:response.status});return data}
function updateAccountButton(){const b=document.querySelector('#account-button');b.textContent=account.sessionUser?'Я':'Войти';b.title=account.sessionUser?.email||'Войти по почте';b.setAttribute('aria-label',account.sessionUser?'Открыть аккаунт':'Войти в аккаунт');document.querySelector('footer span').textContent=account.user?'Коллекция синхронизируется с аккаунтом':'Гостевой режим · списки в этом браузере';document.querySelector('#count').textContent=state.saved.length}
persist=function(){
 if(!account.user){guestPersist();return}
 localStorage.setItem('kadr-account-'+account.user.id,JSON.stringify(state));updateAccountButton();clearTimeout(account.timer);account.timer=setTimeout(syncAccount,500);
};
async function loadAccount(user){
 const result=await accountApi('/api/account/items');const switching=account.user?.id!==user.id;account.version++;account.user=user;account.sessionUser=user;state=stateFromRows(result.items);Object.values(state.entries).forEach(f=>{const i=films.findIndex(x=>x.id===f.id);if(i<0)films.push(f);else films[i]=f});account.baseline=rowsFor(state);if(switching){generation++;loading=false;started=false;queue=[];index=0;swipeHistory=[];step=0;mood=''}localStorage.setItem('kadr-account-'+user.id,JSON.stringify(state));updateAccountButton();if(!listEditorOpen)render();
}
async function authRequest(operation,path,body){
 const metrics=globalThis.kadrMetrics,data=metrics?.capture('account');
 let result;
 try{result=await accountApi(path,body)}
 catch(error){metrics?.failure(operation,error,data);throw error}
 if(operation==='code')metrics?.code(data);
 else metrics?.session(result.user,{screen:data?.screen,created:result.created});
 return result;
}
async function syncAccount(){
 if(!account.user||account.syncing)return;const version=account.version;account.syncing=true;account.syncError='';
 try{const current=rowsFor(state),ids=new Set([...current.keys(),...account.baseline.keys()]);const changes=[];for(const id of ids){const row=current.get(id)||{id,status:null,rating:null,corrections:{},card:account.baseline.get(id)?.card||null};if(JSON.stringify(row)!==JSON.stringify(account.baseline.get(id)))changes.push(row)}
  const metrics=globalThis.kadrMetrics, snapshot=metrics?.snapshot(changes);
  for(let i=0;i<changes.length;i+=50){
   const batch=changes.slice(i,i+50),events=snapshot?.slice(i,i+50);
   try{await accountApi('/api/account/items',{changes:batch})}
   catch(error){
    if(version===account.version){metrics?.settle(events,error);metrics?.discard(snapshot.slice(i+50))}
    throw error
   }
   if(version!==account.version)return;
   metrics?.settle(events);
   batch.forEach(row=>account.baseline.set(row.id,cloneState(row)))}
 }catch(error){if(version===account.version){account.syncError=error.message;toast('Изменения пока не сохранены. Открой аккаунт, чтобы повторить.')} }
 finally{account.syncing=false;if(accountDialog?.open)drawAccount();if(account.user&&!account.syncError&&version===account.version){const current=rowsFor(state);if([...account.baseline].some(([id,row])=>row.status&&!current.has(id))||[...current].some(([id,row])=>JSON.stringify(row)!==JSON.stringify(account.baseline.get(id))))account.timer=setTimeout(syncAccount,500)}}
}
function showAccount(){if(accountDialog?.open)return;account.error='';accountDialog=document.createElement('dialog');accountDialog.className='account-dialog';accountDialog.setAttribute('aria-labelledby','account-dialog-title');document.body.append(accountDialog);accountDialog.addEventListener('close',()=>{clearInterval(authTimer);accountDialog.remove();accountDialog=null});drawAccount();accountDialog.showModal();authTimer=setInterval(()=>{const button=accountDialog?.querySelector('#resend-code');if(button){const seconds=Math.max(0,Math.ceil((account.resendAt-Date.now())/1000));button.disabled=account.busy||seconds>0;button.textContent=seconds?'Повторить через '+seconds+' с':'Отправить код ещё раз'}},1000)}
function drawAccount(){
 if(!accountDialog)return;const guest=readGuest();const importCount=new Set([...guest.saved,...guest.watched]).size;
 accountDialog.innerHTML=`<button class="secondary account-close" id="account-close" type="button" aria-label="Закрыть">${uiIcon('skip')}</button><h2 id="account-dialog-title">${account.sessionUser?'Твой аккаунт':'Войти в «Кадр»'}</h2>${account.sessionUser?`<p>${escapeHtml(account.sessionUser.email)}</p><p role="status">${account.syncing?'Сохраняем изменения…':account.syncError?escapeHtml(account.syncError):account.user?'Коллекция подключена к аккаунту.':'Не удалось загрузить коллекцию.'}</p>${!account.user?'<button class="primary" id="reload-account">Повторить загрузку</button>':''}${account.user&&importCount&&!account.imported?`<section class="account-import"><p>В этом браузере есть гостевая коллекция: ${importCount} карточек. Перенести её в аккаунт?</p><button class="primary" id="import-guest">Перенести коллекцию</button></section>`:''}${account.syncError?'<button class="secondary" id="retry-sync">Повторить сохранение</button>':''}<button class="secondary" id="logout-account" ${account.busy||account.syncing||account.syncError?'disabled':''}>Выйти</button>`:!account.checked?'<p>Проверяем подключение…</p>':!account.configured?'<p>База SQLite готова. Осталось подключить отправку писем по SMTP, чтобы получать коды для входа.</p><p>Подборки и гостевая коллекция доступны уже сейчас.</p><label for="account-email-preview">Почта</label><input id="account-email-preview" type="email" placeholder="you@example.com" disabled><button class="primary" disabled>Получить код</button>':`<p>Сохраняй фильмы и оценки между устройствами. Пароль не нужен.</p><form id="account-form">${!account.codeSent?'<label for="account-email">Почта</label><input id="account-email" type="email" autocomplete="email" required maxlength="254" value="'+escapeHtml(account.email)+'" placeholder="you@example.com">':'<p>Код отправлен на '+escapeHtml(account.email)+'. Проверь также папку «Спам».</p><label for="account-code">Код из письма</label><input id="account-code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" minlength="6" maxlength="6" required placeholder="Код">'}<button class="primary" ${account.busy?'disabled':''}>${account.busy?'Подожди…':account.codeSent?'Войти':'Получить код'}</button></form>${account.codeSent?'<button class="secondary" id="resend-code" disabled>Отправить код ещё раз</button><button class="secondary" id="change-email">Другая почта</button>':''}`}<p class="account-error" role="alert">${escapeHtml(account.error)}</p>`;
 accountDialog.querySelector('#account-close').onclick=()=>accountDialog.close();
 accountDialog.querySelector('#account-form')?.addEventListener('submit',async e=>{e.preventDefault();if(account.busy)return;if(!account.codeSent){account.email=accountDialog.querySelector('#account-email').value.trim();return sendCode()}const code=accountDialog.querySelector('#account-code').value;await accountAction(async()=>{const result=await authRequest('verify','/api/auth/verify',{email:account.email,code});account.sessionUser=result.user;await loadAccount(result.user)})});
 accountDialog.querySelector('#resend-code')?.addEventListener('click',sendCode);accountDialog.querySelector('#change-email')?.addEventListener('click',()=>{account.codeSent=false;account.error='';drawAccount()});
 accountDialog.querySelector('#reload-account')?.addEventListener('click',()=>accountAction(()=>loadAccount(account.sessionUser)));
 accountDialog.querySelector('#retry-sync')?.addEventListener('click',syncAccount);
 accountDialog.querySelector('#import-guest')?.addEventListener('click',()=>{const guest=readGuest();for(const row of rowsFor(guest).values()){if(state.watched.includes(row.id)||state.saved.includes(row.id))continue;if(row.status){globalThis.kadrMetrics?.forget(row.id);state[row.status].push(row.id)}if(row.card)state.entries[row.id]=row.card;if(row.rating)state.ratings[row.id]=row.rating;if(Object.keys(row.corrections).length)state.moodCorrections[row.id]=row.corrections}account.imported=true;Object.values(state.entries).forEach(f=>{if(!films.some(x=>x.id===f.id))films.push(f)});persist();render();drawAccount()});
 accountDialog.querySelector('#logout-account')?.addEventListener('click',()=>accountAction(async()=>{await syncAccount();if(account.syncError)throw Error('Сначала сохрани изменения в аккаунте');await accountApi('/api/auth/logout',{});globalThis.kadrMetrics?.session(null);localStorage.removeItem('kadr-account-'+account.sessionUser.id);account.version++;account.user=null;account.sessionUser=null;account.imported=false;state=readGuest();generation++;loading=false;started=false;step=0;mood='';queue=[];index=0;swipeHistory=[];page='discover';updateAccountButton();render()}));
}
async function accountAction(action){account.busy=true;account.error='';drawAccount();try{await action()}catch(error){account.error=error.message}finally{account.busy=false;drawAccount()}}
async function sendCode(){if(account.busy||Date.now()<account.resendAt)return;await accountAction(async()=>{await authRequest('code','/api/auth/code',{email:account.email});account.codeSent=true;account.resendAt=Date.now()+60000})}
async function initializeAccount(){try{const config=await accountApi('/api/auth/config');account.configured=config.configured;{const result=await accountApi('/api/auth/session');globalThis.kadrMetrics?.session(result.user);if(result.user){account.sessionUser=result.user;await loadAccount(result.user)}}}catch(error){account.error=error.message}finally{account.checked=true;updateAccountButton();if(accountDialog?.open)drawAccount()}}
document.querySelector('#account-button').onclick=showAccount;
document.addEventListener('visibilitychange',async()=>{if(document.visibilityState==='visible'&&account.user&&!account.busy&&!accountDialog?.open){await syncAccount();if(!account.syncError)try{await loadAccount(account.user)}catch{}}});
initializeAccount();
