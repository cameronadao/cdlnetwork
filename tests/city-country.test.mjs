import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {buildCityIndex} from '../scripts/city-index.mjs'
const dir=await mkdtemp(join(tmpdir(),'cdb-city-'))
after(()=>rm(dir,{recursive:true,force:true}))
await buildCityIndex(dir)
const {cityBucket,linkCity}=globalThis.CDBProspect
async function lookup(key){
 return JSON.parse(await readFile(join(dir,'js/city-country',cityBucket(key)+'.json')))[key]||[]
}
function form(value='',search=lookup){
 const city=new EventTarget(),country=new EventTarget(),ui={}
 country.value=value
 const save=linkCity(city,country,(msg,names,choose)=>Object.assign(ui,{msg,names,choose}),search)
 const type=name=>{city.value=name;city.dispatchEvent(new Event('input'));return save()}
 return {country,ui,type}
}
test('Ville normalisée, changement et effacement',async()=>{
 const {country,type}=form()
 for(const [name,expected] of [[' Savigny sur Orge ','France'],['GENEVE','Suisse'],['Bruxelles','Belgique'],['',''],['VilleInconnue123','']]){
  await type(name);assert.equal(country.value,expected)
 }
})
test('Homonymes et priorité du choix manuel',async()=>{
 const {country,ui,type}=form()
 await type('Paris')
 assert.equal(country.value,'')
 assert.ok(ui.names.includes('France')&&ui.names.includes('États-Unis'))
 ui.choose('France')
 await type('Genève')
 assert.equal(country.value,'France')
})
test('Valeur importée conservée et indisponibilité sans blocage',async()=>{
 const f=form('United Kingdom')
 await f.type('Lyon');assert.equal(f.country.value,'United Kingdom')
 const g=form('',async()=>{throw Error()})
 await g.type('Lyon');assert.match(g.ui.msg,/indisponible/)
})
test('Réponse tardive ignorée',async()=>{
 let done
 const f=form('',key=>key==='lyon'?new Promise(resolve=>{done=resolve}):['Suisse'])
 const first=f.type('Lyon')
 await f.type('Genève');done(['France']);await first
 assert.equal(f.country.value,'Suisse')
})
