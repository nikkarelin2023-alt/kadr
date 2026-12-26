const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(require.resolve('playwright',{paths:[path.dirname(process.execPath)+'/..',process.cwd()]}));
const root='https://kadr.invalid';
const assets=new Set(['index.html','style.css','app.js','discovery.js','collection.js','auth.js','catalog-rules.js']);
const movie={id:1,title:'Comedy',media_type:'movie',release_date:'2020-01-01',status:'Released',genres:[{id:35,name:'комедия'}]};

(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
  const page=await browser.newPage({viewport:{width:430,height:850}});
  const requests=[],errors=[];
  let outcome='failure';
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',async route=>{
   const url=new URL(route.request().url()),id=url.pathname.slice(1)||'index.html';
   if(url.origin!==root)return route.abort();
   if(assets.has(id))return route.fulfill({contentType:id.endsWith('js')?'text/javascript':id.endsWith('css')?'text/css':'text/html',body:fs.readFileSync(id)});
   if(id==='api/auth/config'||id==='api/auth/session')return route.fulfill({json:{}});
   if(id==='api/discover'){
    requests.push(url.searchParams.get('mood'));
    if(outcome==='failure')return route.fulfill({status:502,json:{}});
    return route.fulfill({json:{items:outcome==='empty'?[]:[movie],hasMore:false}});
   }
   return route.fulfill({status:404});
  });
  const click=selector=>page.locator(selector).click();
  const selected=()=>page.locator('[data-key=mood][aria-pressed=true]').textContent();
  await page.goto(root);
  await click('#next');
  assert.equal(await selected(),'Без предпочтений');
  assert.equal(await page.locator('[data-key=mood]').count(),7);
  await click('[data-key=mood][data-value=laugh]');
  await click('#next');await click('#back');
  assert.equal(await selected(),'Посмеяться');
  await click('#back');await click('#next');
  assert.equal(await selected(),'Посмеяться');
  outcome='items';
  await click('#next');await click('#next');await click('#next');
  await click('[data-mood-feedback]');
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('kadr-v1')).moodCorrections?.[100000001]?.laugh);
  assert.ok(requests.includes('laugh'));
  await click('#restart');await click('#next');
  assert.equal(await selected(),'Без предпочтений');
  outcome='failure';
  const from=requests.length;
  await click('#next');await click('#next');
  assert.match(await page.locator('.selection-summary').textContent(),/Без предпочтений/);
  await click('#next');await page.locator('#retry').waitFor();
  assert.match(await page.locator('.selection-summary').textContent(),/Без предпочтений/);
  outcome='empty';
  await click('#retry');
  await page.getByRole('heading',{name:'Подходящие варианты закончились'}).waitFor();
  assert.match(await page.locator('.selection-summary').textContent(),/Без предпочтений/);
  outcome='items';
  await click('#edit');await click('#next');await click('#next');await click('#next');await click('#next');
  await page.locator('.deck').waitFor();
  assert.equal(await page.locator('.reason,[data-mood-feedback]').count(),0);
  assert.ok(requests.slice(from).every(value=>value===null));
  assert.ok(await page.evaluate(()=>JSON.parse(localStorage.getItem('kadr-v1')).moodCorrections[100000001].laugh));
  await click('#save');await click('#undo');
  assert.equal(await page.locator('#count').textContent(),'0');
  assert.deepEqual(errors,[]);
  console.log('Optional mood Chrome scenarios passed');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
