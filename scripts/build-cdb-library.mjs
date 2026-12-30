// Produce only public catalogue discovery metadata. Never copy files, licences,
// checkout IDs, descriptions or rights evidence into the public Library index.
import {readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
const root=new URL('../',import.meta.url),list=v=>Array.isArray(v)?v:v?[v]:[];
export function libraryIndex(products,taxonomy,asOf=new Date().toISOString().slice(0,10)){
 const known=new Set(taxonomy.categories.map(c=>c.id)),seen=new Set();
 const index=[];for(const x of products){if(x.status!=='published'||!/^[a-z0-9][a-z0-9-]*$/.test(x.id))continue;if(seen.has(x.id))throw Error('Duplicate catalogue id '+x.id);seen.add(x.id);
 const locales=['fr','en'].filter(l=>list(x.language).includes(l)||x.translations?.[l]?.title||x.translations?.[l]?.description||x.translations?.[l]?.shortDescription);
 const editions=['fr','en'].filter(l=>list(x.language).includes(l)); // declared product languages, independent of listing translations
 const titles={},covers={};for(const l of locales){titles[l]=x.translations?.[l]?.title||x.title;const c=x.covers?.[l]||x.cover;if(typeof c==='string'&&/^\/assets\/images\/[^?#]+$/.test(c)&&!c.includes('..'))covers[l]=c;}
 index.push({id:x.id,title:x.title,titles,locales,editions,formats:list(x.formats),covers,tags:list(taxonomy.collectionTags[x.id]).filter(k=>known.has(k))});}
 return {version:2,asOf,categories:taxonomy.categories,products:index};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [products,taxonomy]=await Promise.all(['data/products.json','scripts/cdb-library-taxonomy.json'].map(f=>readFile(new URL(f,root),'utf8').then(JSON.parse)));
 const index=libraryIndex(products,taxonomy);await writeFile(new URL('data/cdb-library.json',root),JSON.stringify(index,null,2)+'\n');console.log(`Indexed ${index.products.length} entries, ${index.products.filter(x=>x.tags.length&&x.locales.length).length} curated; no rights granted.`);
}
