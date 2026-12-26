// Lecture seule des contacts et comptes enregistrés dans Apollo.
// La recherche de personnes est distincte des contacts enregistrés.
// Aucune réponse brute n'est renvoyée ni journalisée : seuls les champs utiles sont extraits.
export const APOLLO_BASE='https://api.apollo.io/api/v1'
export const PER_PAGE=100
const endpoints={
 contacts:{path:'/contacts/search',list:'contacts',sort:'contact_created_at'},
 accounts:{path:'/accounts/search',list:'accounts',sort:'account_created_at'}
}
export class ApolloError extends Error{
 constructor(status,message,retryAfter=null){super(message);this.status=status;this.retryAfter=retryAfter}
}
export function apolloMessage(status){
 if(status===401)return 'Clé Apollo refusée (HTTP 401). Vérifie APOLLO_API_KEY dans Netlify.'
 if(status===403)return 'Accès refusé par Apollo (HTTP 403). Cet endpoint n’est pas inclus dans le forfait ou la clé n’a pas ce droit.'
 if(status===422)return 'Requête refusée par Apollo (HTTP 422).'
 if(status===429)return 'Quota Apollo atteint (HTTP 429). Réessaie plus tard.'
 if(status>=500)return 'Apollo indisponible (HTTP '+status+'). Réessaie plus tard.'
 if(status===0)return 'Apollo n’a pas répondu dans le délai imparti.'
 return 'Réponse Apollo inattendue (HTTP '+status+').'
}
const s=v=>v==null?'':String(v)
const workPhone=x=>{
 const list=Array.isArray(x.phone_numbers)?x.phone_numbers:[]
 const pro=list.find(p=>/work|hq|corporate|office/i.test(s(p?.type)))
 return s(pro?.sanitized_number||pro?.raw_number||x.sanitized_phone||'')
}
export function mapContact(x){
 const org=x.organization||x.account||{}
 const email=s(x.email)
 return {
  personId:s(x.person_id||x.person?.id),
  apolloId:s(x.id),
  firstName:s(x.first_name),
  lastName:s(x.last_name),
  // Apollo renvoie un e-mail fictif tant qu'il n'est pas débloqué : on l'ignore.
  email:/not_unlocked|@domain\.com$/i.test(email)?'':email,
  phone:workPhone(x),
  title:s(x.title),
  company:s(x.organization_name||org.name),
  industry:s(org.industry||x.industry),
  size:s(org.estimated_num_employees??''),
  website:s(org.website_url),
  domain:s(org.primary_domain||org.domain),
  linkedin:s(x.linkedin_url),
  city:s(x.city),
  country:s(x.country)
 }
}
export function mapAccount(x){
 return {
  apolloId:s(x.id),
  company:s(x.name),
  industry:s(x.industry),
  size:s(x.estimated_num_employees??''),
  website:s(x.website_url),
  domain:s(x.primary_domain||x.domain),
  linkedin:s(x.linkedin_url),
  phone:s(x.sanitized_phone||x.phone||x.primary_phone?.sanitized_number||''),
  city:s(x.city),
  country:s(x.country)
 }
}
// Une page par appel de fonction : le navigateur enchaîne les pages, ce qui reste sous la limite
// d'exécution Netlify et permet d'interrompre proprement en cas de quota.
export async function apolloSearch(kind,page,{key=process.env.APOLLO_API_KEY,fetchImpl=fetch,timeout=8000}={}){
 const e=endpoints[kind]
 if(!e||!Number.isInteger(page)||page<1)throw new ApolloError(400,'Paramètres de synchronisation invalides.')
 if(!key)throw new ApolloError(401,'APOLLO_API_KEY absente du serveur.')
 let res
 try{
  res=await fetchImpl(APOLLO_BASE+e.path,{method:'POST',redirect:'error',signal:AbortSignal.timeout(timeout),
   headers:{'Content-Type':'application/json','Cache-Control':'no-cache','X-Api-Key':key},
   body:JSON.stringify({page,per_page:PER_PAGE,sort_by_field:e.sort,sort_ascending:true})})
 }catch{throw new ApolloError(0,apolloMessage(0))}
 if(!res.ok){
  const wait=Number(res.headers?.get?.('retry-after'))
  throw new ApolloError(res.status,apolloMessage(res.status),Number.isFinite(wait)&&wait>0?Math.min(wait,3600):null)
 }
 let body
 try{body=await res.json()}catch{throw new ApolloError(502,'Réponse Apollo illisible.')}
 const raw=body?.[e.list]
 if(raw!=null&&!Array.isArray(raw))throw new ApolloError(502,'Réponse Apollo illisible.')
 const items=(raw||[]).filter(x=>x&&typeof x==='object').map(kind==='contacts'?mapContact:mapAccount)
 const p=body.pagination||{}
 const totalPages=Number.isInteger(p.total_pages)?p.total_pages:(items.length<PER_PAGE?page:page+1)
 const totalEntries=Number.isInteger(p.total_entries)?p.total_entries:null
 return {items,page,totalPages,totalEntries}
}

export async function discover({keywords,title,location,page=1},{key=process.env.APOLLO_API_KEY,fetchImpl=fetch}={}){
 const params={page,per_page:15}
 if(keywords)params.q_keywords=keywords
 if(title)params.person_titles=[title]
 if(location)params.person_locations=[location]
 const res=await fetchImpl(APOLLO_BASE+'/mixed_people/api_search',{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
  headers:{'Content-Type':'application/json','X-Api-Key':key},body:JSON.stringify(params)})
 if(!res.ok)throw new ApolloError(res.status,apolloMessage(res.status))
 const data=await res.json()
 if(!Array.isArray(data.people))throw new ApolloError(502,apolloMessage(502))
 return data.people.slice(0,15).map(x=>({...mapContact(x),apolloId:'',personId:x.id}))
}
