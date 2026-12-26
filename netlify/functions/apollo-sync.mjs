import {prospectStore} from './_shared/pipeline.mjs'
import {handleProspecting} from './_shared/prospecting.mjs'
import {apolloSearch} from './_shared/apollo.mjs'

// One read-only pass per hour. Resume large accounts at the next invocation.
export async function syncSaved(pdb,search,clock=Date.now){
 const deadline=clock()+20500
 for(const kind of ['contacts','accounts']){
  const key='meta/auto-'+kind
  let cursor=await pdb.get(key,{type:'json'})||{page:1}
  while(clock()<deadline){
   const [result,status]=await handleProspecting({action:'prSync',kind,...cursor},{pdb,now:clock(),apolloReady:true,search})
   cursor=status===200&&result.nextPage?{page:result.nextPage,runId:result.runId}:{page:1}
   await pdb.setJSON(key,cursor)
   if(status!==200)return false
   if(!result.nextPage)break
  }
  if(clock()>=deadline)break
 }
 return true
}
export default async function run(req,context){
 if(context?.deploy?.context!=='production'||!context.deploy.published||!process.env.APOLLO_API_KEY)return
 const success=await syncSaved(prospectStore(),(kind,page)=>apolloSearch(kind,page,{timeout:5000}))
 if(!success)console.warn('Synchronisation Apollo interrompue. Voir Prospection > Historique.')
}
