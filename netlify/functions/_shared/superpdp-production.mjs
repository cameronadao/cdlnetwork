// Fixed CDB tenant. Never return credentials, tokens or upstream response bodies.
export async function checkSuperPdp(context,env=process.env,request=fetch,consume){
 if(context?.deploy?.context!=='production'||context.deploy.published!==true||
    context.site?.id!=='19d3e1ef-4882-44ff-a458-0bcba6fbc791')return 'blocked'
 const id=env.SUPERPDP_CLIENT_ID,secret=env.SUPERPDP_CLIENT_SECRET
 if(!id?.trim()||!secret?.trim())return 'missing'
 if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id))return 'application'
 const options={redirect:'error',signal:AbortSignal.timeout(8000)}
 try{
  const auth=await request('https://api.superpdp.tech/oauth2/token',{
   ...options,method:'POST',body:new URLSearchParams({grant_type:'client_credentials',client_id:id,client_secret:secret})
  })
  if(!auth.ok)return 'oauth'
  const token=(await auth.json())?.access_token
  if(typeof token!=='string'||!token.trim())return 'oauth'
  const res=await request('https://api.superpdp.tech/v1.beta/companies/me',{
   ...options,method:'GET',headers:{Authorization:'Bearer '+token}
  })
  if(!res.ok)return 'unavailable'
  const company=await res.json()
  if(company?.id!==144506||company.sandbox===true||company.is_sandbox===true||
     (company.siren!=null&&String(company.siren)!=='989337092'))return 'company'
  if(consume)await consume(token)
  return 'verified'
 }catch{return 'unavailable'}
}
