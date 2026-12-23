import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const read=(file)=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
const links=[{name:'Bible EN.epub',url:'https://files.example/en'},{name:'Bible FR.epub',url:'https://files.example/fr'}];
async function run({hash='#session_id=cs_live_SyntheticPilotReference123456',ok=true,data={links},fail=false}={}){
 const box=label=>({dataset:{downloads:label},children:[],append(x){this.children.push(x);}});
 const nodes={'[data-downloads]':[box('Download'),box('Télécharger')],'[data-pending]':[{hidden:false}],'[data-ready]':[{hidden:true}]},requests=[];
 vm.runInNewContext(read('js/payment-downloads.js'),{URLSearchParams,location:{hash},
  document:{querySelectorAll:s=>nodes[s],createElement:()=>({})},
  fetch:async(url)=>{requests.push(url);if(fail)throw new Error('down');return{ok,json:async()=>data};}});
 await new Promise(r=>setImmediate(r));
 return {requests,boxes:nodes['[data-downloads]'],pending:nodes['[data-pending]'][0].hidden,ready:!nodes['[data-ready]'][0].hidden};
}
test('a confirmed order shows both files in both languages',async()=>{
 const r=await run();
 assert.deepEqual(r.requests,['/api/order-download?session_id=cs_live_SyntheticPilotReference123456']);
 assert.deepEqual(r.boxes.map(b=>b.children.map(a=>a.href)),[links.map(l=>l.url),links.map(l=>l.url)]);
 assert.equal(r.boxes[1].children[1].textContent,'Télécharger · Bible FR.epub');
 assert(r.pending&&r.ready);
});
test('without a confirmed order the email message stays',async()=>{
 for(const z of [{ok:false},{fail:true},{data:{links:[]}},{hash:''},{hash:'#session_id=cs_test_abc123456'}]){
  const r=await run(z);assert(!r.pending&&!r.ready);assert.equal(r.boxes[0].children.length,0);
 }
});
test('the order reference is read before the measurement script removes it',()=>{
 const html=read('payment-return.html');
 assert(html.indexOf('/js/payment-downloads.js')<html.indexOf('/js/payment-return.js'));
});
