// Normalized city names grouped by country, adapted from GeoNames via lutangar/cities.json.
// https://www.geonames.org/ · https://creativecommons.org/licenses/by/4.0/
import {mkdir,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {createRequire} from 'node:module'
import '../js/prospection.js'

export async function buildCityIndex(output){
 const {cityKey,cityBucket}=globalThis.CDBProspect
 const directory=join(output,'js','city-country')
 await mkdir(directory,{recursive:true})
 const parts=Array.from({length:64},()=>Object.create(null))
 const regions=new Intl.DisplayNames('fr',{type:'region'})
 const french=new Map()
 function add(name,code){
  const key=cityKey(name)
  if(!key)return
  if(!french.has(code))french.set(code,regions.of(code))
  const names=parts[cityBucket(key)][key]??=[]
  if(!names.includes(french.get(code)))names.push(french.get(code))
 }
 for(const city of createRequire(import.meta.url)('cities.json'))add(city.name,city.country)
 const aliases={GB:['Londres','Édimbourg'],BE:['Bruxelles','Anvers','Gand','Bruges'],CH:['Genève','Bâle','Berne'],DE:['Munich','Cologne','Francfort','Hambourg'],NL:['La Haye'],ES:['Barcelone','Séville','Valence'],IT:['Rome','Milan','Florence','Venise','Naples','Turin'],PT:['Lisbonne'],AT:['Vienne'],PL:['Varsovie','Cracovie'],CZ:['Prague'],GR:['Athènes'],DK:['Copenhague'],EG:['Le Caire'],AE:['Dubaï','Abou Dabi','Abu Dhabi'],CA:['Québec','Montréal'],US:['New York'],FR:['Évry-Courcouronnes','Évry','Paris','Lyon','Marseille'],JP:['Tokyo'],CN:['Pékin'],IN:['Bombay'],ZA:['Le Cap']}
 for(const [code,names] of Object.entries(aliases))for(const name of names)add(name,code)
 await Promise.all(parts.map((part,n)=>writeFile(join(directory,n+'.json'),JSON.stringify(part))))
}
