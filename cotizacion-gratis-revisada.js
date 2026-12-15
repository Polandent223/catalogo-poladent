import {initializeApp} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js';
import {getFirestore,doc,getDoc} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js';
import {readLivePricing,applyLivePricing} from './catalog-live-pricing.js';
import {loadPublicSnapshot} from './catalog-public-snapshot.js';
import {loadPublicCatalog} from './catalog-public-data.js';
import {fetchBcvRate,formatUSD,formatVES,formatBcvRate} from './catalog-pricing.js';
import {calculateReviewedQuote} from './spark-quote-pricing.js';
import {quoteReplyContacts,customerReplyURL} from './spark-quote-replies.js';
const app=initializeApp(window.CATALOGO_FIREBASE,'spark-public-quote'),db=getFirestore(app);
const params=new URLSearchParams(location.hash.slice(1));
const feedback=document.getElementById('feedback');
const el=id=>document.getElementById(id);
function put(message){feedback.textContent=message;}
const reference=params.get('ref')||'';
el('reference').textContent=/^POL-[0-9]{8}-[A-F0-9]{8}$/.test(reference)?'Referencia '+reference:'Resumen sin referencia';
function parseConfirmedLines(input){
 if(!input||input.length>1650)throw Error('El enlace de revisión está incompleto.');
 const entries=input.split(',');
 if(!entries.length||entries.length>20)throw Error('El resumen supera los 20 productos permitidos.');
 const seen=new Set(),items=[];
 for(const part of entries){
  const match=/^([A-Za-z0-9_-]{1,140})=(0|[1-9][0-9]{0,3})$/.exec(part);
  if(!match||seen.has(match[1]))throw Error('El resumen contiene un producto inválido.');
  seen.add(match[1]);items.push({id:match[1],quantity:Number(match[2])});
 }
 return items;
}
function addText(parent,tag,value,cssClass=''){
 const node=document.createElement(tag);
 node.textContent=value;
 if(cssClass)node.className=cssClass;
 parent.append(node);return node;
}
async function loadPricesAndProducts(items){
 const cfg=window.CATALOGO_FIREBASE;
 // Priorizar misma instantánea que usa el resumen del carrito; después
 // aplicar el índice vigente de precios. Nunca confiar en precios de la URL.
 let catalog;
 try{catalog=await loadPublicSnapshot();}
 catch{
  try{catalog=await loadPublicCatalog(cfg);}
  catch{
   // Si no se puede abrir el catálogo, intentar leer solo los artículos públicos.
   const products=[];
   for(const item of items){
    const snap=await getDoc(doc(db,'catalogPublic',item.id));
    if(snap.exists())products.push({id:item.id,...snap.data()});
   }
   catalog={products,pricingEnabled:false};
  }
 }
 try{
  const live=await readLivePricing(cfg);
  return {catalog:applyLivePricing(catalog,live),liveVerified:true};
 }catch{
  // Las tarifas antiguas no deben anunciarse como actuales. Se pueden
  // mostrar sólo como referencia si el estado público lo permite.
  return {catalog,liveVerified:false};
 }
}
async function main(){
 const input=params.get('pedido')||'';
 const items=parseConfirmedLines(input);
 el('quote-date').textContent='Consultado: '+new Intl.DateTimeFormat('es-VE',{
  dateStyle:'medium',timeStyle:'short',timeZone:'America/Caracas'
 }).format(new Date())+' · Datos sujetos a verificación.';
 const {catalog,liveVerified}=await loadPricesAndProducts(items);
 let rate=null;
 if(catalog.pricingEnabled===true){
  try{rate=await fetchBcvRate();}catch{}
 }
 const result=calculateReviewedQuote(items,catalog.products,catalog.pricingEnabled===true,rate?.usd_ves??null);
 const container=el('items');container.replaceChildren();
 for(const line of result.lines){
  const section=document.createElement('section');section.className='product';
  addText(section,'h2',line.name);
  if(line.brand)addText(section,'small',line.brand+(line.status==='sold_out'?' · Agotado en catálogo':''));
  addText(section,'p',line.quantity?'Cantidad confirmada: '+line.quantity:'Sin disponibilidad confirmada');
  if(line.quantity>0){
   const grid=document.createElement('div');grid.className='total';
   addText(grid,'span','Precio unitario USD');
   addText(grid,'strong',line.unitUSD===null?'Por consultar':formatUSD(line.unitUSD));
   section.append(grid);
   const sub=document.createElement('div');sub.className='total';
   addText(sub,'span','Subtotal USD');
   addText(sub,'strong',line.subtotalUSD===null?'Por consultar':formatUSD(line.subtotalUSD));
   section.append(sub);
  }
  container.append(section);
 }
 el('total-usd').textContent=result.complete?formatUSD(result.totalUSD):'Por confirmar con vendedor';
 el('total-ves').textContent=result.totalVES!==null?formatVES(result.totalVES):'Por confirmar';
 el('rate-info').textContent=rate
  ?'Tasa de referencia: 1 USD = Bs. '+formatBcvRate(rate.usd_ves)+
   ' · Fecha de vigencia '+rate.effective_date+
   ' · proveedor independiente; verificar en BCV antes del pago.'
  :'Tasa BCV sin verificar. No se presenta un importe estimado en bolívares.';
 // El cliente no necesita cuenta ni PIN para responder: la respuesta se envía
 // al WhatsApp oficial configurado, con su referencia. Nada cambia en Firestore.
 let contactList=quoteReplyContacts(catalog.contacts||[]);
 if(!contactList.length){
  // El respaldo estático puede estar atrasado; consultar contactos públicos
  // directamente antes de ocultar el botón de respuesta.
  try{
   const contactSnap=await getDoc(doc(db,'catalogPublic','_catalog_contacts'));
   contactList=quoteReplyContacts(contactSnap.data()?.contacts||[]);
  }catch{}
 }
 const panel=el('reply-panel'),selector=el('reply-contact');
 selector.replaceChildren();
 if(contactList.length && /^POL-[0-9]{8}-[A-F0-9]{8}$/.test(reference)){
  const branch=String(params.get('sede')||'').toLowerCase();
  contactList.forEach((contact,index)=>{
   const option=document.createElement('option');option.value=contact.phone;
   option.textContent=contact.label;selector.append(option);
  });
  const preferred=contactList.find(c=>branch&&c.label.toLowerCase().includes(branch));
  if(preferred)selector.value=preferred.phone;
  const refresh=()=>{
   el('reply-accept').href=customerReplyURL(selector.value,reference,'accept');
   el('reply-decline').href=customerReplyURL(selector.value,reference,'decline');
   el('reply-change').href=customerReplyURL(selector.value,reference,'change');
  };
  selector.onchange=refresh;refresh();
  panel.hidden=false;
  el('reply-contact-label').hidden=contactList.length===1;
 }else{
  panel.hidden=true;
  el('reply-help').hidden=false;
  el('reply-help').textContent='Para responder, escribe directamente al WhatsApp oficial de POLADENT e indica la referencia de esta cotización.';
 }
 const note=(params.get('nota')||'').slice(0,200);
 el('note').textContent=note?'Observación del vendedor (informativa): '+note:'';
 put(!result.confirmed
  ?'El vendedor indicó que no hay unidades confirmadas. Contacta a POLADENT para una alternativa.'
  :!catalog.pricingEnabled
   ?'Los precios públicos están desactivados. Solicita los importes al vendedor de POLADENT.'
   :!result.complete
    ?'No todos los artículos tienen precios públicos verificables. El total debe confirmarlo POLADENT.'
    :liveVerified
     ?'Importes referenciales calculados a partir de precios públicos vigentes al consultar esta página. No son importes firmados ni factura fiscal.'
     :'Importes referenciales de la última publicación disponible. Los precios actuales y la tasa deben confirmarse por WhatsApp antes de pagar.');
}
main().catch(e=>put('No se pudo preparar la cotización. Verifica el enlace o consulta con POLADENT. '+e.message));