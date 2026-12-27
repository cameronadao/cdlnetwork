import test from 'node:test'
import assert from 'node:assert/strict'
import '../js/my-day.js'
import {updatePlan} from '../netlify/functions/_shared/day-plan.mjs'
const {task,day,draft}=globalThis.CDBDay
const start=Date.parse('2026-03-27T23:30:00Z'),at=n=>start+86400000*n
const lead=()=>({stage:'Nouveau',name:'Camille Dupont',revision:2,created:start,form:'Devis FR'})
const act=(r,op,n,step)=>updatePlan(r,{op,revision:2,step},at(n))
test('Paris, changement d’heure et progression confirmée jusqu’à J+90',()=>{
 const r=lead()
 assert.equal(task(r,start).kind,'first')
 assert.ok(act(r,'first',0))
 assert.equal(task(r,start).due,'2026-03-30')
 for(const n of [2,5,10,30,60,90]){
  assert.equal(task(r,at(n)).step,n)
  assert.ok(act(r,'done',n,n))
  assert.equal(act(r,'done',n,n),undefined)
 }
 assert.equal(task(r,at(91)),null)
})
test('un seul rappel après absence, aucune anticipation ni écriture obsolète',()=>{
 const r=lead();act(r,'first',0)
 assert.equal(act(r,'done',1,5),undefined)
 assert.equal(task(r,at(42)).step,30)
 assert.equal(updatePlan(r,{op:'close',revision:1},at(42)),undefined)
 assert.ok(act(r,'close',42))
 assert.equal(task(r,at(60)),null)
})
test('priorité au rappel explicite, sans écraser la séquence devis',()=>{
 const r={...lead(),due:at(2)}
 assert.equal(task(r,start).kind,'manual')
 act(r,'first',1);assert.equal(r.due,null)
 Object.assign(r,{stage:'Devis envoyé',due:at(4),cadence:{stage:'Devis envoyé',days:[3,7,14]}})
 const saved=structuredClone(r)
 assert.equal(task(r,at(4)).kind,'manual')
 assert.equal(act(r,'close',4),undefined)
 assert.deepEqual(r,saved)
})
test('pas de relance générique après compte rendu ou devis',()=>{
 const r=lead();act(r,'first',0)
 assert.equal(task({...r,reports:[{when:at(1)}]},at(5)),null)
 assert.equal(task({...r,docs:[{kind:'Devis'}]},at(5)),null)
})
test('exclusion des tests, refus, archives et formulaires client',()=>{
 for(const patch of [{stage:'Perdu'},{stage:'Test'},{deleted:true},{archived:true},{priority:'Non intéressé'},{interest:'Aucun'},{form:'Support'},{form:'Brief site'}]){
  const r={...lead(),...patch}
  assert.equal(task(r,at(3)),null)
  assert.equal(act(r,'first',3),undefined)
 }
})
test('après livraison, une seule action clôturable',()=>{
 const r={...lead(),stage:'Terminé',dayPlan:{delivery:at(2)}}
 assert.equal(task(r,at(3)).kind,'delivery')
 assert.ok(act(r,'close',3))
 assert.equal(task(r,at(5)),null)
})
test('brouillons bilingues, canal, confidentialité et référence du devis',()=>{
 const r={...lead(),notes:'confidentiel',sent:[{kind:'Devis',ref:'DEV-001'}]}
 for(const en of [true,false])for(const channel of ['WhatsApp','LinkedIn','E-mail'])for(const kind of ['first','follow','dormant','delivery','maintenance','contract','meeting','quote']){
  const value=draft({r,kind,en,channel,at:start,service:'Web'})
  assert.ok(value.startsWith(en?'Hello Camille':'Bonjour Camille'))
  assert.doesNotMatch(value,/confidentiel|undefined|\{/)
  if(kind==='quote')assert.match(value,/DEV-001/)
 }
})
import vm from 'node:vm'
import {readFileSync} from 'node:fs'
test('accueil simulé · rendez-vous, suivi, devis et échéances test distincts',async()=>{
 const src=readFileSync(new URL('../js/workspace.js',import.meta.url),'utf8')
 const nodes=[],now=Date.now()
 const add=(_,tag,text)=>{const node={tag,textContent:text,isConnected:true};nodes.push(node);return node}
 const context={CDBDay:globalThis.CDBDay,prosState:{contacts:[],accounts:[]},add,bind:()=>{},card:()=>{},company:r=>r.company,service:r=>r.service,
  connections:{Cal:true},billingStages:['Signé'],api:async action=>{
   assert.equal(action,'calendar')
   return {items:[{title:'Audit de démonstration',at:now,emails:[]}]}
  }}
 const home=vm.runInNewContext(src.slice(src.indexOf('function draftEditor('),src.indexOf('function focusStrip('))+';dayHome',context)
 home({},[{...lead(),created:now},{...lead(),stage:'Devis envoyé'},{...lead(),stage:'Signé',docs:[{kind:'Devis',ref:'D1'}],testBilling:{a:{ref:'D1',status:'open',due:'2020-01-01'}}}])
 await new Promise(resolve=>setImmediate(resolve))
 const text=nodes.map(n=>n.textContent).join(' ')
 for(const label of ['Premier contact','Audit de démonstration','Devis et contrats en attente · 1','Échéances TEST à vérifier · 1'])assert.ok(text.includes(label),text)
})
