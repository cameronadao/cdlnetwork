import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const script=readFileSync(new URL('../js/payment-return.js',import.meta.url),'utf8');
const item={item_id:'the-bible-explained-a-complete-guide-to-the-66-books',price:6.99,quantity:1};
const purchase={transaction_id:'cdb_'+'a'.repeat(64),value:6.99,currency:'EUR',items:[item]};
const hash='#session_id=cs_live_SyntheticPilotReference123456';
function run({analytics=true,fragment=hash,origin='https://cdbprojects.com',response=purchase,store=new Map(),load=true,revoke=false}={}){
 const window={}, requests=[],urls=[],scripts=[];
 const cookie=()=> 'eu-consent='+encodeURIComponent(JSON.stringify({version:1,analytics,changedAt:new Date().toISOString()}));
 const document={get cookie(){return cookie();},createElement:()=>({}),head:{append(el){scripts.push(el.src);if(revoke)analytics=false;queueMicrotask(()=>load?el.onload():el.onerror());}}};
 const localStorage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)};
 const context={
  window,document,URLSearchParams,AbortSignal,URL,setTimeout,clearTimeout,
  location:{origin,hash:fragment,search:'',pathname:'/payment-return.html'},
  history:{replaceState(...x){urls.push(x.at(-1));}},localStorage,
  navigator:{locks:{request:async(_,f)=>f()}},
  fetch:async(...a)=>{requests.push(a);return{ok:!!response,json:async()=>({purchase:response})};}
 };
 Object.defineProperty(context,'gtag',{get:()=>window.gtag});
 vm.runInNewContext(script,context);
 return new Promise(r=>setImmediate(()=>r({window,store,requests,urls,scripts,events:window.dataLayer?.map(x=>[...x]).filter(x=>x[0]==='event')||[]})));
}
test('only allowlisted GA4 purchase payload, clean URL and replay suppression',async()=>{
 const r=await run();
 assert.deepEqual(r.urls,['/payment-return.html']);assert.equal(r.requests.length,1);assert.equal(r.scripts.length,1);
 assert.equal(r.events.length,1); assert.equal(r.events[0][1],'purchase');
 assert.match(r.events[0][2].transaction_id,/^cdb_/);
 assert.doesNotMatch(JSON.stringify(r.events),/cs_live_/);
 assert.equal(r.events[0][2].page_location,'https://cdbprojects.com/payment-return.html');
 assert.equal((await run({store:r.store})).events.length,0);
 assert.equal((await run({fragment:'',store:r.store})).requests.length,0);
});
test('refusal, no return, preview and wrong mode never fetch Stripe or load Google',async()=>{
 for(const z of [{analytics:false},{fragment:''},{fragment:'#session_id=cs_test_synthetic'},{origin:'https://demo.netlify.app'}]){
  const r=await run(z);assert.equal(r.requests.length,0);assert.equal(r.scripts.length,0);assert.equal(r.events.length,0);
 }
});
test('server did not confirm, invalid response, Google blocked or consent withdrawn do not emit',async()=>{
 for(const z of [{response:null},{response:{...purchase,value:19}},{load:false},{revoke:true}]){
  const r=await run(z);assert.equal(r.events.length,0);assert.equal(r.store.size,0);
 }
});
