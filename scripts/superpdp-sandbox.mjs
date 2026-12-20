import {createHash} from 'node:crypto'
import {pathToFileURL} from 'node:url'

// Only the Burger Queen sandbox application confirmed in the account.
const sandboxId='a0327d4bf01549fd38b1445d2ff3b0f9d9fe2e3f99e465b03e4793ace65d4ed3'
export async function probe(env,request=fetch,consume=async()=>{}){
 if(!['branch-deploy','deploy-preview'].includes(env.CONTEXT))return 'context_blocked'
 const branch=env.CONTEXT==='deploy-preview'?env.HEAD:env.BRANCH
 if(branch!=='feature/crm-finance')return 'branch_blocked'
 if(env.SITE_ID!=='19d3e1ef-4882-44ff-a458-0bcba6fbc791')return 'site_blocked'
 const {SUPERPDP_SANDBOX_CLIENT_ID:id,SUPERPDP_SANDBOX_CLIENT_SECRET:secret}=env
 if(!id||createHash('sha256').update(id).digest('hex')!==sandboxId)return 'sandbox_id_required'
 if(!secret?.trim())return 'secret_required'
 try{
  const response=await request('https://api.superpdp.tech/oauth2/token',{
   method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
   body:new URLSearchParams({grant_type:'client_credentials',client_id:id,client_secret:secret})
  })
  if(!response.ok)return 'http_'+response.status
  const data=await response.json()
  if(typeof data?.access_token!=='string'||!data.access_token.trim())return 'invalid_response'
  await consume(data.access_token)
  return 'authenticated'
 }catch{return 'connection_failed'}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const status=await probe(process.env)
 console.log(status)
 process.exitCode=status==='authenticated'?0:1
}
