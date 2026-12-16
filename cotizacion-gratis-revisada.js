import {initializeApp} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js';
import {getFirestore,doc,getDoc,setDoc,serverTimestamp} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js';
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
const responseToken=params.get('respuesta')||'';
// Los datos personales sólo aparecen en el enlace personalizado que envía
// POLADENT al cliente. Nunca buscar el teléfono en Firestore público.
const customerName=(params.get('cliente')||'').replace(/[\u0000-\u001f\u007f<>]/g,' ').trim().slice(0,80);
const customerPhone=(params.get('telefono')||'').replace(/[^0-9]/g,'').slice(0,15);
if(customerName.length>=2||/^[1-9][0-9]{7,14}$/.test(customerPhone)){
 el('customer-identity').hidden=false;
 el('customer-display-name').textContent='Cliente: '+(customerName||'No indicado');
 el('customer-display-phone').textContent='WhatsApp: '+(/^[1-9][0-9]{7,14}$/.test(customerPhone)?'+'+customerPhone:'No indicado');
}
el('reference').textContent=/^POL-[0-9]{8}-[A-F0-9]{8}$/.test(reference)?'Referencia '+reference:'Resumen sin referencia';
const sellerLink=el('quote-seller-link');
if(/^POL-[0-9]{8}-[A-F0-9]{8}$/.test(reference)){
 const target=new URL('cotizaciones-gratis-vendedor.html',location.href);
 // Sólo referencia y líneas ya visibles públicamente. Nunca transmitir
 // token de respuesta, teléfono ni notas privadas al enlace de vendedor.
 const publicItems=params.get('pedido')||'';
 const destination=new URLSearchParams({ref:reference});
 if(publicItems&&publicItems.length<=1650)destination.set('pedido',publicItems);
 target.hash=destination.toString();
 sellerLink.href=target.href;
}else sellerLink.hidden=true;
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
  const available=line.quantity>0;
  const availability=addText(section,'p',available?'Disponible: '+line.quantity+' unidad(es) confirmada(s)':'NO DISPONIBLE EN ESTA TIENDA · Cantidad confirmada: 0');
  if(!available){availability.style.cssText='font-weight:800;color:#a42932;background:#fff3f1;padding:10px;border-radius:8px';}
  // Mantener siempre visible cada producto solicitado, incluso con cantidad cero.
  if(available){
   const grid=document.createElement('div');grid.className='total';
   addText(grid,'span','Precio unitario USD');
   addText(grid,'strong',line.unitUSD===null?'Por consultar':formatUSD(line.unitUSD));
   section.append(grid);
   const sub=document.createElement('div');sub.className='total';
   addText(sub,'span','Subtotal USD');
   addText(sub,'strong',line.subtotalUSD===null?'Por consultar':formatUSD(line.subtotalUSD));
   section.append(sub);
  }
  if(!available){
   addText(section,'small','No se cobra este artículo. El total corresponde únicamente a los productos disponibles.');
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
 // La respuesta registrada en Firestore (solo lectura por referencia) manda
 // sobre los botones. Una vez respondida o cerrada, no se puede responder otra vez.
 const replyRef=doc(db,'sparkQuoteResponses',reference);
 let responseSnap=null;
 try{responseSnap=await getDoc(replyRef);}catch(error){console.warn('Respuestas aún no habilitadas:',error.code||error.message)}
 const statusPanel=el('reply-status');
 const responsePanel=el('reply-panel');
 const statusTitle=el('reply-status-title'),statusDesc=el('reply-status-description');
 const showRegistered=(data)=>{
  responsePanel.hidden=true;statusPanel.hidden=false;
  const closure=data?.closure||'';
  if(closure==='pagada'){
   statusTitle.textContent='Factura pagada · Cotización cerrada';
   statusDesc.textContent='POLADENT registró esta venta como pagada y cerrada. Ya no se puede responder ni modificar desde este enlace.';
  }else if(closure==='cancelada'){
   statusTitle.textContent='Cotización cancelada y cerrada';
   statusDesc.textContent='POLADENT cerró esta cotización. Si necesitas otra propuesta, comunícate directamente con la empresa.';
  }else if(data?.choice==='accept'){
   statusTitle.textContent='Tu aceptación está registrada';
   statusDesc.textContent='Confirmaste que deseas continuar. POLADENT te indicará disponibilidad y pasos para pagar. Esta no es una confirmación de pago.';
  }else if(data?.choice==='decline'){
   statusTitle.textContent='Tu decisión fue registrada: no deseas continuar';
   statusDesc.textContent='POLADENT recibió el registro de tu decisión. Si fue un error, solicita asistencia indicando la referencia.';
  }else{
   statusTitle.textContent='Solicitud de cambios registrada';
   statusDesc.textContent='POLADENT revisará tu solicitud de modificaciones. No es necesario enviar la misma decisión otra vez.';
  }
 };
 if(responseSnap?.exists()){
  showRegistered(responseSnap.data());
 }else if(responseSnap===null){
  responsePanel.hidden=true;
  el('reply-help').hidden=false;
  el('reply-help').textContent='Las respuestas verificables aún no están habilitadas en Firebase. Comunícate con POLADENT por WhatsApp indicando la referencia.';
 }else if(!/^[a-f0-9]{48}$/.test(responseToken)){
  responsePanel.hidden=true;
  el('reply-help').hidden=false;
  el('reply-help').textContent='Esta cotización fue creada antes de habilitar las respuestas verificables. Solicita al vendedor que te envíe un enlace actualizado para aceptar o rechazar en línea.';
 }else{
  let contactList=quoteReplyContacts(catalog.contacts||[]);
  if(!contactList.length){
   try{
    const contactSnap=await getDoc(doc(db,'catalogPublic','_catalog_contacts'));
    contactList=quoteReplyContacts(contactSnap.data()?.contacts||[]);
   }catch{}
  }
  const selector=el('reply-contact');selector.replaceChildren();
  for(const contact of contactList){
   const option=document.createElement('option');option.value=contact.phone;
   option.textContent=contact.label;selector.append(option);
  }
  const branch=String(params.get('sede')||'').toLowerCase();
  const preferred=contactList.find(c=>branch&&c.label.toLowerCase().includes(branch));
  if(preferred)selector.value=preferred.phone;
  el('reply-contact-label').hidden=contactList.length<=1;
  responsePanel.hidden=false;
  let submitting=false;
  for(const choice of ['accept','decline','change']){
   const control=el('reply-'+choice);
   control.onclick=async event=>{
    event.preventDefault();
    if(submitting)return;
    const question=choice==='accept'
     ?'¿Confirmas que deseas continuar con esta cotización?'
     :choice==='decline'
      ?'¿Confirmas que no deseas estos productos?'
      :'¿Confirmas que deseas solicitar cambios a esta cotización?';
    if(!window.confirm(question))return;
    submitting=true;
    for(const id of ['accept','decline','change'])el('reply-'+id).setAttribute('aria-disabled','true');
    try{
     await setDoc(replyRef,{
      reference,choice,token:responseToken,closure:'',created_at:serverTimestamp()
     });
     showRegistered({choice,closure:''});
     const notify=customerReplyURL(selector.value,reference,choice);
     if(notify){
      const link=document.createElement('a');
      link.href=notify;link.target='_blank';link.rel='noopener noreferrer';
      link.className='button';link.textContent='Avisar también a POLADENT por WhatsApp';
      statusPanel.append(link);
     }
     put('Respuesta guardada. Cuando vuelvas a abrir este enlace no aparecerán las opciones.');
    }catch(error){
     let latest=null;
     try{const updated=await getDoc(replyRef);if(updated.exists())latest=updated.data();}catch{}
     if(latest){showRegistered(latest);put('La cotización ya tiene una respuesta registrada.');}
     else put('No fue posible registrar tu decisión: '+error.message+'. Intenta nuevamente; no se ha confirmado ningún pedido.');
    }finally{
     submitting=false;
     for(const id of ['accept','decline','change'])el('reply-'+id).removeAttribute('aria-disabled');
    }
   };
  }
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