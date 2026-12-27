// Exécution locale, navigateur réel + point d'entrée CRM simulé sur stockage mémoire.
// Aucun accès réseau réel, aucun envoi ni changement de données de production.
import {register} from 'node:module'
import {createRequire} from 'node:module'
import {readFile} from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'
import {getStore} from './helpers/fake-blobs.mjs'
register('./helpers/stub-hooks.mjs',import.meta.url)
const require=createRequire(import.meta.url),{chromium}=require('playwright')
const {default:handler}=await import('../netlify/functions/cdb-sales.mjs')
const {hash}=await import('../netlify/functions/_shared/pipeline.mjs')
const token='9'.repeat(64),origin='https://cdbprojects.com',cookie='__Host-cdbsales='+token
await getStore({name:'cdb-sales-v1'}).setJSON('session/'+hash(token),{until:Date.now()+3600000})
const context={deploy:{context:'production',published:true}}
const req=body=>new Request(origin+'/.netlify/functions/cdb-sales',{method:'POST',headers:{origin,'X-CDB':'workspace',cookie,'content-type':'application/json'},body:JSON.stringify(body)})
const call=async body=>{const r=await handler(req(body),context);const x=await r.json();assert.ok(r.ok,JSON.stringify(x));return x}
const account=await call({action:'prCreate',kind:'accounts',fields:{company:'Atelier Fictif',domain:'atelier.example.org'}})
const contact=await call({action:'prCreate',kind:'contacts',fields:{firstName:'Test',lastName:'Client',company:'Atelier Fictif',email:'test@example.org'}})
const lead=await call({action:'create',name:'Dossier Fictif',email:'dossier@example.org'})
const browser=await chromium.launch({executablePath:process.env.CDB_CHROMIUM||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']})
const page=await browser.newPage({viewport:{width:1280,height:900},timezoneId:'Europe/Paris',serviceWorkers:'block'})
const errors=[];page.on('pageerror',e=>errors.push(String(e)))
page.on('dialog',d=>d.accept())
const root=process.cwd()
await page.route('**/*',async route=>{
 const u=new URL(route.request().url())
 if(u.origin!==origin)return route.abort()
 if(u.pathname==='/\.netlify/functions/cdb-sales'||u.pathname==='/.netlify/functions/cdb-sales'){
  const r=await handler(req(route.request().postDataJSON()),context)
  return route.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:await r.text()})
 }
 try{
  const file=path.join(root,u.pathname==='/workspace'?'workspace.html':u.pathname)
  if(!file.startsWith(root+'/'))return route.abort()
  const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.png':'image/png','.webmanifest':'application/manifest+json','.json':'application/json'}[path.extname(file)]||'application/octet-stream'
  return route.fulfill({status:200,contentType:mime,body:await readFile(file)})
 }catch{return route.fulfill({status:404,body:''})}
})
const waitText=async(text,loc=page)=>loc.getByText(text,{exact:false}).first().waitFor({state:'visible',timeout:10000})
const nav=async name=>page.locator('#tabs').getByRole('button',{name:new RegExp('^'+name+'(?: ·|$)')}).click()
const modal=page.locator('#prospectDialog')
try{
 await page.goto(origin+'/workspace');await page.locator('#board').waitFor({state:'visible'})
 await nav('Prospection')
 await page.getByRole('tab',{name:/Entreprises/}).click()
 await waitText('Atelier Fictif')
 // Ensure the list row actually opens via its native label.
 await page.getByText('Atelier Fictif',{exact:true}).first().click()
 await modal.waitFor({state:'visible'})
 await modal.getByText('Programmer la prochaine action',{exact:true}).click()
 await modal.getByLabel('Action à réaliser').fill('Relance plaquette')
 await modal.getByLabel('Canal de la prochaine action').selectOption('Instagram')
 await modal.getByRole('button',{name:'Demain',exact:true}).click()
 await modal.getByRole('button',{name:'Programmer la relance'}).click()
 await waitText('Relance plaquette · Instagram',modal)
 await modal.getByText('Enregistrer une activité réalisée',{exact:true}).click()
 await modal.getByLabel('Type d’activité').selectOption('Plaquette envoyée')
 await modal.getByLabel('Canal de l’activité').selectOption('Instagram')
 await modal.getByLabel('Compte rendu / document envoyé').fill('Plaquette Atelier_Fictif.pdf')
 await modal.getByRole('button',{name:'Ajouter au journal'}).click()
 await waitText('Historique commercial · 1 activité',modal)
 await modal.getByText('Historique commercial',{exact:false}).click()
 await waitText('Plaquette Atelier_Fictif.pdf',modal)
 await modal.getByRole('button',{name:'Fermer',exact:true}).click()
 await nav('Ma journée');await waitText('Relance plaquette')
 await nav('Relances');await waitText('Relance plaquette')
 await nav('Calendrier');await waitText('Prospection · Relance plaquette')
 await page.getByRole('button',{name:'Atelier Fictif',exact:true}).click()
 await modal.getByLabel('Associer cette entreprise à un dossier existant').selectOption(lead.id)
 await modal.getByRole('button',{name:'Associer le suivi de l’entreprise'}).click()
 await waitText('Historique de prospection associé')
 await page.locator('#detail').getByText('Historique commercial',{exact:false}).click()
 await waitText('Plaquette Atelier_Fictif.pdf',page.locator('#detail'))
 assert.equal((await call({action:'list'})).rows.length,1)
 // Contact also receives activity without creating dossier. Convert only on explicit action.
 await nav('Prospection')
 await page.getByRole('tab',{name:/Contacts/}).click()
 await page.getByText('Test Client',{exact:true}).first().click()
 await modal.getByText('Enregistrer une activité réalisée',{exact:true}).click()
 await modal.getByLabel('Compte rendu / document envoyé').fill('Premier contact documenté')
 await modal.getByRole('button',{name:'Ajouter au journal'}).click()
 await waitText('Historique commercial · 1 activité',modal)
 await modal.getByRole('button',{name:'Convertir en dossier commercial'}).click()
 await waitText('Historique de prospection associé')
 assert.equal((await call({action:'list'})).rows.length,2)
 await nav('Relances')
 const item=page.locator('.relances .memo').filter({hasText:'Relance plaquette'})
 await item.getByRole('button',{name:'Faite',exact:true}).click()
 await waitText('Aucune relance prospect planifiée')
 const list=await call({action:'prospects'}),r=list.accounts.find(x=>x.id===account.id)
 assert.equal(r.followup.next,null);assert.equal(r.followup.entries.length,2)
 assert.equal(errors.length,0,errors.join('\n'))
 console.log('BROWSER PASS: entreprise, canal, échéance, journal, Ma journée, Relances, Calendrier, association dossier, conversion contact, clôture, zéro erreur JS.')
 await page.setViewportSize({width:390,height:844})
 await page.locator('#dock').getByRole('button',{name:'Plus',exact:true}).click()
 await page.locator('#more').getByRole('button',{name:'Prospection',exact:true}).click()
 await page.getByRole('tab',{name:/Entreprises/}).click()
 await page.getByText('Atelier Fictif',{exact:true}).first().click()
 await modal.waitFor({state:'visible'})
 const overflow=await modal.evaluate(e=>({scroll:e.scrollWidth,client:e.clientWidth}))
 assert.ok(overflow.scroll<=overflow.client+2,JSON.stringify(overflow))
 await modal.getByRole('button',{name:'Suivi commercial ↓'}).click();await page.waitForTimeout(500)
 await page.screenshot({path:'/tmp/cdb-prospection-mobile-qa.png'})
 console.log('BROWSER PASS: mobile, fiche accessible sans débordement horizontal.')
}finally{await browser.close()}
