import {probe} from './superpdp-sandbox.mjs'
const base='https://api.superpdp.tech/v1.beta/'
export async function ledger(env,{request=fetch,send=false}={}){
 let stage='oauth',result
 const auth=await probe(env,request,async token=>{
  async function api(path,body,xml=false){
   stage=path.split('?')[0]
   const res=await request(base+path,{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(9000),...(body?{method:'POST',body}:{})})
   if(!res.ok){stage+='-'+res.status;throw Error()}
   return xml?res.text():res.json()
  }
  async function pages(path){
   let last=0,rows=[]
   for(let i=0;i<50;i++){
    const {data}=await api(path+(last?'?starting_after_id='+last:''))
    if(!Array.isArray(data))throw Error()
    if(!data.length)return rows
    for(const row of data){
     if(!Number.isSafeInteger(row.id)||row.id<=last)throw Error()
     last=row.id
     rows.push(row)
    }
   }
   throw Error()
  }
  const company=await api('companies/me')
  stage='company'
  if(company.id!==144508||company.formal_name.toLowerCase()!=='burger queen')throw Error()
  let rows=await pages('invoices')
  let submitted=false
  if(send&&env.CONTEXT==='deploy-preview'&&env.REVIEW_ID==='69'&&!rows.length){
   const xml=await api('invoices/generate_test_invoice?format=ubl',null,true)
   const clean=xml.replace(/<(\/?)[\w.-]+:/g,'<$1')
   for(const [role,id] of [['Supplier','144508'],['Customer','144507']]){
    stage='endpoint_'+role
    const party=clean.split(new RegExp('<Accounting'+role+'Party[^>]*>'))[1]?.split('</Accounting'+role+'Party>')[0]||''
    const endpoint=party.match(/<EndpointID\b([^>]*)>\s*([^<]+)\s*<\/EndpointID>/)
    const value=endpoint?.[2]?.trim()
    const expected='315143296_'+id
    const match=value===expected||role==='Supplier'&&value===expected+'_replyto'
    if(!match||!/schemeID=["']0225["']/.test(endpoint[1])){
     console.log('UBL structure',role,!!party,!!endpoint,match,clean.match(/<EndpointID[^>]*>[^<]+/g)?.map(x=>x.replace(/[0-9]/g,'#').slice(0,80)))
     throw Error()
    }
   }
   const form=new FormData()
   form.append('file',xml)
   const report=await api('validation_reports',form)
   stage='validation'
   if(report.data?.[0]?.is_valid!==true)throw Error()
   const uploaded=await api('invoices',xml)
   submitted=true
   for(let i=0;i<6;i++){
    rows=await pages('invoices')
    if(rows.some(x=>x.id===uploaded.id&&x.en_invoice))break
    await new Promise(resolve=>setTimeout(resolve,900))
   }
   stage='upload_confirmation'
   if(!rows.some(x=>x.id===uploaded.id))throw Error()
  }
  const events=await pages('invoice_events')
  const latest=new Map(events.map(e=>[String(e.invoice_id),e.status_code]))
  result={at:new Date().toISOString(),submitted,events:events.length,rows:rows.map((r,i)=>{
   const status=latest.get(String(r.id))
   return {index:i+1,direction:['in','out'].includes(r.direction)?r.direction:'unknown',processed:!!r.en_invoice,status:/^(fr:)?[0-9]{3}$/.test(status)?status:null}
  })}
 })
 if(!result)throw Error('SUPER PDP '+stage+' '+auth)
 return result
}
