import test from 'node:test'
import assert from 'node:assert/strict'
import '../js/projects.js'
import {projectUpdate} from '../netlify/functions/_shared/projects.mjs'
const {stats,projects,templates}=CDBProjects
const today='2026-12-19',now=Date.parse(today)
const task={title:'Maquette',date:'2026-12-18',state:'À valider'}
const r={revision:3,stage:'Signé',tasks:[task]}
const request={revision:3,project:'En production',tasks:[{...task,id:'legacy-0'}],plan:'Actif',renewal:'2027-01-19',targetDate:'2026-12-21'}
const save=(props={},row=r)=>projectUpdate(row,{...request,...props},now).patch
test('reprise des livrables sans identifiant et des dates de maintenance',()=>{
 const x=save()
 assert.ok(x.tasks[0].id);assert.deepEqual(x.tasks[0].trail,[])
 assert.equal(x.plan,'Actif');assert.equal(x.renewal,request.renewal)
 assert.equal(x.tasks[0].date,task.date);assert.equal(x.targetDate,request.targetDate)
 assert.equal(r.tasks[0].id,undefined)
})
test('un retour est daté par le serveur et préservé pendant les modifications',()=>{
 const x=save({tasks:[{...request.tasks[0],state:'Corrections',channel:'Malt',feedback:'Revoir le titre',trail:[{at:0}]}]})
 const t=x.tasks[0]
 assert.equal(t.trail.length,1);assert.equal(t.trail[0].at,now)
 const y=save({tasks:[{...t,state:'Validé',channel:'E-mail',feedback:'Accord'}]},{...r,...x})
 assert.equal(y.tasks[0].trail[1].feedback,'Revoir le titre')
 const z=save({tasks:[{...y.tasks[0],note:'Suivi'}]},{...r,...y})
 assert.equal(z.tasks[0].trail.length,2)
})
test('les validations et corrections exigent le canal et le motif des corrections',()=>{
 for(const patch of [{state:'Validé'},{state:'Corrections',channel:'Appel'},{state:'Validé',channel:'inconnu'}]){
  assert.throws(()=>save({tasks:[{...task,...patch}]}))
 }
})
test('les états et les dates impossibles sont refusés',()=>{
 for(const props of [{revision:0},{project:'inconnue'},{targetDate:'2026-02-29'},{tasks:Array(101).fill(task)},{tasks:[...request.tasks,...request.tasks]}])assert.throws(()=>save(props))
 for(const props of [{archived:true},{deleted:true}])assert.throws(()=>save({},{...r,...props}))
})
test('seuls les liens HTTPS sans identifiants sont acceptés',()=>{
 for(const url of ['javascript:alert(1)','http://example.org','https://user:test@example.org','x'])assert.throws(()=>save({tasks:[{...task,url}]}))
 assert.equal(save({tasks:[{...task,url:'https://example.org'}]}).tasks[0].url,'https://example.org')
})
test('progression, délais et corrections hors annulations',()=>{
 const x=stats({tasks:[task,...['Annulé','Livré','Corrections','Validé'].map(state=>({...task,state,date:today}))]},today)
 assert.deepEqual([x.active,x.done,x.percent,x.late,x.waiting,x.fixes],[4,1,25,1,1,1])
 assert.equal(stats({},today).percent,0)
})
test('la clôture attend les livraisons actives et déclenche un seul suivi',()=>{
 assert.throws(()=>save({project:'Livré'}))
 const x=save({project:'Livré',tasks:[{...task,state:'Livré'},{...task,state:'Annulé'}]})
 assert.equal(x.dayPlan.delivery,now)
 assert.equal(save({project:'Livré',tasks:x.tasks},{...r,...x}).dayPlan,undefined)
 assert.equal(stats(x,today).deadlines.length,0)
})
test('tri des projets et exclusion des dossiers hors périmètre',()=>{
 const rows=projects([r,{...r,targetDate:'2026-12-15'},...[{archived:true},{deleted:true},{stage:'Test'},{stage:'Perdu'}].map(x=>({...r,...x}))],today)
 assert.equal(rows.length,2);assert.equal(rows[0].deadlines[0].date,'2026-12-15')
 assert.equal(Object.keys(templates).length,9)
})
