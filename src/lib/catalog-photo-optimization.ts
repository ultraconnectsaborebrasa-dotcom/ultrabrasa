// Only newly uploaded large JPEGs, never receipts or existing files.
const MAX_SIDE=1800;
const MIN_BYTES=1024*1024;
export function photoTarget(width:number,height:number){
 if(width<=0||height<=0||Math.max(width,height)<=MAX_SIDE)return null;
 const scale=MAX_SIDE/Math.max(width,height);
 return {width:Math.max(1,Math.round(width*scale)),height:Math.max(1,Math.round(height*scale))};
}
export function shouldOptimizeCatalogPhoto(file:Pick<File,'type'|'size'>){return file.type==='image/jpeg'&&file.size>MIN_BYTES;}
export async function optimizeCatalogPhoto(file:File):Promise<File>{
 if(!shouldOptimizeCatalogPhoto(file)||typeof createImageBitmap!=='function'||typeof document==='undefined')return file;
 let bitmap:ImageBitmap|undefined;
 try{
  bitmap=await createImageBitmap(file,{imageOrientation:'from-image'});
  const target=photoTarget(bitmap.width,bitmap.height);if(!target)return file;
  const canvas=document.createElement('canvas');canvas.width=target.width;canvas.height=target.height;
  const ctx=canvas.getContext('2d');if(!ctx)return file;
  ctx.imageSmoothingQuality='high';ctx.drawImage(bitmap,0,0,target.width,target.height);
  const encoded=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/jpeg',0.93));
  if(!encoded||encoded.type!=='image/jpeg'||!encoded.size||encoded.size>=file.size*0.85)return file;
  return new File([encoded],file.name,{type:'image/jpeg',lastModified:file.lastModified});
 }catch{return file;}finally{bitmap?.close();}
}
