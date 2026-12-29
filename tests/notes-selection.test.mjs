import {test} from 'node:test'
import assert from 'node:assert/strict'
await import('../js/notes-editor.js')
const {wordRange}=globalThis.CDBNotes
test('Double-clic : mots français, caractères accentués, apostrophes et limites du texte',()=>{
 assert.deepEqual(wordRange("Un élève découvre l’offre.",5),{index:3,length:5})
 assert.deepEqual(wordRange("Un élève découvre l’offre.",21),{index:18,length:7})
 assert.deepEqual(wordRange("Contexte",8),{index:0,length:8})
 assert.equal(wordRange("   ",1),null)
 assert.equal(wordRange("Texte",-1),null)
 assert.equal(wordRange("Texte",10),null)
})
