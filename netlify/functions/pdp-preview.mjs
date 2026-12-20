import {ledger} from '../../scripts/pdp-ledger.mjs'
let cache
export default async function handler(req,context){
 const origin='https://deploy-preview-69--cdbprojects.netlify.app'
 if(context?.deploy?.context!=='deploy-preview'||context.site?.id!=='19d3e1ef-4882-44ff-a458-0bcba6fbc791'||new URL(req.url).origin!==origin||req.method!=='GET'||req.headers.get('x-cdb')!=='pdp-preview')return new Response(null,{status:404})
 const headers={'Cache-Control':'private, no-store'}
 try{
  if(!cache||cache.until<Date.now()){
   const env={CONTEXT:context.deploy.context,SITE_ID:context.site.id,HEAD:'feature/crm-finance'}
   for(const k of ['SUPERPDP_SANDBOX_CLIENT_ID','SUPERPDP_SANDBOX_CLIENT_SECRET'])env[k]=Netlify.env.get(k)
   cache={until:Date.now()+45000,data:ledger(env)}
  }
  return Response.json(await cache.data,{headers})
 }catch{return Response.json({unavailable:true},{status:503,headers})}
}
