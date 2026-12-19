import { getProducts } from './_shared/commerce.mjs';
import { restockStore,readEntry,sendRestockMail } from './_shared/restock.mjs';
export default async function dispatchRestock(request,context) {
  if (context?.deploy?.context !== 'production' || context.deploy.published !== true) return;
  const db = restockStore(), products = await getProducts();
  for await (const page of db.list({prefix:'request/',paginate:true})) {
    for (const blob of page.blobs) {
      try {
        const row = await readEntry(db,blob.key);
        if (!row) continue;
        const age = Date.now()-row.created;
        if (age > 180*86400000 || (row.status === 'pending' && age > 86400000)) {
          await db.delete(blob.key); await db.delete('token/'+row.tokenHash); continue;
        }
        const product = products.find(p => p.id === row.productId && p.status === 'published');
        if (!product || product.availability === 'out_of_stock' || row.status !== 'confirmed') continue;
        const fr = row.locale === 'fr', title = product.translations?.[row.locale]?.title || product.title;
        await sendRestockMail(row.email,fr ? 'Produit de nouveau disponible · CDB Projects' : 'Product available again · CDB Projects',
          (fr ? 'Ce produit est de nouveau disponible.' : 'This product is available again.')+'\n'+title+'\nhttps://cdbprojects.com/product.html?'+new URLSearchParams({id:product.id,lang:row.locale}),
          'restock-ready-'+row.tokenHash);
        await db.delete(blob.key); await db.delete('token/'+row.tokenHash);
      } catch { console.warn('Restock alert will be retried'); }
    }
  }
}
