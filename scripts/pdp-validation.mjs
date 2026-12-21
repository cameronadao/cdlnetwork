import {probe} from './superpdp-sandbox.mjs'
import {cases} from './pdp-cases.mjs'
import {ubl} from '../netlify/functions/_shared/pdp-ubl.mjs'
import {seller} from '../netlify/functions/_shared/finance-legal.mjs'
export function examples(){
 let book
 cases(b=>{book=b})
 return book.docs.map(d=>{
  const xml=ubl(book,{...d,hash:'test'},{endpoint:'123456782',street:'2 rue Exemple',zip:'75001',city:'Paris'})
   .replaceAll(seller.siren,'315143296').replaceAll(seller.name,'Burger Queen')
   .replaceAll('30 rue des Prés-Saint-Martin','1 rue Exemple').replaceAll('91600','75001').replaceAll('Savigny-sur-Orge','Paris')
   .replace('>315143296</cbc:EndpointID>','>315143296_144508</cbc:EndpointID>')
   .replace('>123456782</cbc:EndpointID>','>315143296_144507</cbc:EndpointID>')
  if(/989337092|Adao|Savigny|Saint-Martin|CDB Projects/i.test(xml)||!xml.includes('Burger Queen'))throw Error('fixture')
  return {kind:d.kind,xml}
 })
}
export async function validateExamples(env,request=fetch){
 if(env.CONTEXT!=='deploy-preview'||env.REVIEW_ID!=='69')throw Error('preview only')
 const results=[]
 const status=await probe(env,request,async token=>{
  for(const {kind,xml} of examples()){
   const body=new FormData()
   body.append('file',xml)
   const response=await request('https://api.superpdp.tech/v1.beta/validation_reports',{method:'POST',headers:{Authorization:'Bearer '+token},body,redirect:'error',signal:AbortSignal.timeout(12000)})
   if(!response.ok){results.push({kind,http:response.status});continue}
   const report=await response.json()
   const codes=[...new Set(JSON.stringify(report).match(/\b(?:BR|UBL|PEPPOL|CII|FR|EN16931|XSD)[-_:][A-Z0-9_-]{1,45}/g)||[])]
   results.push({kind,valid:report.data?.[0]?.is_valid===true,count:report.data?.length,codes:codes.slice(0,20)})
  }
 })
 return {status,results}
}
