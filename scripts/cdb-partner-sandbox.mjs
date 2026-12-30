// Local-only, no credentials, no outbound network. Not included in the Netlify site.
// Run: node scripts/cdb-partner-sandbox.mjs
import { createServer } from 'node:http';
import { createHmac, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import partnerLink from '../netlify/functions/cdb-partner-link.mjs';
import partnerWebhook from '../netlify/functions/cdb-partner-webhook.mjs';
import { makeHandler } from '../netlify/functions/cdb-partner-dashboard.mjs';
import { initLibrary, libraryRoutes } from './cdb-library-local.mjs';
import { adminState, adminRoutes } from './cdb-partner-admin-local.mjs';
import { tierRate } from '../netlify/functions/_shared/cdb-partners.mjs';

const ROOT = new URL('../',import.meta.url), MOCK = 'https://cdb-sandbox.invalid', SECRET = 'local-simulation-only';
const EMAIL='partner@example.test', EMAIL2='second@example.test', TOKEN='sandbox-token-partner-001', TOKEN2='sandbox-token-partner-002';
const CODE='sandboxPartnerCode001', CODE2='sandboxPartnerCode002', UID='11111111-1111-4111-8111-111111111111', UID2='22222222-2222-4222-8222-222222222222';
const id=()=>randomUUID().replaceAll('-','');
const headers={'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer'};
const json=(value,status=200)=>Response.json(value,{status,headers});
const html=(text,status=200)=>new Response(text,{status,headers:{...headers,'content-type':'text/html;charset=utf-8','content-security-policy':"default-src 'self';script-src 'self';style-src 'self' 'unsafe-inline';base-uri 'none';form-action 'self';frame-ancestors 'none'"}});
const redirect=location=>new Response(null,{status:303,headers:{...headers,location}});
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function freshState(){
  return {...adminState(),...initLibrary(),partners:[{id:'p1',auth_user_id:UID,code:CODE,contact_email:EMAIL,status:'active',terms_version:'sandbox-v1',accepted_at:'2026-01-01T00:00:00Z'},{id:'p2',auth_user_id:UID2,code:CODE2,contact_email:EMAIL2,status:'active',terms_version:'sandbox-v1',accepted_at:'2026-01-01T00:00:00Z'}],offers:['fr','en'].map(l=>({id:'offer-'+l,product_id:'sandbox-business-guide',locale:l,payment_link_id:'plink_sandbox'+l,payment_link_url:'https://buy.stripe.com/test_sandbox'+l,mode:'test',enabled:true})),sales:[],adjustments:[],otp:new Set(),last:null,events:[]};
}
function matches(row,key,operator){const value=row[key];if(operator==='not.is.null')return value!==null&&value!==undefined;const index=operator.indexOf('.');const op=operator.slice(0,index),arg=operator.slice(index+1);if(op==='eq')return String(value)===arg;if(op==='gte')return String(value)>=arg;if(op==='lt')return String(value)<arg;throw Error('Unsupported mock filter '+op);}
function selectRows(rows,params){const ignored=new Set(['select','limit','offset','order','on_conflict']);let out=rows.filter(row=>[...params].every(([k,v])=>ignored.has(k)||matches(row,k,v)));
  if(params.get('order')?.includes('sold_at.desc'))out.sort((a,b)=>String(b.sold_at).localeCompare(String(a.sold_at))||String(a.stripe_session_id).localeCompare(String(b.stripe_session_id)));
  const offset=Number(params.get('offset')||0),limit=Number(params.get('limit')||1000);out=out.slice(offset,offset+limit);
  const fields=params.get('select');return fields?out.map(r=>Object.fromEntries(fields.split(',').map(k=>[k,r[k]??null]))):out;
}
function makeMock(state){return async (input,opts={})=>{
  const url=new URL(input);if(url.origin!==MOCK)throw Error('Outbound network blocked by local sandbox');
  const method=opts.method||'GET',body=opts.body?JSON.parse(opts.body):null;
  if(url.pathname.startsWith('/auth/v1/')){
    const tokenFor=p=>p.id==='p1'?TOKEN:p.id==='p2'?TOKEN2:'sandbox-token-'+p.auth_user_id;
    const userFor=email=>state.partners.find(p=>p.contact_email===email&&p.status==='active');
    if(url.pathname.endsWith('/otp')&&method==='POST'){if(body.create_user!==false)return json({error:'Public signup disabled'},400);if(userFor(body.email))state.otp.add(body.email);return json({});}
    if(url.pathname.endsWith('/verify')&&method==='POST'){const p=userFor(body.email);if(!p||body.token!=='123456'||!state.otp.delete(body.email))return json({error:'Invalid test code'},401);return json({user:{id:p.auth_user_id},access_token:tokenFor(p),refresh_token:'never-return-this-test-token'});}
    if(url.pathname.endsWith('/user')&&method==='GET'){const token=opts.headers?.authorization,p=state.partners.find(p=>p.status==='active'&&token==='Bearer '+tokenFor(p));return p?json({id:p.auth_user_id}):json({error:'Unauthorized'},401);}
    return json({error:'Unknown mock auth'},404);
  }
  const tables={cdb_partners:state.partners,cdb_partner_offers:state.offers,cdb_partner_sales:state.sales,cdb_partner_adjustments:state.adjustments};
  const table=url.pathname.split('/').pop(),rows=tables[table];if(!rows)return json({error:'Unknown mock table'},404);
  if(method==='GET')return json(selectRows(rows,url.searchParams));
  if(method==='POST'&&(table==='cdb_partner_sales'||table==='cdb_partner_adjustments')){const field=url.searchParams.get('on_conflict');if(!field||!body[field])return json({error:'Missing conflict key'},400);if(!rows.some(r=>r[field]===body[field]))rows.push({...body});return new Response(null,{status:201});}
  if(method==='PATCH'&&table==='cdb_partner_sales'){for(const row of selectRows(rows,url.searchParams))Object.assign(row,body);return new Response(null,{status:204});}
  return json({error:'Unknown mock request'},405);
};}
function event(object,type='checkout.session.completed',livemode=false){return {id:'evt_'+id(),type,livemode,created:Math.floor(Date.now()/1000),data:{object}};}
function fixture(which='p1',locale='fr'){return {id:'cs_test_'+id(),client_reference_id:'cdbp_'+(which==='p2'?CODE2:CODE),payment_status:'paid',currency:'eur',payment_intent:'pi_test_'+id(),payment_link:'plink_sandbox'+locale,customer_details:{email:'customer@example.test'},amount_total:1200,total_details:{amount_tax:200}};}
async function sendEvent(evt){const raw=JSON.stringify(evt),t=Math.floor(Date.now()/1000),sig=createHmac('sha256',SECRET).update(t+'.'+raw).digest('hex');return partnerWebhook(new Request('http://127.0.0.1/api/cdb-partner-webhook',{method:'POST',headers:{'stripe-signature':`t=${t},v1=${sig}`},body:raw}));}
function simulateReconciliation(state){const period=new Date().toISOString().slice(0,7);for(const p of state.partners){const rows=state.sales.filter(s=>s.partner_id===p.id&&s.sold_at.startsWith(period)&&['pending','validated'].includes(s.status));const paid=state.sales.filter(s=>s.partner_id===p.id&&s.sold_at.startsWith(period)&&s.status==='paid').length;const rate=tierRate(rows.length+paid);for(const row of rows){row.status='validated';row.validated_at=new Date().toISOString();row.commission_rate=rate;row.commission_cents=Math.floor(row.amount_ex_tax_cents*rate/100);}}}
const css=`<style>body{margin:0;font:16px/1.6 system-ui,sans-serif;background:#f8f8f5;color:#171717}a{color:inherit}header{padding:18px 5%;background:#111;color:#fff;display:flex;flex-wrap:wrap;gap:18px;align-items:center}header a{color:white}header strong{margin-right:auto}.local-banner{padding:15px 5%;background:#fff0c9;color:#352500;font-size:.95rem;font-weight:650}main.local-controls{max-width:950px;margin:auto;padding:28px 20px}.actions{display:flex;flex-wrap:wrap;gap:10px;margin:12px 0}.actions button,.actions a{padding:11px 15px;border:1px solid #222;background:#fff;border-radius:4px;cursor:pointer;text-decoration:none;font:inherit}.actions button:focus-visible{outline:3px solid #286bc1}.summary{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px}.summary article{border:1px solid #ccc;padding:16px;background:white;border-radius:4px}.summary strong{font-size:1.75rem;display:block}.note{font-size:.92rem;color:#484848}table{width:100%;border-collapse:collapse;min-width:500px;background:white}td,th{padding:10px;border-bottom:1px solid #ddd;text-align:left}th{background:#111;color:#fff}.scroll{overflow:auto}form{margin:0}button{font:inherit}</style>`;
const layout=(lang,title,body,extra='')=>`<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${escape(title)}</title>${css}${extra}</head><body><header><strong>CDB Projects · LOCAL SANDBOX</strong><a href="/sandbox/workspace/">Workspace</a><a href="/sandbox/">Simulation</a><a href="/sandbox/admin/">Administration</a><a href="/sandbox/apply/">Candidature</a><a href="/fr/espace-affilie/">Portail FR</a><a href="/en/partner-portal/">Portal EN</a></header><div class="local-banner">MODE LOCAL — données fictives, aucune connexion à Stripe, Supabase ou un service d’e-mail. Ne saisissez aucune information réelle.</div>${body}</body></html>`;
function adminPage(state){const counts=Object.fromEntries(['pending','validated','review_required','paid'].map(s=>[s,state.sales.filter(x=>x.status===s).length]));const form=(action,label)=>`<form method="post" action="/sandbox/event"><input type="hidden" name="action" value="${action}"><button type="submit">${escape(label)}</button></form>`;const rows=state.sales.map(x=>`<tr><td>${escape(x.partner_id)}</td><td>${escape(x.status)}</td><td>${x.amount_ex_tax_cents/100} €</td><td>${x.commission_rate??'—'}</td><td>${x.commission_cents==null?'—':(x.commission_cents/100).toFixed(2)+' €'}</td></tr>`).join('');return layout('fr','Simulation CDB Partners',`<main class="local-controls"><h1>Test local CDB Partners</h1><p>Simulez les événements, puis vérifiez les données dans le portail. Pour vous connecter : <strong>${EMAIL}</strong> ou <strong>${EMAIL2}</strong>, demandez un code et entrez <strong>123456</strong>. Les données sont réinitialisées à chaque redémarrage.</p><div class="summary">${Object.entries(counts).map(([k,v])=>`<article><strong>${v}</strong>${escape(k)}</article>`).join('')}</div><h2>Transactions de test</h2><div class="actions"><a href="/api/cdb-partner-link?code=${CODE}&amp;product=sandbox-business-guide&amp;lang=fr">Ouvrir le checkout fictif</a>${form('paid','1 vente partenaire 1')}${form('ten','10 ventes partenaire 1')}${form('thirty','30 ventes partenaire 1')}${form('paid2','1 vente partenaire 2')}${form('duplicate','Renvoyer le dernier événement')}${form('refund','Rembourser la dernière vente')}${form('dispute','Contester la dernière vente')}${form('self','Auto-achat refusé')}${form('unpaid','Paiement incomplet refusé')}${form('mixed','Événement live refusé')}</div><h2>Rapprochement fictif</h2><p class="note">Le contrôle suivant ignore volontairement le délai de retenue réel : il est réservé au test et ne déclenche aucun versement.</p><div class="actions">${form('validate','Valider en simulation')}${form('pay','Marquer versé (fictif)')}${form('reset','Réinitialiser les données de test')}</div><h2>Journal des ventes</h2><div class="scroll"><table><thead><tr><th>Partenaire</th><th>Statut</th><th>HT</th><th>Taux %</th><th>Commission</th></tr></thead><tbody>${rows||'<tr><td colspan="5">Aucune transaction.</td></tr>'}</tbody></table></div><h2>Derniers événements simulés</h2><ul>${state.events.slice(-12).reverse().map(x=>`<li>${escape(x)}</li>`).join('')||'<li>Aucun événement.</li>'}</ul></main>`);}
async function portalPage(lang){const source=await readFile(new URL('partner-portal.html',ROOT),'utf8');const main=source.match(/<main class="eco-main eco-portal">[\s\S]*?<\/main>/)?.[0];if(!main)throw Error('Partner portal markup missing');const localized=main.replace(/<span data-home-lang="(fr|en)">([\s\S]*?)<\/span>/g,(_,l,inner)=>l===lang?inner:'').replace('href="/partners.html"','href="/sandbox/"');return layout(lang,lang==='fr'?'Espace affilié local':'Local partner dashboard',localized,'<link rel="stylesheet" href="/css/ecosystem.css"><script src="/js/cdb-partner-dashboard.js" defer></script>');}
export async function startSandbox({port=8787}={}){
  if(!Number.isInteger(port)||port<0||port>65535)throw Error('Invalid local port');let state=freshState();
  const oldFetch=globalThis.fetch, saved={};const env={CONTEXT:'local-sandbox',CDB_PARTNERS_MODE:'test',CDB_PARTNERS_PORTAL_ENABLED:'true',CDB_PARTNER_WEBHOOK_SECRET:SECRET,SUPABASE_URL:MOCK,SUPABASE_SECRET_KEY:'local-sandbox-key',SUPABASE_PARTNER_PUBLISHABLE_KEY:'local-sandbox-publishable-key'};
  for(const [k,v] of Object.entries(env)){saved[k]=process.env[k];process.env[k]=v;}
  const mockFetch=(...args)=>makeMock(state)(...args);globalThis.fetch=mockFetch;const dashboard=makeHandler({env,fetcher:mockFetch});
  async function route(req){const url=new URL(req.url),p=url.pathname;
    const admin=await adminRoutes(state,{html,json,redirect,layout,escape},req,url);if(admin)return admin;
    const library=await libraryRoutes(state,{html,json,redirect,layout,escape},req,url);if(library)return library;
    if(p==='/'||p==='/sandbox/')return req.method==='GET'?html(adminPage(state)):json({error:'Method not allowed'},405);
    if(p==='/fr/espace-affilie/'||p==='/en/partner-portal/')return html(await portalPage(p.startsWith('/fr/')?'fr':'en'));
    if(p==='/fr/bibliotheque/'||p==='/en/library/'){const lang=p.startsWith('/fr/')?'fr':'en';const source=await readFile(new URL('library.html',ROOT),'utf8');const main=source.match(/<main class="eco-main cdb-library-page"[\s\S]*?<\/main>/)?.[0];if(!main)return json({error:'Missing Library markup'},500);return html(layout(lang,'CDB Library · aperçu local',main.replace(/<span data-home-lang="(fr|en)">([\s\S]*?)<\/span>/g,(_,l,inner)=>l===lang?inner:'').replace(/href="\/(shop|academy|licensing|prestations)\.html"/g,'href="/sandbox/workspace/"'),'<link rel="stylesheet" href="/css/ecosystem.css"><script src="/js/cdb-library.js" defer></script>'));}
    if(p==='/data/cdb-library.json')return new Response(await readFile(new URL(p.slice(1),ROOT)),{headers:{...headers,'content-type':'application/json;charset=utf-8'}});
    if(/^\/(fr\/produits|en\/products)\/[a-z0-9-]+\/$/.test(p))return html(layout('fr','Fiche produit — simulation', '<main class="local-controls"><h1>Fiche produit — aperçu local</h1><p>Aucun fichier ni paiement réel. Ouvrir la boutique officielle séparément pour consulter le produit.</p><a href="/fr/bibliotheque/">Retour à CDB Library</a></main>'));
    if(p==='/css/ecosystem.css'||p==='/js/cdb-partner-dashboard.js'||p==='/js/cdb-library.js')return new Response(await readFile(new URL(p.slice(1),ROOT)),{headers:{...headers,'content-type':p.endsWith('.css')?'text/css;charset=utf-8':'application/javascript;charset=utf-8'}});
    if(p==='/api/cdb-partner-dashboard')return dashboard(req);
    if(p==='/api/cdb-partner-webhook')return partnerWebhook(req);
    if(p==='/api/cdb-partner-link'){const r=await partnerLink(req);if(r.status!==303)return r;const u=new URL(r.headers.get('location'));if(u.hostname!=='buy.stripe.com'||!u.pathname.startsWith('/test_sandbox'))return json({error:'Blocked any external checkout'},403);return redirect('/sandbox/checkout?'+new URLSearchParams({ref:u.searchParams.get('client_reference_id'),lang:u.pathname.endsWith('en')?'en':'fr',offer:u.pathname.slice(5)}));}
    if(p==='/sandbox/checkout'&&req.method==='GET'){const ref=url.searchParams.get('ref'),lang=url.searchParams.get('lang')==='en'?'en':'fr';const offer=state.offers.find(o=>o.enabled&&new URL(o.payment_link_url).pathname.slice(5)===(url.searchParams.get('offer')||'_sandbox'+lang));if(!offer||!state.partners.some(p=>p.status==='active'&&'cdbp_'+p.code===ref))return json({error:'Invalid simulated reference'},400);return html(layout('fr','Checkout fictif',`<main class="local-controls"><h1>Checkout fictif</h1><p>Produit : ${escape(offer.product_id)} (simulation) · 12 € TTC (10 € HT, 2 € de taxe fictive).</p><p>Aucune carte ni donnée client nécessaire. Cette action envoie un webhook signé simulé.</p><form method="post" action="/sandbox/event"><input type="hidden" name="action" value="checkout"><input type="hidden" name="ref" value="${escape(ref)}"><input type="hidden" name="lang" value="${lang}"><input type="hidden" name="offer" value="${escape(new URL(offer.payment_link_url).pathname.slice(5))}"><div class="actions"><button type="submit">Simuler le paiement</button></div></form></main>`));}
    if(p==='/sandbox/state'&&req.method==='GET')return json({sales:state.sales,adjustments:state.adjustments.length,events:state.events});
    if(p==='/sandbox/event'&&req.method==='POST'){
      const params=new URLSearchParams(await req.text()),action=params.get('action');let events=[];
      if(action==='reset'){state=freshState();return redirect('/sandbox/');}
      if(action==='validate'){simulateReconciliation(state);state.events.push('Rapprochement fictif exécuté');return redirect('/sandbox/');}
      if(action==='pay'){for(const s of state.sales.filter(x=>x.status==='validated')){s.status='paid';s.payout_reference='sandbox-only';}state.events.push('Versements fictifs marqués');return redirect('/sandbox/');}
      if(action==='duplicate'){if(state.last)events=[state.last];}
      else if(action==='refund'||action==='dispute'){const target=state.sales.at(-1);if(target)events=[event({payment_intent:target.payment_intent_id},action==='refund'?'charge.refunded':'charge.dispute.created')];}
      else if(action==='checkout'){const partner=state.partners.find(p=>p.status==='active'&&'cdbp_'+p.code===params.get('ref'));const locale=params.get('lang')==='en'?'en':'fr';const offer=state.offers.find(o=>o.enabled&&o.locale===locale&&new URL(o.payment_link_url).pathname.slice(5)===(params.get('offer')||'_sandbox'+locale));if(!partner||!offer)return json({error:'Invalid test checkout'},400);const s=fixture('p1',locale);s.client_reference_id='cdbp_'+partner.code;s.payment_link=offer.payment_link_id;events=[event(s)];}
      else if(['paid','ten','thirty','paid2','self','unpaid','mixed'].includes(action)){
        const count=action==='ten'?10:action==='thirty'?30:1,who=action==='paid2'||params.get('ref')==='cdbp_'+CODE2?'p2':'p1',locale=params.get('lang')==='en'?'en':'fr';
        events=Array.from({length:count},()=>{const s=fixture(who,locale);if(action==='self')s.customer_details.email=who==='p2'?EMAIL2:EMAIL;if(action==='unpaid')s.payment_status='unpaid';return event(s,'checkout.session.completed',action==='mixed');});
      }else return json({error:'Unknown simulated action'},400);
      for(const evt of events){const r=await sendEvent(evt);state.last=evt;state.events.push(`${action} · ${evt.type} · HTTP ${r.status}`);if(!r.ok)return json({error:'Simulated webhook returned '+r.status},500);}
      return redirect('/sandbox/');
    }
    return json({error:'Not found'},404);
  }
  const server=createServer(async (req,res)=>{try{
    const allowedHost=`127.0.0.1:${server.address().port}`,actual=req.headers.host;if(actual!==allowedHost&&actual!==`localhost:${server.address().port}`){res.writeHead(403);res.end('Loopback only');return;}
    if(req.headers.origin&&req.headers.origin!==`http://${actual}`){res.writeHead(403);res.end('Cross-origin blocked');return;}
    let body='';for await(const chunk of req){body+=chunk;if(body.length>100000){res.writeHead(413);res.end('Too large');return;}}
    const request=new Request('http://'+actual+req.url,{method:req.method,headers:req.headers,...(req.method==='GET'||req.method==='HEAD'?{}:{body})});const result=await route(request);res.writeHead(result.status,Object.fromEntries(result.headers));res.end(Buffer.from(await result.arrayBuffer()));
  }catch{res.writeHead(500,{'content-type':'text/plain'});res.end('Local sandbox request failed');}});
  const restore=()=>{globalThis.fetch=oldFetch;for(const [k,v] of Object.entries(saved)){if(v===undefined)delete process.env[k];else process.env[k]=v;}};
  try {await new Promise((ok,fail)=>{server.once('error',fail);server.listen(port,'127.0.0.1',ok)});}catch(e){restore();throw e;}
  return {url:`http://127.0.0.1:${server.address().port}`,fetch:oldFetch,close:async()=>{await new Promise(ok=>server.close(ok));restore();}};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){const p=process.argv[2]===undefined?8787:Number(process.argv[2]);const sandbox=await startSandbox({port:p});console.log('CDB Partners local test: '+sandbox.url+'/sandbox/ (no external services)');for(const sig of ['SIGINT','SIGTERM'])process.once(sig,async()=>{await sandbox.close();process.exit(0)});}
