// Magasin Netlify Blobs simulé en mémoire (etag, onlyIfNew, onlyIfMatch) pour les tests locaux.
export class FakeStore{
 constructor(){this.map=new Map();this.n=0;this.writes=0;this.reads=0}
 async get(key,opts){this.reads++;const v=this.map.get(key);return v?structuredClone(v.data):null}
 async getWithMetadata(key){this.reads++;const v=this.map.get(key);return v?{data:structuredClone(v.data),etag:v.etag,metadata:{}}:null}
 async setJSON(key,data,opts={}){
  const cur=this.map.get(key)
  if(opts.onlyIfNew&&cur)return {modified:false}
  if(opts.onlyIfMatch&&(!cur||cur.etag!==opts.onlyIfMatch))return {modified:false}
  const etag='"e'+(++this.n)+'"'
  this.map.set(key,{data:structuredClone(data),etag});this.writes++
  return {modified:true,etag}
 }
 async delete(key){this.map.delete(key)}
 async list({prefix=''}={}){return {blobs:[...this.map.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key,etag:this.map.get(key).etag}))}}
}
export const stores=new Map()
export const getStore=({name})=>{if(!stores.has(name))stores.set(name,new FakeStore());return stores.get(name)}
