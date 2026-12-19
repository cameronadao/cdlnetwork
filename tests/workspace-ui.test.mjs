// Interactions de CDB Workspace : gestes, sélection intelligente, matrice des actions, « Annuler ».
// Logique pure et navigateur simulé : aucune requête réseau, aucune donnée réelle.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import vm from 'node:vm'

const root=new URL('../',import.meta.url)
const src=p=>readFile(new URL(p,root),'utf8')
const load=async(files,extra={})=>{
 const ctx=vm.createContext({console,setTimeout,clearTimeout,...extra});ctx.globalThis=ctx
 for(const f of files)vm.runInContext(await src(f),ctx,{filename:f})
 return ctx
}
const ui=(await load(['js/workspace-ui.js'])).CDBUI
const data=(await load(['js/data-management.js'])).CDBData

test('geste : un déplacement vertical reste un défilement, un déplacement horizontal un swipe',()=>{
 assert.equal(ui.intent(3,40),'scroll')
 assert.equal(ui.intent(11,11),'scroll')
 assert.equal(ui.intent(-30,4),'swipe')
 assert.equal(ui.intent(25,-6),'swipe')
 assert.equal(ui.intent(6,5),'pending')
 assert.equal(ui.T.longPress,450)
})

test('swipe : incomplet referme, suffisant révèle, jamais au-delà des actions et jamais d’exécution',()=>{
 const w=320,end=152,start=76
 assert.equal(ui.settle(-40,w,end,start),0)
 assert.equal(ui.settle(-80,w,end,start),-end)
 assert.equal(ui.settle(-400,w,end,start),-end)
 assert.equal(ui.settle(60,w,end,start),start)
 assert.equal(ui.settle(30,w,end,start),0)
 assert.equal(ui.settle(-200,w,0,start),0,'aucune action de gestion : la ligne revient')
 assert.equal(ui.clamp(-500,end,start),-end)
 assert.equal(ui.clamp(500,end,start),start)
})

test('sélection : uniquement les éléments affichés, conservation des restants après échec partiel',()=>{
 const s=new Set(['a','b','hidden'])
 ui.selection.prune(s,['a','b','c'])
 assert.deepEqual([...s],['a','b'])
 ui.selection.all(s,['a','b','c'])
 assert.deepEqual([...s].sort(),['a','b','c'])
 ui.selection.toggle(s,'b')
 assert.deepEqual([...s].sort(),['a','c'])
 assert.deepEqual({...ui.selection.settle(s,false)},{exit:false,changed:false},'annulation : sélection intacte')
 assert.equal(s.size,2)
 assert.deepEqual({...ui.selection.settle(s,{done:1,remaining:['c']})},{exit:false,changed:true})
 assert.deepEqual([...s],['c'])
 assert.deepEqual({...ui.selection.settle(s,{done:1,remaining:[]})},{exit:true,changed:true})
 assert.equal(s.size,0)
})

test('matrice des gestes : rien de destructif côté rapide, protections respectées',()=>{
 const lead={id:'x',stage:'Contacté',sent:[]}
 assert.deepEqual(JSON.parse(JSON.stringify(data.swipeActions('lead',lead))),{start:['duplicate'],end:['archive','trash']})
 const signed={id:'y',stage:'Signé',sent:[{key:'k'}]}
 assert.ok(!data.swipeActions('lead',signed).end.includes('trash'),'dossier signé : pas de suppression')
 assert.deepEqual([...data.swipeActions('lead',{...lead,archived:{at:1}}).end],['unarchive','trash'])
 assert.deepEqual([...data.swipeActions('prospect',{id:'p'}).start],['open'])
 assert.deepEqual([...data.swipeActions('bin',{protected:false}).start],['restore'])
 assert.deepEqual([...data.swipeActions('bin',{protected:true}).end],[],'élément protégé : aucune purge')
 assert.ok(!data.swipeActions('envelope',{phase:'sent',remote:{id:'r'}}).end.includes('trash'),'signature transmise : archivage seulement')
 for(const [t,x] of [['lead',lead],['lead',{...lead,deleted:{at:1}}],['prospect',{id:'p'}],['bin',{}],['envelope',{phase:'prepared'}]]){
  const a=data.swipeActions(t,x)
  assert.ok(!a.start.some(op=>['trash','purge','archive'].includes(op)),t+' : actions rapides non destructives')
 }
})

// dmAct dans un navigateur simulé : la confirmation est acceptée, l'API est un double local.
async function dm(results,{confirm=true}={}){
 const calls=[],toasts=[]
 const api=async(action,v)=>{
  calls.push([action,v])
  if(action==='dmDeps')return {results:v.items.map(i=>({key:ctx.CDBData.keyOf(i),...(results[ctx.CDBData.keyOf(i)]?.deps||{ok:true})}))}
  return {done:v.items.filter(i=>results[ctx.CDBData.keyOf(i)]?.run?.ok!==false).length,results:v.items.map(i=>({key:ctx.CDBData.keyOf(i),type:i.type,ok:true,revision:(i.revision||0)+1,...results[ctx.CDBData.keyOf(i)]?.run}))}
 }
 const ctx=await load(['js/data-management.js'],{api,say:(m,o)=>toasts.push([m,o])})
 vm.runInContext('dmConfirm=async()=>__ok',Object.assign(ctx,{__ok:confirm}))
 return {ctx,calls,toasts}
}

test('dmAct : renvoie les éléments restants (échecs et blocages) pour poursuivre la sélection',async()=>{
 const {ctx,toasts}=await dm({'lead:b':{deps:{ok:false,error:'Document envoyé'}},'lead:c':{run:{ok:false,error:'Modifié entre-temps'}}})
 const r=await ctx.dmAct('trash',[{type:'lead',id:'a',revision:1,label:'A'},{type:'lead',id:'b',revision:1,label:'B'},{type:'lead',id:'c',revision:1,label:'C'}])
 assert.equal(r.done,1)
 assert.deepEqual([...r.remaining].sort(),['lead:b','lead:c'])
 assert.equal(toasts.at(-1)[1].tone,'warn')
})

test('dmAct : « Annuler » restaure avec les nouvelles révisions, sans aperçu ni libellé transmis',async()=>{
 const {ctx,calls,toasts}=await dm({})
 const r=await ctx.dmAct('archive',[{type:'lead',id:'a',revision:3,label:'Nom privé'},{type:'prospect',kind:'contacts',id:'p',revision:1,label:'Autre nom'}])
 assert.deepEqual([...r.remaining],[])
 const [,opt]=toasts.at(-1)
 assert.equal(typeof opt.undo,'function')
 await opt.undo()
 const [action,v]=calls.at(-1)
 assert.equal(action,'dmUnarchive')
 assert.deepEqual(JSON.parse(JSON.stringify(v.items)),[{type:'lead',id:'a',revision:4},{type:'prospect',kind:'contacts',id:'p',revision:2}])
 assert.ok(!JSON.stringify(calls).includes('Nom privé'),'les libellés restent dans le navigateur')
})

test('dmAct : pas d’« Annuler » pour une suppression définitive, ni pour des versions de documents',async()=>{
 const purge=await dm({})
 await purge.ctx.dmAct('purge',[{type:'lead',id:'a',revision:1}])
 assert.equal(purge.toasts.at(-1)[1].undo,null)
 assert.equal(purge.calls.at(-1)[1].confirm,'SUPPRIMER')
 const doc=await dm({})
 await doc.ctx.dmAct('trash',[{type:'doc',lead:'l',ref:'DEV-1',revision:1}])
 assert.equal(doc.toasts.at(-1)[1].undo,null)
 const cancel=await dm({},{confirm:false})
 assert.equal(await cancel.ctx.dmAct('trash',[{type:'lead',id:'a',revision:1}]),false)
 assert.ok(!cancel.calls.some(([a])=>a==='dmTrash'),'confirmation refusée : aucune écriture')
})

test('interface : module sans réseau, cases masquées par défaut, styles autorisés par la CSP',async()=>{
 const js=await src('js/workspace-ui.js'),css=await src('css/workspace-ui.css'),html=await src('workspace.html')
 assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon|\bapi\(/.test(js),'aucune requête dans le module de gestes')
 assert.match(css,/\.gCheck\{display:none\}/)
 assert.match(css,/prefers-reduced-motion/)
 assert.ok(!/url\(["']?data:/.test(css),'aucune image data: (img-src \'self\' dans la CSP)')
 assert.match(html,/style-src 'self' 'unsafe-inline' https:\/\/fonts\.googleapis\.com/)
 assert.ok(html.indexOf('workspace-ui.js')<html.indexOf('data-management.js')&&html.indexOf('data-management.js')<html.indexOf('/js/workspace.js'))
 for(const f of ['js/workspace.js','js/prospection.js','js/data-management.js']){
  const code=await src(f)
  for(const fn of ['function list(','function prosList(','function binRender('].filter(x=>code.includes(x))){
   const body=code.slice(code.indexOf(fn),code.indexOf('\n}',code.indexOf(fn)))
   // Seules les cases de lignes sont visées (le réglage de purge automatique reste une case légitime).
   assert.ok(!/dmPick|prCheck|\b(?:c|cb|box)\.type='checkbox'/.test(body),f+' '+fn+' : aucune case permanente')
  }
 }
})
