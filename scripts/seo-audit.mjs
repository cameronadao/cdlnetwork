// Free SEO check of the generated site. No account, no network.
//   node scripts/build-localized-routes.mjs && node scripts/seo-audit.mjs
//   node scripts/seo-audit.mjs --json     machine-readable output
// Exit code 1 when a blocking problem is found.
import { readFile, access } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { TITLE_MAX } from './seo.mjs';

export const DESC_MIN = 70, DESC_MAX = 160, MIN_LINKS = 3;
// Reached from the menu or footer of every page: no content link expected.
const MENU_PAGES = /\/(?:contact|ontourwithcam|notre-histoire|our-story)\/$|mentions-legales|legal-notice|confidentialite|privacy-policy|remboursements|refund-policy|conditions|terms/;
const origin = 'https://cdbprojects.com';

const decode = s => s.replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(+n))
  .replace(/&(amp|quot|apos|nbsp|lt|gt);/g,(_,x)=>({amp:'&',quot:'"',apos:"'",nbsp:' ',lt:'<',gt:'>'})[x]);
const text = s => decode(s.replace(/<[^>]+>/g,' ')).replace(/\s+/g,' ').trim();
const attr = (tag,name) => decode(tag.match(new RegExp('\\s'+name+'="([^"]*)"','i'))?.[1] ?? '');
const tags = (html,name) => html.match(new RegExp('<'+name+'\\b[^>]*>','gi')) || [];

export function readPage(html) {
  const clean = html.replace(/<!--[\s\S]*?-->/g,'');
  const visible = clean.replace(/<(script|style|template)\b[\s\S]*?<\/\1\s*>/gi,'');
  const metas = tags(clean,'meta');
  const meta = name => attr(metas.find(t=>attr(t,'name').toLowerCase()===name) || '','content');
  // The site menu and footer repeat on every page and sit outside <main>.
  const body = visible.match(/<main\b[\s\S]*<\/main>/i)?.[0] ?? '';
  return {
    title: text(clean.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? ''),
    description: meta('description'),
    noindex: /noindex/i.test(meta('robots')),
    canonical: attr(tags(clean,'link').find(t=>attr(t,'rel')==='canonical') || '','href'),
    h1: (visible.match(/<h1\b/gi) || []).length,
    placeholder: /\[(?:CHECK|À VÉRIFIER|A VERIFIER|TODO)\b/i.test(text(visible)),
    links: [...body.matchAll(/<a\b[^>]*>/gi)].map(m=>attr(m[0],'href')).filter(Boolean),
  };
}

// pages: [{url, html}], aliases and products: old address or product id -> {fr, en}
export function audit(pages, {aliases = {}, products = {}} = {}) {
  const issues = [], add = (level,rule,url,detail='') => issues.push({level,rule,url,detail});
  const known = new Map(pages.map(p=>[p.url,{...p,...readPage(p.html),from:new Set()}]));
  const resolve = (href,from) => {
    let url; try { url = new URL(href,origin+from); } catch { return null; }
    if (url.origin !== origin) return null;
    const lang = url.searchParams.get('lang') || from.split('/')[1];
    const path = decodeURI(url.pathname);
    if (path === '/product.html') return products[url.searchParams.get('id')]?.[lang] ?? null;
    return known.has(path) ? path : aliases[path]?.[lang] ?? null;
  };
  for (const [url,p] of known) for (const href of p.links) {
    const to = resolve(href,url);
    if (to && to !== url) known.get(to)?.from.add(url);
  }
  const titles = new Map();
  for (const [url,p] of known) {
    if (p.noindex) add('bloquant','noindex dans le sitemap',url);
    if (!p.title) add('bloquant','titre absent',url);
    if (!p.h1) add('bloquant','H1 absent',url);
    if (p.h1 > 1) add('à améliorer','plusieurs H1',url,String(p.h1));
    if (p.placeholder) add('bloquant','repère de brouillon visible',url);
    if (p.canonical !== origin+url) add('bloquant','canonique différente',url,p.canonical || 'absente');
    if (p.title.length > TITLE_MAX) add('à améliorer','titre long',url,p.title.length+' : '+p.title);
    if (p.description.length < DESC_MIN || p.description.length > DESC_MAX)
      add('à améliorer','description hors cible',url,p.description.length+' caractères');
    if (p.from.size < MIN_LINKS && !MENU_PAGES.test(url)) add('à améliorer','peu de liens internes',url,p.from.size+' page(s)');
    const key = url.split('/')[1]+'|'+p.title.toLowerCase();
    if (p.title) titles.set(key,[...(titles.get(key)||[]),url]);
  }
  for (const urls of titles.values()) if (urls.length > 1)
    add('bloquant','titre en double',urls[0],urls.slice(1).join(', '));
  return issues;
}

async function main() {
  const site = join(process.cwd(),'_site');
  const locs = [...(await readFile(join(site,'sitemap.xml'),'utf8')).matchAll(/<loc>(.*?)<\/loc>/g)]
    .map(m=>new URL(decode(m[1])));
  const pages = [], skipped = [];
  for (const loc of locs) {
    const path = decodeURI(loc.pathname);
    const file = join(site,path,path.endsWith('/') ? 'index.html' : '');
    if (path.endsWith('.pdf')) continue;
    // Addresses with a query string are rendered on request, not by the build.
    if (loc.search || !await access(file).then(()=>true,()=>false)) skipped.push(loc.pathname+loc.search);
    else pages.push({url:path,html:await readFile(file,'utf8')});
  }
  const routes = JSON.parse(await readFile(join(site,'data/locale-routes.json'),'utf8'));
  const issues = audit(pages,routes);
  if (process.argv.includes('--json')) console.log(JSON.stringify({checked:pages.length,skipped,issues},null,2));
  else {
    console.log('Pages contrôlées : '+pages.length+' · non contrôlées : '+skipped.length);
    for (const level of ['bloquant','à améliorer']) {
      const rules = Map.groupBy(issues.filter(i=>i.level===level),i=>i.rule);
      console.log('\n'+level.toUpperCase()+' : '+[...rules.values()].flat().length);
      for (const [rule,list] of rules) {
        console.log('\n  '+rule+' ('+list.length+')');
        for (const i of list) console.log('    '+i.url+(i.detail ? ' → '+i.detail : ''));
      }
    }
    if (skipped.length) console.log('\nNON CONTRÔLÉES\n    '+skipped.join('\n    '));
  }
  if (issues.some(i=>i.level==='bloquant')) process.exitCode = 1;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
