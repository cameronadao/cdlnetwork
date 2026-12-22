import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {digest,makeToken,validToken,validEmail,restockUrl} from '../netlify/functions/_shared/restock.mjs';
import restockAlert from '../netlify/functions/restock-alert.mjs';

const window = {};
vm.runInNewContext(readFileSync(new URL('../js/store-links.js',import.meta.url),'utf8'),{window,URL});
const resolve = window.CDB_STORE_LINKS.resolve;
test('checkout links preserve platform and localized editions',()=>{
  assert.equal(resolve({id:'the-chefs-method'},'fr').url,'https://buy.stripe.com/8x214n8HO2DAcHK1B14Vy0e?locale=fr');
  const product={id:'example',purchaseUrl:{fr:'https://books.apple.com/fr/book/id123',en:'https://books.apple.com/us/book/id456'}};
  assert.match(resolve(product,'fr').url,/id123$/);
  assert.match(resolve(product,'en').url,/id456$/);
  assert.equal(resolve({id:'example',purchaseUrl:'https://payhip.com/b/abc123'},'fr').url,'https://payhip.com/buy?link=abc123');
  assert.equal(resolve({id:'example',purchaseUrl:'https://evil.example/b/abc123'},'fr'),null);
  assert.equal(resolve({id:'example',checkoutProvider:'stripe'},'fr').type,'stripe');
});
test('restock tokens and email validation',()=>{
  const token=makeToken();
  assert.ok(validToken(token)); assert.notEqual(token,makeToken());
  assert.match(digest(token),/^[a-f0-9]{64}$/);
  assert.equal(validToken('bad'),false);
  assert.ok(validEmail('client@example.com')); assert.equal(validEmail('invalid'),false);
  const url=new URL(restockUrl(token,'confirm','fr'));
  assert.equal(url.search,''); assert.match(url.hash,/action=confirm/);
});
test('restock endpoint rejects cross-origin and invalid requests before storage',async()=>{
  const req=(origin,body)=>new Request('https://cdbprojects.com/api/restock-alert',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)});
  assert.equal((await restockAlert(req('https://evil.example',{}))).status,403);
  assert.equal((await restockAlert(req('https://cdbprojects.com',{email:'bad',consent:true}))).status,400);
  assert.equal((await restockAlert(req('https://cdbprojects.com',{action:'confirm',token:'bad'}))).status,400);
});
