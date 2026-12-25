const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('analytics-frame.js','utf8');
const address = 'https://kadr.example/analytics-frame';
const origin = new URL(address).origin;
const options = {defer:true,clickmap:false,trackLinks:false,webvisor:false,trackHash:false,
  accurateTrackBounce:false,ecommerce:false,disableYtm:true,sendTitle:false};

function frame({direct=false,href=address,referrer=''}={}) {
  const scripts = [], messages = [];
  let onMessage;
  const window = {addEventListener(_,callback){onMessage=callback}};
  const parent = direct ? window : {postMessage(...args){messages.push(args)}};
  const location = new URL(href);
  vm.runInNewContext(source,{window,parent,location,document:{referrer,
    currentScript:{dataset:{counter:'123'}},createElement:()=>({}),head:{append:script=>scripts.push(script)}}});
  return {scripts,messages,window,location,send(data,overrides){
    onMessage?.({source:parent,origin,data,...overrides});
  }};
}

for (const input of [{direct:true},{direct:true,href:address+'#synthetic'},
  {href:address+'#synthetic'},{href:address+'?synthetic=1'},{referrer:origin+'/synthetic'}]) {
  const probe = frame(input);
  probe.send(['init',options]);
  assert.equal(probe.messages.length,0);
  assert.equal(probe.scripts.length,0);
}
const clean = frame();
assert.deepEqual(clean.messages,[['kadr-metrica-ready',origin]]);
clean.send(['reachGoal','quiz_started',{}]);
clean.send(['init',options],{origin:'https://other.example'});
clean.send(['init',options],{source:{}});
clean.send(['init']);
clean.send(['init',{...options,webvisor:true}]);
clean.send(['init',{...options,url:'https://other.example/?synthetic'}]);
assert.equal(clean.scripts.length,0);
assert.equal(clean.window.ym,undefined);
clean.location.hash='synthetic';
clean.send(['init',options]);
assert.equal(clean.scripts.length,0);
clean.location.hash='';
clean.send(['init',options]);
clean.send(['init',options]);
clean.send(['hit','/app/discover',{}]);
assert.equal(clean.scripts.length,1);
assert.equal(clean.window.ym.a.length,2);
assert.equal(clean.window.ym.a[0][1],'init');
assert.equal(clean.window.ym.a[1][1],'hit');
console.log('Frame startup guard passed');
