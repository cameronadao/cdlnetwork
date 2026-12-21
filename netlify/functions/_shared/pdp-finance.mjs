import {createHash,randomUUID} from 'node:crypto'
import {checkSuperPdp} from './superpdp-production.mjs'
import {legalSettings} from './finance-legal.mjs'
import {ubl} from './pdp-ubl.mjs'
const digest=s=>createHash('sha256').update(s).digest('hex')
const prefix='finance/pdp/',key='finance/v1/ledger'
const json={type:'json'}
const positive=x=>Number.isSafeInteger(x)&&x>0
const check=v=>{if(!v)throw Error('blocked')}
export async function collect(api){
 async function pages(path){
  const rows=[]
  let cursor=0
  for(let n=0;n<50;n++){
   const {data}=await api(path+(cursor?'?starting_after_id='+cursor:''))
   check(Array.isArray(data))
   if(!data.length)return rows
   for(const item of data){
    check(positive(item.id)&&item.id>cursor)
    cursor=item.id;rows.push(item)
   }
  }
  throw Error('pagination')
 }
 const [invoices,events]=await Promise.all([pages('invoices'),pages('invoice_events')])
 const latest=new Map(events.map(x=>[String(x.invoice_id),x.status_code]))
 const rows=invoices.map(x=>{
  check(['in','out'].includes(x.direction))
  const status=latest.get(String(x.id))
  const number=x.en_invoice?.invoice_number
  return {id:x.id,direction:x.direction,number:typeof number==='string'?number.slice(0,100):'',status:/^(fr:)?\d{3}$/.test(status)?String(status):null}
 })
 return {rows,events:events.length,invoices,history:events}
}
async function sync(db,api){
 const at=Date.now(),snapshot=await db.getWithMetadata(prefix+'index',json)
 if(snapshot?.data?.at>at-30000)return {at:snapshot.data.at,rows:snapshot.data.rows,events:snapshot.data.events}
 const {rows,events,invoices,history}=await collect(api)
 const data={at,rows,events}
 const previous=new Set(snapshot?.data?.hashes||[])
 const hashes=[]
 check(Buffer.byteLength(JSON.stringify(data))<2500000)
 for(const group of [invoices,history]){
  for(let i=0;i<group.length;i+=20){
   await Promise.all(group.slice(i,i+20).map(async item=>{
    const content=JSON.stringify(item)
    const hash=digest(content)
    hashes.push(hash)
    if(previous.has(hash))return
    await db.setJSON(prefix+'archive/'+hash,{content},{onlyIfNew:true})
   }))
  }
 }
 check((await db.setJSON(prefix+'index',{...data,hashes},snapshot?{onlyIfMatch:snapshot.etag}:{onlyIfNew:true})).modified)
 return data
}
export async function pdp(db,a,context,session,env=process.env,request=fetch){
 if(!session||!['sync','prepare','send'].includes(a.op))return {error:'blocked'}
 let result,error='connection'
 const auth=await checkSuperPdp(context,env,request,async token=>{
  const api=async(path,body)=>{
   const response=await request('https://api.superpdp.tech/v1.beta/'+path,{
    method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(9000),
    headers:{Authorization:'Bearer '+token,...(typeof body==='string'?{'Content-Type':'application/xml'}:{})},body
   })
   check(response.ok);return response.json()
  }
  if(a.op==='sync'){
   error='sync'
   result=await sync(db,api);return
  }
  error='disabled'
  check(legalSettings(env.CDB_FINANCE_CONFIG).ready&&env.CDB_PDP_SEND==='enabled')
  const entry=await db.getWithMetadata(key,json),b=entry?.data
  const d=b?.docs.find(x=>x.id===a.doc)
  check(d?.ref&&b.version===a.version&&!b.flags[d.ref]?.sent&&!b.flags[d.ref]?.pdp)
  check(!b.docs.some(x=>x.kind==='credit'&&x.parent===d.ref))
  check(digest(await db.get('finance/pdf/'+d.hash))===d.hash)
  error='profile'
  const xml=ubl(b,d,a),hash=digest(xml),actor=digest(session)
  const ticketKey=prefix+'review/'+digest(actor+':'+hash+':'+b.version)
  if(a.op==='prepare'){
   error='validation'
   const body=new FormData()
   body.append('file',xml)
   const report=await api('validation_reports',body)
   check(report.data?.length===1&&report.data[0].is_valid===true)
   const ticket=randomUUID()
   await db.setJSON(ticketKey,{ticket,until:Date.now()+300000})
   result={ticket,ref:d.ref,client:b.jobs[d.job].client,cents:d.cents,endpoint:a.endpoint,hash}
   return
  }
  error='review'
  const review=await db.get(ticketKey,json)
  check(review?.until>Date.now()&&review.ticket===a.ticket&&a.confirm===d.ref)
  await db.setJSON(prefix+'ubl/'+hash,{content:xml},{onlyIfNew:true})
  check(digest((await db.get(prefix+'ubl/'+hash,json))?.content||'')===hash)
  const record=b.flags[d.ref]??={}
  const now=Date.now()
  record.pdp={hash,state:'pending',at:now}
  b.version++
  b.audit.push({id:randomUUID(),actor:actor.slice(0,16),job:d.job,doc:d.id,at:now,op:'pdp',messages:['Envoi autorisé · '+d.ref],slack:[]})
  check((await db.setJSON(key,b,{onlyIfMatch:entry.etag})).modified)
  error='uncertain'
  const receipt=await api('invoices',xml)
  check(positive(receipt.id))
  await db.setJSON(prefix+'receipt/'+hash,{id:receipt.id,at:now},{onlyIfNew:true})
  const current=await db.getWithMetadata(key,json),flags=current.data.flags[d.ref]
  check(flags.pdp.hash===hash)
  flags.pdp={hash,state:'submitted',id:receipt.id,at:now}
  flags.sent=now;flags.evidence='SUPER PDP '+receipt.id
  current.data.version++
  check((await db.setJSON(key,current.data,{onlyIfMatch:current.etag})).modified)
  result={submitted:receipt.id}
 })
 return auth==='verified'&&result?result:{error}
}
