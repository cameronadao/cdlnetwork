import test from 'node:test'
import assert from 'node:assert/strict'
import '../js/finance.js'
import {financeRows,blank,guard} from '../netlify/functions/_shared/finance.mjs'
import {legalSettings} from '../netlify/functions/_shared/finance-legal.mjs'
import {FakeStore} from './helpers/fake-blobs.mjs'
const {inventory}=CDBFinance
const doc={kind:'Devis',ref:'DEV-A',net:10001,advance:5001,balance:5000}
const row={id:'a',stage:'Signé',docs:[doc,{...doc,kind:'Contrat',ref:'CTR-A'}]}
test('Inventaire local des anciens dossiers sans migration, y compris les archives',()=>{
 const records=[{...row,archived:true,payments:{x:{status:'paid',secret:'private'}}},{...row,id:'b',stage:'Test'},{...row,id:'c',deleted:true},{...row,id:'d',stage:'Contacté'}]
 const before=structuredClone(records)
 const items=inventory(records,blank())
 assert.equal(items.length,1)
 assert.equal(items[0].stage,'Archivé')
 assert.match(items[0].issues.join(),/historique/)
 assert.ok(!JSON.stringify(items).includes('private'))
 assert.deepEqual(records,before)
})
test('Détection des références dupliquées et paiements non compatibles',()=>{
 const records=[row,{...row,id:'b',docs:[{...doc,advance:3000},row.docs[1]]}]
 const items=inventory(records,blank())
 assert.ok(items.every(i=>i.issues.includes('Référence en double')))
 assert.ok(items[1].issues.includes('Échéancier à vérifier'))
 assert.ok(!items[0].issues.includes('Échéancier à vérifier'))
})
test('Une réservation incomplète ne débloque ni la projection ni la livraison',async()=>{
 const b=blank(),db=new FakeStore()
 b.jobs.a={total:10001,parts:[10001],proof:'demo',finished:true,quote:'DEV-A',contract:'CTR-A'}
 b.flows.push({job:'a',type:'confirmed',cents:10001})
 const r={...row,financeLocked:true,financeEvent:'absent'}
 await db.setJSON('finance/v1/ledger',b)
 const projected=await financeRows(db,[r])
 assert.equal(projected[0].finance,undefined)
 assert.equal(inventory(projected,b).length,1)
 await assert.rejects(guard(db,r,{action:'project',project:'Livré'}))
 assert.equal(db.writes,1)
})
test('Une ancienne configuration ne suffit pas pour autoriser la comptabilisation',()=>{
 const old={enabled:true,seriesVerified:true,eInvoicingChecked:true,siret:'98933709200013',identityVerified:true,franchise293B:true}
 assert.equal(legalSettings(JSON.stringify(old)).ready,false)
})
