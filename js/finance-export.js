// Exports locaux, sans transfert des données vers un service tiers.
;(()=>{
 const utf=s=>new TextEncoder().encode(s)
 function zip(entries){
  const files=[],central=[]
  let pos=0
  function bytes(...fields){
   const b=new Uint8Array(fields.reduce((n,[size])=>n+size,0)),v=new DataView(b.buffer)
   let i=0
   for(const [size,n] of fields){if(size===2)v.setUint16(i,n,true);else v.setUint32(i,n,true);i+=size}
   return b
  }
  if(entries.length>65535)throw Error('Réduis la période.')
  for(const [path,data] of entries){
   const name=utf(path),raw=typeof data==='string'?utf(data):data
   let crc=-1
   for(const byte of raw){
    crc^=byte
    for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)
   }
   const common=[[2,20],[2,2048],[2,0],[2,0],[2,33],[4,~crc],[4,raw.length],[4,raw.length],[2,name.length],[2,0]]
   const header=bytes([4,0x04034b50],...common)
   files.push(header,name,raw)
   central.push(bytes([4,0x02014b50],[2,20],...common,[2,0],[2,0],[2,0],[4,0],[4,pos]),name)
   pos+=header.length+name.length+raw.length
   if(pos>250000000)throw Error('Archive trop volumineuse. Réduis la période.')
  }
  return new Blob([...files,...central,bytes([4,0x06054b50],[4,0],[2,entries.length],[2,entries.length],[4,central.reduce((s,x)=>s+x.length,0)],[4,pos],[2,0])],{type:'application/zip'})
 }
 const xml=s=>String(s??'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
 function xlsx(rows){
  const base='http://schemas.openxmlformats.org/',sheet=base+'spreadsheetml/2006/main',rel=base+'officeDocument/2006/relationships'
  const link=(type,path)=>'<Relationships xmlns="'+base+'package/2006/relationships"><Relationship Id="rId1" Type="'+rel+'/'+type+'" Target="'+path+'"/></Relationships>'
  const body=rows.map((row,i)=>'<row r="'+(i+1)+'">'+row.map((v,j)=>'<c r="'+String.fromCharCode(65+j)+(i+1)+'" '+(typeof v==='number'?'t="n"><v>'+v+'</v>':'t="inlineStr"><is><t xml:space="preserve">'+xml(v)+'</t></is>')+'</c>').join('')+'</row>').join('')
  return zip([
   ['[Content_Types].xml','<Types xmlns="'+base+'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'],
   ['_rels/.rels',link('officeDocument','xl/workbook.xml')],
   ['xl/workbook.xml','<workbook xmlns="'+sheet+'" xmlns:r="'+rel+'"><sheets><sheet name="Finance" sheetId="1" r:id="rId1"/></sheets></workbook>'],
   ['xl/_rels/workbook.xml.rels',link('worksheet','worksheets/sheet1.xml')],
   ['xl/worksheets/sheet1.xml','<worksheet xmlns="'+sheet+'"><sheetData>'+body+'</sheetData></worksheet>']
  ])
 }
 function csv(rows){
  return new Blob(['\ufeff'+rows.map(row=>row.map(v=>{
   const s=typeof v==='number'?v.toFixed(2).replace('.',','):String(v??'').replace(/^(?=\s*[=+@-])/,"'")
   return '"'+s.replaceAll('"','""')+'"'
  }).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'})
 }
 function save(blob,name){
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),60000)
 }
 globalThis.CDBExport={csv,xlsx,zip,save}
})()
