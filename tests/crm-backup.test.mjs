import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes,createHash} from 'node:crypto'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {capture,restore,seal,open} from '../scripts/crm-backup.mjs'
import {FakeStore} from './helpers/fake-blobs.mjs'
import {pdfDoc} from '../netlify/functions/cdb-sales.mjs'
import {rights} from '../netlify/functions/_shared/finance-policy.mjs'
const sha=x=>createHash('sha256').update(x).digest('hex')
const doc={ref:'DEV-2026-0001',kind:'Devis',client:'CLIENT FICTIF',address:'Adresse test',email:'test@example.com',date:'2026-12-20',until:'2027-01-02',scope:'Test',terms:'Test',lang:'FR',net:10000,lines:[{label:'Test',qty:1,price:100,sub:10000,rate:[]}]}
const pdf=pdfDoc(doc),hash=sha(pdf),signed=sha(Buffer.from(pdf,'base64'))
async function fixture(){
 const a=new FakeStore(),p=new FakeStore()
 const b={jobs:{a:{total:10000,parts:[10000],proof:'demo',finished:true}},audit:[{id:'ok',job:'a'}],series:{'FAC-2026':1},docs:[{job:'a',ref:'FAC-2026-0001',hash,kind:'full'}],flows:[{bank:'test',type:'confirmed',cents:10000,job:'a',invoice:'FAC-2026-0001'}],flags:{}}
 for(const [k,v] of Object.entries({
  'lead/a':{id:'a',docs:[{ref:doc.ref,key:'k'}],financeLocked:true,financeEvent:'ok'},
  'doc/a/k':{pdf,doc},'finance/commercial/DEV-2026':{last:1},'finance/v1/ledger':b,
  'sw/env/abc':{id:'abc',archive:{sha256:signed}},'sw/file/abc/signed':{sha256:signed,pdf},
  'session/x':{secret:'exclu'},'integration/1':{secret:'exclu'},'hook/private':{secret:'exclu'}
 }))await a.setJSON(k,JSON.stringify(v))
 await a.setJSON('finance/pdf/'+hash,pdf)
 await p.setJSON('list/contacts',JSON.stringify({items:[{name:'Démo'}]}))
 return [a,p]
}
test('Copie chiffrée hors ligne, vérification CLI et restauration sans écriture distante',async()=>{
 const stores=await fixture(),writes=stores.map(s=>s.writes),key=randomBytes(32)
 const data=await capture(stores)
 assert.ok(!JSON.stringify(data).includes('exclu'))
 const bytes=seal(data,key)
 assert.ok(!bytes.includes('CLIENT FICTIF'))
 const {sales,prospects,summary}=open(bytes,key)
 assert.equal(summary.leads,1)
 assert.equal(sales.get('doc/a/k').pdf,pdf)
 assert.equal(prospects.get('list/contacts').items[0].name,'Démo')
 assert.ok(rights(sales.get('finance/v1/ledger'),'a').deliver)
 assert.deepEqual(stores.map(s=>s.writes),writes)
 const dir=mkdtempSync(join(tmpdir(),'cdb-test-'))
 try{
  const path=join(dir,'copy.cdb')
  writeFileSync(path,bytes,{mode:0o600})
  const result=execFileSync(process.execPath,['scripts/crm-backup.mjs','verify',path],{env:{CDB_BACKUP_KEY:key.toString('hex')}})
  assert.deepEqual(JSON.parse(result),summary)
 }finally{rmSync(dir,{recursive:true})}
})
test('Clé différente et fichier tronqué refusés',async()=>{
 const k=randomBytes(32),bytes=seal(await capture(await fixture()),k)
 assert.throws(()=>open(bytes,randomBytes(32)))
 assert.throws(()=>open(bytes.subarray(0,-1),k))
})
test('Refus de documents manquants ou altérés et de compteurs incomplets',async()=>{
 const data=await capture(await fixture())
 for(const key of ['finance/pdf/'+hash,'sw/file/abc/signed','doc/a/k','finance/commercial/DEV-2026','finance/v1/ledger']){
  assert.throws(()=>restore({...data,entries:data.entries.filter(e=>e[1]!==key)}))
 }
 for(const change of [b=>b.series['FAC-2026']=0,b=>b.flows.push(b.flows[0]),b=>b.audit=[]]){
  const copy=structuredClone(data),e=copy.entries.find(e=>e[1]==='finance/v1/ledger'),b=JSON.parse(e[2])
  change(b);e[2]=JSON.stringify(b);assert.throws(()=>restore(copy))
 }
 data.entries.find(e=>e[1]==='finance/pdf/'+hash)[2]+='abc'
 assert.throws(()=>restore(data))
})
test('Une modification concurrente invalide la capture',async()=>{
 const dbs=await fixture(),db=dbs[1],get=db.getWithMetadata.bind(db)
 db.getWithMetadata=async key=>{const value=await get(key);await db.setJSON(key,'{}');return value}
 await assert.rejects(capture(dbs),/modifiées/)
})
