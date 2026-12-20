import {mkdir,copyFile,writeFile} from 'node:fs/promises'
import {ledger} from './pdp-ledger.mjs'
const data=await ledger(process.env)
console.log('SUPER PDP',data.submitted?'TEST_SENT':'READ_ONLY',data.rows.length,data.events)
await mkdir('sandbox-result',{recursive:true})
await writeFile('sandbox-result/status.json',JSON.stringify(data))
await copyFile('pdp.html','sandbox-result/index.html')
await copyFile('js/finance.js','sandbox-result/finance.js')
