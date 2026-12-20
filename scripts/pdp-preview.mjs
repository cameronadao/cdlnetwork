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
const ui=source.replace('async function api(action,values={}){',`async function api(action,values={}){
 if(action==='list')return {rows:[],forms:[]}
 if(action==='sessionCheck')return {}
 throw Error('Aperçu isolé · Action indisponible')`)
 .replace('let view=selected?3:0','let view=13')
 .replace('financePanel(p,rs)',`const frame=document.createElement('iframe')
 frame.src='/'
 frame.title='Finance · Bac à sable'
 frame.style='width:100%;height:1300px;border:none'
 p.append(frame)
 return`)
 .replace("$('exit').hidden=false","$('exit').hidden=true")
if(!ui.includes("frame.src='/'")||!ui.includes("Aperçu isolé")||!ui.includes('let view=13'))throw Error('CRM preview unavailable')
await writeFile('sandbox-result/js/workspace.js',ui)
await writeFile('sandbox-result/workspace.html',html.replace('<meta charset="utf-8">','<meta charset="utf-8"><meta name="robots" content="noindex"><meta http-equiv="Content-Security-Policy" content="connect-src \'none\'; form-action \'none\'; frame-src \'self\'; worker-src \'none\'">').replace('<header><img src="/assets/images/logo.png" alt="CDB Projects">','<div style="background:#fff0bf;text-align:center;padding:12px">Bac à sable · Dossiers fictifs · Enregistrement désactivé</div><header>'))
