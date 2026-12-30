// Writes the article text into the page at build time. js/article-detail.js renders the
// same content in the browser; without this, crawlers that skip JavaScript read nothing.
const escape = s => String(s ?? '').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
const pick = (value, lang) => typeof value==='string' ? value : value?.[lang] || value?.en || value?.fr || '';
const pickList = (value, lang) => value?.[lang] || value?.en || value?.fr || [];
const safeUrl = value => { try { const url = new URL(value,'https://cdbprojects.com'); return url.protocol==='https:' ? value : '#'; } catch { return '#'; } };

function sectionHtml(section, lang) {
  const t = value => escape(pick(value,lang));
  switch (section.type) {
    case 'image': case 'imageGroup': {
      const images = section.type==='image' ? [section] : pickList(section.images,lang);
      return '<div class="'+(section.type==='image' ? 'article-detail-figure' : 'article-detail-image-group')+'">'+images.map(item=>
        '<figure><img src="'+escape(safeUrl(pick(item.src,lang)))+'" alt="'+t(item.alt)+'" loading="lazy" decoding="async">'+
        (pick(item.caption,lang) ? '<figcaption>'+t(item.caption)+'</figcaption>' : '')+'</figure>').join('')+'</div>';
    }
    case 'table': {
      const headers = pickList(section.headers,lang);
      return '<div class="article-detail-table-wrap" tabindex="0" role="region" aria-label="'+t(section.label)+'"><table><thead><tr>'+
        headers.map(h=>'<th scope="col">'+escape(h)+'</th>').join('')+'</tr></thead><tbody>'+pickList(section.rows,lang).map(row=>
          '<tr>'+row.map((cell,i)=>i ? '<td data-label="'+escape(headers[i])+'">'+escape(cell)+'</td>' : '<th scope="row">'+escape(cell)+'</th>').join('')+'</tr>').join('')+'</tbody></table></div>';
    }
    case 'relatedProducts':
      return '<section class="article-detail-related"><h2>'+t(section.title)+'</h2><ul>'+(section.items||[]).map(item=>
        '<li><a href="'+escape(safeUrl(pick(item.url,lang)))+'">'+t(item.title)+'</a></li>').join('')+'</ul></section>';
    case 'sources':
      return '<aside class="article-detail-sources"><h2>'+t(section.title)+'</h2><ul>'+(section.items||[]).map(item=>
        '<li><a href="'+escape(safeUrl(item.url))+'" target="_blank" rel="noopener noreferrer">'+t(item.label)+'</a></li>').join('')+'</ul></aside>';
    case 'cta': return ''; // Depends on the product link, added in the browser.
    case 'list': return '<ol>'+pickList(section.items,lang).map(item=>'<li>'+escape(item)+'</li>').join('')+'</ol>';
    case 'lead': return '<p class="article-detail-lead">'+t(section.text)+'</p>';
    case 'h2': case 'h3': return '<'+section.type+'>'+t(section.text)+'</'+section.type+'>';
    default: return '<p>'+t(section.text)+'</p>';
  }
}

export function renderArticle(html, article, lang) {
  // One shared list of sections, or one list per language when the examples differ.
  const sections = Array.isArray(article?.sections) ? article.sections : article?.sections?.[lang];
  if (!sections?.length || !html.includes('data-article-id="'+article.id+'"')) return html;
  const empty = /(<div\b[^>]*\bdata-article-content\b[^>]*>)\s*(<\/div>)/;
  if (!empty.test(html)) return html;
  const setText = (source, attribute, value) => value ? source.replace(
    new RegExp('(<(p|h1)\\b[^>]*\\b'+attribute+'\\b[^>]*>)[\\s\\S]*?(</\\2>)'),(_,open,tag,close)=>open+escape(value)+close) : source;
  html = html.replace(empty,(_,open,close)=>open+sections.map(s=>sectionHtml(s,lang)).join('\n')+close);
  html = setText(html,'data-article-title',pick(article.title,lang));
  html = setText(html,'data-article-summary',pick(article.summary,lang));
  return setText(html,'data-article-category',pick(article.category,lang));
}

const json = value => JSON.stringify(value).replace(/</g,'\\u003c');
export function articleSchema(html, article, lang, url) {
  if (/"@type":\s*"(?:Article|BlogPosting)"/.test(html)) return '';
  return '<script type="application/ld+json" id="article-structured-data">'+json({
    '@context':'https://schema.org','@type':'BlogPosting',headline:pick(article.title,lang),
    description:pick(article.metaDescription,lang) || pick(article.summary,lang),
    ...(article.image ? {image:[new URL(pick(article.image,lang),'https://cdbprojects.com').href]} : {}),
    datePublished:pick(article.publishedAt,lang),inLanguage:lang,mainEntityOfPage:url,
    author:{'@type':'Organization',name:'CDB Projects',url:'https://cdbprojects.com/'},
    publisher:{'@type':'Organization',name:'CDB Projects',url:'https://cdbprojects.com/'}
  })+'</script>';
}
export function breadcrumbSchema(items) {
  return '<script type="application/ld+json" data-cdb-breadcrumb>'+json({
    '@context':'https://schema.org','@type':'BreadcrumbList',
    itemListElement:items.map(([name,item],i)=>({'@type':'ListItem',position:i+1,name,item}))
  })+'</script>';
}
