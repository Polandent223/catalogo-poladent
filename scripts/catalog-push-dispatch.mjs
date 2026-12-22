// Se ejecuta exclusivamente en un entorno de confianza con ADC/OIDC.
// Nunca publica tokens, claves privadas ni datos de suscriptores en logs o Git.
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {validGeneralNotice} from '../catalog-general-notices.js';
const require=createRequire(new URL('../functions/package.json',import.meta.url));
const {initializeApp,applicationDefault}=require('firebase-admin/app');
const {getFirestore,FieldValue}=require('firebase-admin/firestore');
const {getMessaging}=require('firebase-admin/messaging');
const PROJECT='catalogo-poladent', MAX_SUBSCRIBERS=200;
const app=initializeApp({credential:applicationDefault(),projectId:PROJECT});
const db=getFirestore(app),messaging=getMessaging(app);
const control=db.collection('catalogPushControl');
const subscribers=db.collection('catalogPushSubscribers');
const stamp=()=>FieldValue.serverTimestamp();
const date=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))?Date.parse(v):0;
const validId=id=>/^[A-Za-z0-9_-]{1,140}$/.test(String(id||''));
const digest=value=>createHash('sha256').update(value).digest('hex').slice(0,40);
const code=e=>typeof e?.code==='string'&&/^[a-z0-9/_-]{1,70}$/i.test(e.code)?e.code:'unknown';
function message(product,id,event,test=false){
 return {kind:'poladent-product-notice',
   title:(test?'Prueba de avisos: ':'')+String(product.name).trim().slice(0,150),
   brand:String(product.brand).trim().slice(0,80),
   product_id:id,event_id:event};
}
function generalMessage(notice,event){
 return {kind:'poladent-general-notice',title:notice.title.trim(),body:notice.body.trim(),event_id:event};
}
async function product(id){
 if(!validId(id))return null;
 const p=(await db.doc('catalogPublic/'+id).get()).data();
 return p?.status==='available'&&typeof p.name==='string'&&p.name.trim()&&typeof p.brand==='string'&&p.brand.trim()?p:null;
}
async function send(data,docs){
 const unique=new Map();
 for(const d of docs){
  const v=d.data(),token=v?.token;
  if(typeof token==='string'&&token.length>=30&&token.length<=4096){
   if(!unique.has(token))unique.set(token,[]);
   unique.get(token).push(d);
  }
 }
 const tokens=[...unique.keys()];
 if(!tokens.length)return {sent:0,failed:0};
 const result=await messaging.sendEachForMulticast({tokens,data,webpush:{headers:{TTL:'86400',Urgency:'normal'}}});
 for(let i=0;i<result.responses.length;i++){
  const error=result.responses[i].error;
  if(error?.code!=='messaging/registration-token-not-registered')continue;
  // No borrar un registro que el cliente renovó mientras se realizaba el envío.
  for(const d of unique.get(tokens[i])){
   await db.runTransaction(async t=>{
    const current=await t.get(d.ref);
    if(current.exists&&current.data().token===tokens[i])t.delete(d.ref);
   });
  }
 }
 return {sent:result.successCount,failed:result.failureCount};
}
async function main(){
 const config=(await control.doc('settings').get()).data()||{};
 const mode=process.argv[2];
 if(mode==='test-general'){
  if(!validId(config.test_uid))throw new Error('Falta el dispositivo privado.');
  const subscriber=await subscribers.doc(config.test_uid).get();
  if(!subscriber.exists)throw new Error('Falta el registro de prueba.');
  const result=await send(generalMessage({title:'Prueba privada',body:'Este comunicado de POLADENT es solo una prueba.'},'test-general-'+Date.now()),[subscriber]);
  console.log('Prueba privada general:',result);
  if(result.sent!==1||result.failed!==0)throw new Error('FCM no aceptó el comunicado de prueba.');
  return;
 }
 if(mode==='test'){
  if(!validId(config.test_uid)||!validId(config.test_product_id))
   throw new Error('Faltan el dispositivo privado y el producto de prueba.');
  const subscriber=await subscribers.doc(config.test_uid).get();
  const p=await product(config.test_product_id);
  if(!subscriber.exists||!p)throw new Error('Falta el registro o el producto disponible.');
  const result=await send(message(p,config.test_product_id,'test-'+Date.now(),true),[subscriber]);
  console.log('Prueba privada:',result);
  if(result.sent!==1||result.failed!==0)throw new Error('FCM no aceptó el mensaje de prueba.');
  return;
 }
 if(mode!=='dispatch')throw new Error('Modo de ejecución inválido.');
 if(config.enabled!==true){console.log('Servicio desactivado. Sin envíos.');return;}
 const activated=date(config.activated_at);
 if(!activated||activated>Date.now())throw new Error('Fecha de activación inválida.');
 const feed=(await db.doc('catalogPublic/_catalog_contacts').get()).data()||{};
 const productNotices=(Array.isArray(feed.new_product_notices)?feed.new_product_notices:[]).filter(n=>n&&validId(n.id)).slice(0,20).map(n=>({...n,kind:'product'}));
 const generalNotices=(Array.isArray(feed.general_notices)?feed.general_notices:[]).filter(validGeneralNotice).slice(0,20);
 const notices=[...productNotices,...generalNotices].filter(n=>date(n.created_at)>activated&&date(n.created_at)<=Date.now()+300000)
  .sort((a,b)=>date(a.created_at)-date(b.created_at));
 for(const n of notices){
  const event=digest((n.kind==='general'?'general|':'')+n.id+'|'+n.created_at),record=control.doc('event_'+event);
  const prior=await record.get();
  if(prior.exists)continue;
  let data;
  if(n.kind==='general')data=generalMessage(n,event);
  else{
   const p=await product(n.id);
   if(!p)continue; // No promocionar un artículo oculto, borrado o agotado.
   data=message(p,n.id,event);
  }
  const audience=await subscribers.limit(MAX_SUBSCRIBERS+1).get();
  if(audience.size>MAX_SUBSCRIBERS)throw new Error('Límite piloto alcanzado: ampliar tras revisar cuota y privacidad.');
  const eligible=audience.docs.filter(d=>d.data().subscribed_at?.toMillis?.()<=date(n.created_at));
  // Reclamar antes de enviar: impide repetir promociones por ejecución duplicada.
  const claimed=await db.runTransaction(async t=>{
   if((await t.get(record)).exists)return false;
   t.create(record,{state:'started',started_at:stamp(),notice_kind:n.kind,...(n.kind==='product'?{product_id:n.id}:{general_id:n.id})});
   return true;
  });
  if(!claimed)continue;
  try{
   const result=await send(data,eligible);
   await record.update({state:'completed',finished_at:stamp(),...result});
   console.log('Aviso procesado:',result);
  }catch(e){
   // Una respuesta ambigua no se reintenta automáticamente para evitar duplicados.
   // El estado failed/started exige revisión antes de reenviar.
   await record.update({state:'failed',finished_at:stamp(),error_code:code(e)}).catch(()=>{});
   throw e;
  }
 }
}
main().catch(error=>{console.error('Envío POLADENT no completado. Código:',code(error));process.exitCode=1;});
