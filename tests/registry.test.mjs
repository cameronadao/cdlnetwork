import test from 'node:test'
import assert from 'node:assert/strict'
import {normalizeFirm,firms,exactFirm,registryBlocked} from '../netlify/functions/_shared/registry.mjs'
import {handleProspecting,mergeBatch} from '../netlify/functions/_shared/prospecting.mjs'
const now=1798290000000
const id='a'.repeat(24),other='b'.repeat(24)
const raw={siren:'123456789',nom_raison_sociale:'Exemple test',siege:{siret:'12345678900001',adresse:'Adresse professionnelle'},activite_principale:'96.04Z',etat_administratif:'A',statut_diffusion:'O',opposition_diffusion_commerciale:true,dirigeants:[{nom:'ne pas importer'}]}
const firm=normalizeFirm(raw,now)
function blob(kind='contacts',records=[{id,kind,company:'Exemple test',status:'Nouveau',notes:'conserver',rev:1}]){
 const map=new Map([['list/'+kind,{items:records}]])
 let n=0
 return {getWithMetadata:async k=>map.has(k)?{data:structuredClone(map.get(k)),etag:'v'+n}:null,setJSON:async(k,v)=>{map.set(k,structuredClone(v));n++;return {modified:true}},record:()=>map.get('list/'+kind).items[0],items:()=>map.get('list/'+kind).items}
}
const opts=(pdb,exact=async()=>firm)=>({pdb,sales:{},now,registrySearch:async()=>[firm],registryExact:exact,leads:async()=>[]})
const action=(name,kind='contacts',extra={})=>({action:name,kind,id,revision:1,...extra})
test('mapping exact du booléen et données minimales',()=>{
 assert.equal(firm.opposition,true);assert.equal(firm.siret,raw.siege.siret);assert.equal(firm.at,now)
 assert.equal(normalizeFirm({...raw,opposition_diffusion_commerciale:false},now).opposition,false)
 assert.equal(normalizeFirm({...raw,opposition_diffusion_commerciale:null},now).opposition,null)
 assert.equal(normalizeFirm({...raw,opposition_diffusion_commerciale:'false'},now).opposition,null)
 assert.equal(firm.dirigeants,undefined);assert.equal(normalizeFirm({siren:'bad'}),null)
 assert.equal(registryBlocked({registry:firm}),true)
})
test('API officielle encodée, résultat exact par SIREN',async()=>{
 const fetcher=async (url,options)=>{
  const u=new URL(url);assert.equal(u.origin,'https://recherche-entreprises.api.gouv.fr');assert.equal(u.searchParams.get('q'),'123456789');assert.equal(options.redirect,'error')
  return {ok:true,json:async()=>({results:[{...raw,siren:'987654321'},raw]})}
 }
 assert.equal((await exactFirm('123456789',{fetcher,now})).siren,raw.siren)
 await assert.rejects(firms('https://evil.example',{fetcher}))
 await assert.rejects(firms('Exemple',{fetcher:async()=>({ok:false})}))
})
for(const kind of ['contacts','accounts'])test('fiche '+kind+' : rechercher, confirmer, sauvegarder et protéger',async()=>{
 const pdb=blob(kind)
 const [found,status]=await handleProspecting(action('prRegistryLookup',kind,{q:'Exemple'}),opts(pdb))
 assert.equal(status,200);assert.equal(found.items[0].opposition,true)
 assert.equal(pdb.record().registry,undefined)
 assert.equal((await handleProspecting(action('prRegistrySave',kind,{siren:raw.siren}),opts(pdb)))[1],400)
 const [saved,ok]=await handleProspecting(action('prRegistrySave',kind,{siren:raw.siren,confirm:true,opposition:false}),opts(pdb))
 assert.equal(ok,200);assert.equal(saved.registry.opposition,true);assert.equal(pdb.record().notes,'conserver');assert.equal(pdb.record().rev,2);assert.equal(pdb.record().company,'Exemple test')
 assert.equal((await handleProspecting(action('prRegistrySave',kind,{siren:raw.siren,confirm:true}),opts(pdb)))[1],409)
 assert.equal((await handleProspecting({action:'prUpdate',kind,items:[{id,revision:2}],status:'À contacter'},opts(pdb)))[1],409)
 assert.equal(pdb.record().status,'Nouveau')
 if(kind==='contacts')assert.equal((await handleProspecting(action('prConvert',kind,{confirm:true,revision:2}),opts(pdb)))[1],409)
})
test('indisponibilité et identité introuvable : ne rien enregistrer',async()=>{
 const pdb=blob()
 for(const [implementation,status] of [[async()=>{throw Error()},503],[async()=>null,404],[async()=>({...firm,siren:'987654321'}),404]]){
  assert.equal((await handleProspecting(action('prRegistrySave','contacts',{siren:raw.siren,confirm:true}),opts(pdb,implementation)))[1],status)
  assert.equal(pdb.record().registry,undefined)
 }
})
test('actualisation : état inconnu reste null, ancienne révision refusée',async()=>{
 const pdb=blob()
 assert.equal((await handleProspecting(action('prRegistrySave','contacts',{siren:raw.siren,confirm:true}),opts(pdb,async()=>({...firm,opposition:null}))))[1],200)
 assert.equal(pdb.record().registry.opposition,null)
})
test('import CSV ne remplace pas la vérification d’une fiche existante',()=>{
 const list=[{id,kind:'accounts',company:'Exemple test',domain:'exemple.test',registry:firm,notes:'conserver',status:'Nouveau',rev:2,source:'CSV'}]
 mergeBatch('accounts',list,[{company:'Exemple test',domain:'exemple.test',industry:'Beauté'}],{source:'CSV',now,strict:true})
 assert.equal(list.length,1);assert.equal(list[0].registry.opposition,true)
})
test('fusion conserve opposition et refuse SIREN différents',async()=>{
 const records=[{id,kind:'accounts',company:'Exemple test',rev:1,registry:firm,status:'Nouveau'},{id:other,kind:'accounts',company:'Exemple test',rev:1,status:'Nouveau'}]
 const pdb=blob('accounts',records)
 assert.equal((await handleProspecting(action('prResolve','accounts',{decision:'merge',target:other}),opts(pdb)))[1],200)
 assert.equal(pdb.items().length,1);assert.equal(pdb.record().registry.opposition,true)
 const conflicting=blob('accounts',[records[0],{...records[1],registry:{...firm,siren:'987654321'}}])
 assert.equal((await handleProspecting(action('prResolve','accounts',{decision:'merge',target:other}),opts(conflicting)))[1],409)
 assert.equal(conflicting.items().length,2)
})
