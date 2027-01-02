// Auditoría privada de las fichas importadas y ocultas. No escribe en Firebase
// ni cambia estados, precios o fotografías. No descarga datos contables.
import {imageBitmapFor} from './photo-studio-render.js?v=20270102-camera1';
export const eligiblePhotoProducts=products=>products.filter(p=>p.status==='hidden'&&p.axiloop_barcode);
export function alphaProfile(data){
 let transparent=0,opaque=0;
 for(let i=3;i<data.length;i+=4){if(data[i]<8)transparent++;if(data[i]>32)opaque++;}
 const pixels=data.length/4;
 return {transparent:pixels>0&&transparent/pixels>=.01&&opaque/pixels>=.01};
}
export async function inspectPhoto(p,signal){
 if(!p.image_url)return {status:'missing'};
 if(p.photo_cutout_url&&p.photo_template_revision)return {status:'prepared'};
 let bitmap;
 try{
  bitmap=await imageBitmapFor(p.image_url,{signal});
  const scale=Math.min(1,420/Math.max(bitmap.width,bitmap.height));
  const c=document.createElement('canvas');c.width=Math.max(1,Math.round(bitmap.width*scale));c.height=Math.max(1,Math.round(bitmap.height*scale));
  const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(bitmap,0,0,c.width,c.height);
  const result=alphaProfile(ctx.getImageData(0,0,c.width,c.height).data);
  return {status:result.transparent?'transparent':'opaque',width:bitmap.width,height:bitmap.height};
 }catch(e){if(signal?.aborted)throw e;return {status:'error',reason:String(e?.message||'No se pudo leer la foto').slice(0,180)};}
 finally{bitmap?.close();}
}
