// Service partagé Annuaire des Entreprises (API publique DINUM, côté serveur).
// Ne renvoyer que les données de l'entreprise utiles à la qualification : pas de dirigeants.
export const validFirm=q=>typeof q==='string'&&/^[\p{L}\d &.'’()+,-]{3,100}$/u.test(q)&&!/\.(fr|com|net|org|io)$/i.test(q)
const text=(v,max=300)=>typeof v==='string'?v.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,max):''
export function normalizeFirm(x,now=Date.now()){
 if(!x||!/^\d{9}$/.test(x.siren))return null
 return {name:text(x.nom_raison_sociale||x.nom_complet),siren:x.siren,siret:/^\d{14}$/.test(x.siege?.siret)&&x.siege.siret.startsWith(x.siren)?x.siege.siret:'',address:text(x.siege?.adresse),activity:text(x.activite_principale,20),city:text(x.siege?.libelle_commune,100),
  opposition:typeof x.opposition_diffusion_commerciale==='boolean'?x.opposition_diffusion_commerciale:null,
  diffusion:['O','P'].includes(x.statut_diffusion)?x.statut_diffusion:null,
  administrative:['A','C'].includes(x.etat_administratif)?x.etat_administratif:null,at:now}
}
export async function firms(q,{fetcher=globalThis.fetch,now=Date.now()}={}){
 if(!validFirm(q))throw Error('Recherche invalide.')
 const url=new URL('https://recherche-entreprises.api.gouv.fr/search')
 url.searchParams.set('q',q);url.searchParams.set('per_page','5');url.searchParams.set('etat_administratif','A')
 const res=await fetcher(url.href,{redirect:'error',signal:AbortSignal.timeout(5000),headers:{Accept:'application/json','User-Agent':'CDBProjects-Workspace/1.0'}})
 if(!res.ok)throw Error('Annuaire indisponible.')
 const data=await res.json()
 if(!Array.isArray(data.results))throw Error('Réponse de l’annuaire invalide.')
 return data.results.slice(0,5).map(x=>normalizeFirm(x,now)).filter(Boolean)
}
export async function exactFirm(siren,opts){
 if(typeof siren!=='string'||!/^\d{9}$/.test(siren))throw Error('SIREN invalide.')
 return (await firms(siren,opts)).find(x=>x.siren===siren)||null
}
// L'absence d'opposition publique n'est pas une autorisation de prospection.
export const registryBlocked=r=>r?.registry?.opposition===true||r?.registry?.administrative==='C'
