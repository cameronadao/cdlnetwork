import {createHmac} from 'node:crypto'
const root='335538ecd7b08016bad5c70b1ec9c56e'
export async function library(input,token=process.env.NOTION_API_TOKEN,request=fetch){
 if(!token) throw Error('configuration')
 // Only issue capabilities for direct children of the private Prompts page.
 const sign=id=>createHmac('sha256',token).update('crm-prompts:'+root+':'+id).digest('hex')
 const id=input.page??root
 if(typeof id!=='string'||!/^[a-f0-9]{32}$/.test(id)||(id!==root&&input.key!==sign(id)))throw Error('scope')
 const pages=[],lines=[],signal=AbortSignal.timeout(18000)
 let category='Général',calls=0
 async function walk(block,depth){
  let cursor
  do{
   if(++calls>40||depth>12)throw Error('limit')
   const url=new URL('https://api.notion.com/v1/blocks/'+block+'/children')
   url.searchParams.set('page_size','100')
   if(cursor)url.searchParams.set('start_cursor',cursor)
   if(calls>1)await new Promise(resolve=>setTimeout(resolve,350))
   const response=await request(url,{signal,redirect:'error',headers:{Authorization:'Bearer '+token,'Notion-Version':'2022-06-28'}})
   if(!response.ok)throw Error('notion')
   const data=await response.json()
   for(const b of data.results){
    if(b.archived||b.in_trash)continue
    const type=b.type,body=b[type],value=(body?.rich_text||[]).map(t=>t.plain_text).join('')
    if(type==='child_page'){
     const page=b.id.replaceAll('-','')
     if(id===root)pages.push({page,key:sign(page),category,title:body.title})
     else lines.push(body.title+' (sous-page)')
     continue
    }
    if(id===root){
     if(type.startsWith('heading_')&&value)category=value
    }else if(type==='table_row')lines.push(body.cells.map(c=>c.map(t=>t.plain_text).join('')).join(' | '))
    else if(value)lines.push('  '.repeat(depth)+({bulleted_list_item:'• ',numbered_list_item:'1. ',to_do:body.checked?'[x] ':'[ ] '}[type]||'')+value)
    else if(type==='divider')lines.push('—')
    if(b.has_children&&!['child_database','link_to_page','synced_block'].includes(type))await walk(b.id,depth+1)
   }
   cursor=data.has_more?data.next_cursor:null
  }while(cursor)
 }
 await walk(id,0)
 return id===root?{pages}:{text:lines.join('\n\n')}
}
