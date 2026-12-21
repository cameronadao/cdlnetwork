import {mkdir,copyFile,writeFile} from 'node:fs/promises'
import {ledger} from './pdp-ledger.mjs'
const data=await ledger(process.env)
console.log('SUPER PDP',data.submitted?'TEST_SENT':'READ_ONLY',data.rows.length,data.events)
await mkdir('sandbox-result',{recursive:true})
await writeFile('sandbox-result/status.json',JSON.stringify(data))
await copyFile('pdp.html','sandbox-result/index.html')
await copyFile('js/finance.js','sandbox-result/finance.js')
import {readFile} from 'node:fs/promises'
import {cases} from './pdp-cases.mjs'
await writeFile('sandbox-result/cases.json',JSON.stringify(cases()))
await copyFile('scripts/pdp-interface.js','sandbox-result/cases.js')
for(const dir of ['js','css'])await mkdir('sandbox-result/'+dir,{recursive:true})
const html=await readFile('workspace.html','utf8')
for(const [,file] of html.matchAll(/(?:src|href)="\/(js\/[\w-]+\.js|css\/[\w-]+\.css)/g)){
 if(file!=='js/workspace.js')await copyFile(file,'sandbox-result/'+file)
}
const source=await readFile('js/workspace.js','utf8')
const styles=(await readFile('pdp.html','utf8')).split('<style>')[1].split('</style>')[0]
 .replaceAll('body',':host')+' :host{display:block;min-width:0;padding:16px;box-sizing:border-box}main{min-width:0}select{box-sizing:border-box}header{align-items:center}'
const simulation=(await readFile('scripts/pdp-interface.js','utf8')).replace("document.getElementById('finance').after(root)","mount.after(root)")
const ui=source.replace('async function api(action,values={}){',`async function api(action,values={}){
 if(action==='list')return {rows:[],forms:[]}
 if(action==='sessionCheck')return {}
 throw Error('Aperçu isolé · Action indisponible')`)
 .replace('let view=selected?3:0','let view=13')
 .replace('financePanel(p,rs)',`const host=document.createElement('div')
 host.style.minWidth='0'
 p.append(host)
 const shadow=host.attachShadow({mode:'open'})
 const style=document.createElement('style')
 style.textContent=${JSON.stringify(styles)}
 const mount=document.createElement('div')
 shadow.append(style,mount)
 financePanel(mount,rs)
 ${simulation}
 return`)
 .replace("$('exit').hidden=false","$('exit').hidden=true")
if(!ui.includes("financePanel(mount,rs)")||!ui.includes("Aperçu isolé")||!ui.includes('let view=13'))throw Error('CRM preview unavailable')
await writeFile('sandbox-result/js/workspace.js',ui)
await writeFile('sandbox-result/workspace.html',html.replace('<meta charset="utf-8">','<meta charset="utf-8"><meta name="robots" content="noindex"><meta http-equiv="Content-Security-Policy" content="connect-src https://deploy-preview-69--cdbprojects.netlify.app/status.json https://deploy-preview-69--cdbprojects.netlify.app/cases.json https://deploy-preview-69--cdbprojects.netlify.app/.netlify/functions/pdp-preview; form-action \'none\'; frame-src \'self\'; worker-src \'none\'">').replace('<header><img src="/assets/images/logo.png" alt="CDB Projects">','<div style="background:#fff0bf;text-align:center;padding:12px">Bac à sable · Dossiers fictifs · Enregistrement désactivé</div><header>'))

import {validateExamples} from './pdp-validation.mjs'
if(process.env.CONTEXT==='deploy-preview'&&process.env.REVIEW_ID==='69'){
 const checks=await validateExamples(process.env)
 await writeFile('sandbox-result/ubl-check.json',JSON.stringify(checks))
 console.log('UBL validation',JSON.stringify(checks))
}
