// Light copies of the covers shown on the category pages.
// Run after changing a cover or data/category-pages.json: node scripts/category-covers.mjs (needs cwebp).
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..',import.meta.url)), dir = 'assets/images/category-covers';
const sourceOf = cover => join(root,decodeURIComponent(cover.replace(/^\//,'').split('?')[0]));

// The name carries a fingerprint of the original, so a replaced cover never shows an old copy.
export function lightName(cover) {
  // Remote covers are shown as they are.
  if (/^https?:/.test(cover) || !/\.(png|jpe?g|webp|avif)$/i.test(sourceOf(cover)) || !existsSync(sourceOf(cover))) return null;
  const source = sourceOf(cover), hash = createHash('sha256').update(readFileSync(source)).digest('hex').slice(0,8);
  return basename(source,extname(source)).replace(/[^\w-]+/g,'-')+'-'+hash+'.webp';
}

// Falls back to the original when no light copy exists.
export function lightCover(cover) {
  const name = lightName(cover);
  return name && existsSync(join(root,dir,name)) ? '/'+dir+'/'+name : cover;
}

export function categoryCovers() {
  const read = file => JSON.parse(readFileSync(join(root,file),'utf8'));
  const data = read('data/products.json'), products = Array.isArray(data) ? data : data.products;
  const ids = new Set(Object.values(read('data/category-pages.json')).flatMap(c=>c.products));
  return [...new Set(products.filter(p=>ids.has(p.id)).flatMap(p=>['fr','en'].map(lang=>p.covers?.[lang] || p.cover)).filter(Boolean))];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(join(root,dir),{recursive:true});
  const kept = new Set();
  let before = 0, after = 0;
  for (const cover of categoryCovers()) {
    const name = lightName(cover);
    if (!name) { console.log('Kept as is: '+cover); continue; }
    const source = sourceOf(cover), target = join(root,dir,name);
    // 600 px covers a card of about 290 px on a high-density screen. Smaller covers keep their size.
    const width = Number(execFileSync('sips',['-g','pixelWidth',source],{encoding:'utf8'}).match(/pixelWidth: (\d+)/)[1]);
    // cwebp cannot read AVIF, so sips turns it into a temporary PNG first.
    let input = source;
    if (/\.avif$/i.test(source)) { input = join(tmpdir(),name+'.png'); execFileSync('sips',['-s','format','png',source,'--out',input],{stdio:'ignore'}); }
    if (!existsSync(target)) execFileSync('cwebp',['-quiet','-q','82','-m','6','-sharp_yuv','-metadata','icc',...(width>600 ? ['-resize','600','0'] : []),input,'-o',target]);
    if (input !== source) rmSync(input);
    const a = statSync(source).size, b = statSync(target).size;
    if (b >= a) { rmSync(target); console.log('Original already lighter: '+cover); continue; }
    kept.add(name); before += a; after += b;
    console.log(Math.round(a/1024)+' KB -> '+Math.round(b/1024)+' KB  '+width+'px  '+name);
  }
  for (const file of readdirSync(join(root,dir))) if (!kept.has(file)) rmSync(join(root,dir,file));
  console.log(kept.size+' covers, '+Math.round(before/1024)+' KB -> '+Math.round(after/1024)+' KB');
}
