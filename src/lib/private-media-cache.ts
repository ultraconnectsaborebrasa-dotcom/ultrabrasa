// Private media cache: bounded when idle, never revoke a URL still in use.
// No persistence, no public storage, and no downloaded media survives session clear.
type Lease={url:string;release:()=>void};
type Entry={url:string;bytes:number;refs:number};
export function createMediaCache(create:(blob:Blob)=>string,revoke:(url:string)=>void,maxEntries=24,maxBytes=24*1024*1024){
 const entries=new Map<string,Entry>();let bytes=0;let epoch=0;
 function remove(id:string,e:Entry){if(entries.get(id)!==e)return;entries.delete(id);bytes-=e.bytes;revoke(e.url);}
 function trim(){for(const [id,e] of entries){if(entries.size<=maxEntries&&bytes<=maxBytes)break;if(e.refs===0)remove(id,e);}}
 function acquire(id:string):Lease|null{
  const e=entries.get(id);if(!e)return null;
  entries.delete(id);entries.set(id,e);e.refs++;
  let released=false;
  return {url:e.url,release:()=>{if(released)return;released=true;e.refs--;trim();}};
 }
 function store(id:string,blob:Blob,expectedEpoch:number):Lease|null{
  if(expectedEpoch!==epoch)return null;
  const cached=acquire(id);if(cached)return cached;
  const url=create(blob);const e={url,bytes:blob.size,refs:0};entries.set(id,e);bytes+=e.bytes;
  const lease=acquire(id);trim();return lease;
 }
 function clear(){epoch++;for(const [id,e] of entries)remove(id,e);}
 return {acquire,store,clear,epoch:()=>epoch,stats:()=>({entries:entries.size,bytes})};
}
export const whatsappMediaCache=createMediaCache(blob=>URL.createObjectURL(blob),url=>URL.revokeObjectURL(url));
