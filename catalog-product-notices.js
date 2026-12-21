// Avisos comerciales en el catálogo; no equivalen a notificaciones push del sistema operativo.
export const PRODUCT_NOTICE_MODES=Object.freeze(['manual','automatic','none']);
export function noticeMode(input){
 return PRODUCT_NOTICE_MODES.includes(input)?input:'none';
}
export function makeProductNotice(id,product,now=new Date().toISOString()){
 if(!/^[A-Za-z0-9_-]{1,140}$/.test(String(id||'')))throw Error('Producto inválido.');
 if(!product||product.status!=='available'||!product.name||!product.brand)
  throw Error('Solo puedes anunciar productos publicados y disponibles.');
 return {id:String(id),title:String(product.name).trim().slice(0,180),
  brand:String(product.brand).trim().slice(0,80),image_url:String(product.image_url||'').slice(0,600),
  created_at:now};
}
export function mergeProductNotices(previous,notice,limit=20){
 const entries=Array.isArray(previous)?previous:[];
 const clean=entries.filter(x=>x&&/^[A-Za-z0-9_-]{1,140}$/.test(String(x.id||'')) &&
  typeof x.title==='string'&&typeof x.created_at==='string');
 return [notice,...clean.filter(x=>x.id!==notice.id)].slice(0,limit);
}
