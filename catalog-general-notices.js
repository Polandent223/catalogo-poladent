// Comunicados públicos de POLADENT, independientes de los avisos de producto.
export const GENERAL_LIMIT=20;
const validId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,140}$/.test(id);
const validDate=value=>typeof value==='string'&&Number.isFinite(Date.parse(value));
export function validGeneralNotice(notice){
 return !!notice&&validId(notice.id)&&notice.kind==='general'&&
  typeof notice.title==='string'&&notice.title.trim().length>0&&notice.title.length<=100&&
  typeof notice.body==='string'&&notice.body.trim().length>0&&notice.body.length<=240&&validDate(notice.created_at);
}
export function makeGeneralNotice(id,title,body,now=new Date().toISOString()){
 const notice={kind:'general',id,title:String(title||'').trim(),body:String(body||'').trim(),created_at:now};
 if(!validGeneralNotice(notice))throw Error('Completa el título (hasta 100 caracteres) y el mensaje (hasta 240 caracteres).');
 return notice;
}
export function mergeGeneralNotices(previous,notice){
 if(!validGeneralNotice(notice))throw Error('Aviso general inválido.');
 return [notice,...(Array.isArray(previous)?previous:[]).filter(x=>validGeneralNotice(x)&&x.id!==notice.id)].slice(0,GENERAL_LIMIT);
}
