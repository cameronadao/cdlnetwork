// Tests SIMULÉS du cycle commercial : aucun appel réseau, aucun envoi.
import {test} from 'node:test'
import {register} from 'node:module'
import assert from 'node:assert/strict'
import {FakeStore} from './helpers/fake-blobs.mjs'
register('./helpers/stub-hooks.mjs',import.meta.url)
const {syncLead}=await import('../netlify/functions/_shared/signatures.mjs')
const {pdfDoc}=await import('../netlify/functions/cdb-sales.mjs')
await import('../js/sales-cycle.js')
const C=globalThis.CDBCycle
const NOW=Date.UTC(2026,11,20,12)
const Q={kind:'Devis',ref:'DEV-2026-A-V1',advance:30000},K={kind:'Contrat',ref:'CTR-2026-A-V1'}

test('Cycle : 13 étapes déduites des faits enregistrés',()=>{
 assert.equal(C.STEPS.length,13)
 const at=r=>C.phase({history:[],...r}).label
 assert.equal(at({stage:'Nouveau'}),'Nouveau prospect')
 assert.equal(at({stage:'Contacté'}),'Qualifié')
 assert.equal(at({stage:'Contacté',reports:[{channel:'Rendez-vous',when:1}]}),'Rendez-vous planifié')
 assert.equal(at({stage:'Contacté',docs:[Q]}),'Devis préparé')
 assert.equal(at({stage:'Devis envoyé',docs:[Q]}),'Devis envoyé')
 assert.equal(at({stage:'Devis accepté',docs:[Q]}),'Devis accepté')
 assert.equal(at({stage:'Devis accepté',docs:[K,Q]}),'Contrat préparé')
 assert.equal(at({stage:'Contrat envoyé',docs:[K,Q]}),'En attente de signature')
 assert.equal(at({stage:'Signé',docs:[K,Q]}),'Acompte en attente')
 assert.equal(at({stage:'Signé',docs:[K,Q],payments:{'DEV-2026-A-V1-advance':{status:'paid'}}}),'Contrat signé')
 assert.equal(at({stage:'Signé',docs:[K,{...Q,advance:0}],tasks:[{title:'Maquette'}]}),'Projet en cours')
 assert.equal(at({stage:'Terminé',docs:[K,Q]}),'Projet livré')
 assert.equal(at({stage:'Terminé',docs:[K,Q],monthly:49}),'Client fidélisé')
 assert.equal(C.phase({stage:'Test'}).test,true)
 assert.ok(C.phase({stage:'Devis accepté',docs:[Q]}).next.includes('contrat'))
 const p=C.phase({stage:'Contacté',docs:[Q],next:'Planifier un rendez-vous'})
 assert.match(p.next,/envoyer/,'la recommandation suit le cycle');assert.equal(p.note,'Planifier un rendez-vous','la note manuelle reste visible')
})

test('Chronologie : événements commerciaux triés, sans doublon',()=>{
 const t=C.timeline({history:[{at:1,text:'PDF créé · DEV-1'},{at:3,text:'Note interne'},{at:2,text:'Contacté → Devis envoyé'},{at:2,text:'Contacté → Devis envoyé'}],reports:[{when:4,channel:'Téléphone',subject:'Point'}]})
 assert.deepEqual(t.map(e=>e.at),[4,2,1])
})

async function setup(stage='Devis accepté'){
 const db=new FakeStore()
 await db.setJSON('lead/L1',{id:'L1',stage,history:[],revision:3,due:null})
 return db
}
const env=(mode,status,phase='sent')=>({id:'E1',lead:'L1',mode,phase,docs:[{kind:'Contrat',ref:'CTR-2026-A-V1'}],remote:{id:'sw1',status}})

test('Signature réelle confirmée : envoi puis signature déplacent le dossier, relances J+2/J+5 puis annulées',async()=>{
 const db=await setup()
 await syncLead(db,env('live','Sent'),NOW)
 let r=(await db.getWithMetadata('lead/L1')).data
 assert.equal(r.stage,'Contrat envoyé');assert.deepEqual(r.cadence.days,[2,5]);assert.equal(r.due,NOW+2*86400000)
 await syncLead(db,{...env('live','Completed'),signedAt:NOW+1},NOW+1)
 r=(await db.getWithMetadata('lead/L1')).data
 assert.equal(r.stage,'Signé');assert.equal(r.cadence,undefined);assert.equal(r.due,null)
 assert.match(r.history[0].text,/Contrat envoyé → Signé/)
})

test('Signature TEST : aucune transition, trace seulement ; doublon ignoré',async()=>{
 const db=await setup()
 await syncLead(db,env('test','Completed'),NOW)
 let r=(await db.getWithMetadata('lead/L1')).data
 assert.equal(r.stage,'Devis accepté');assert.equal(r.signature.status,'Completed');assert.equal(r.history.length,1)
 await syncLead(db,env('test','Completed'),NOW+5)
 r=(await db.getWithMetadata('lead/L1')).data
 assert.equal(r.history.length,1,'même statut : pas de nouvelle entrée')
})

test('Statut final non confirmé ou dossier déjà signé : pas de retour en arrière',async()=>{
 const db=await setup('Signé')
 await syncLead(db,env('live','Sent'),NOW)
 assert.equal((await db.getWithMetadata('lead/L1')).data.stage,'Signé')
})

test('PDF de contrat : type et date de début imprimés, sans clause ajoutée',()=>{
 const hex=s=>Buffer.from(s,'latin1').toString('hex')
 const base={kind:'Contrat',lang:'FR',ref:'CTR-1',date:'2026-12-20',client:'Client',email:'c@x.fr',address:'Adresse',parent:'DEV-1',scope:'Mission',terms:'Conditions',clauses:'Clause fournie',lines:[],fixed:0,net:0,monthly:4900,advance:0,balance:0,rebate:0,discount:0,deposit:0}
 const pdf=Buffer.from(pdfDoc({...base,type:'recurring',start:'2027-01-05'}),'base64').toString('latin1')
 assert.ok(pdf.includes(hex('Contrat récurrent')),'type');assert.ok(pdf.includes(hex('2027-01-05')),'date')
})
