import {initializeApp} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js';
import {getAuth,signInWithEmailAndPassword,signOut,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js';
import {getFirestore,doc,getDoc,setDoc,runTransaction,serverTimestamp,onSnapshot} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js';
import {parseSummaryFragment} from './quote-cart.js';
import {readLivePricing,applyLivePricing} from './catalog-live-pricing.js';
import {loadPublicSnapshot} from './catalog-public-snapshot.js';
import {loadPublicCatalog} from './catalog-public-data.js';
import {fetchBcvRate,formatVES,formatBcvRate} from './catalog-pricing.js';
import {calculateReviewedQuote} from './spark-quote-pricing.js';
import {formatUSD} from './catalog-pricing.js';
import {normalizeCustomerName,splitPrivateNote,combinePrivateNote} from './spark-quote-customer.js';
import {codePattern,privateCode,validLines,normalizeVenezuelanPhone,safeString,newQuoteReference,reviewedURL,whatsappURL,newResponseToken} from './spark-quote-core.js';
const app=initializeApp(window.CATALOGO_FIREBASE,'spark-seller-login'),auth=getAuth(app),db=getFirestore(app);
const el=id=>document.getElementById(id),notice=x=>el('feedback').textContent=x;
// El teléfono se recibe únicamente en el enlace privado enviado por WhatsApp
// a Poladent. Lo retiramos enseguida de la barra de direcciones.
const sellerFragment=new URLSearchParams(location.hash.slice(1));
const incomingPhone=normalizeVenezuelanPhone(sellerFragment.get('telefono'));
const incomingCustomerName=normalizeCustomerName(sellerFragment.get('cliente'));
if(incomingCustomerName||incomingPhone){
 el('public-preview-customer').hidden=false;
 el('public-preview-customer-name').textContent='Nombre: '+(incomingCustomerName||'No indicado');
 el('public-preview-customer-phone').textContent='WhatsApp: '+(incomingPhone?'+'+incomingPhone:'No indicado');
}
if(sellerFragment.has('telefono')||sellerFragment.has('cliente')){
 sellerFragment.delete('telefono');
 sellerFragment.delete('cliente');
 history.replaceState(history.state,'',location.pathname+location.search+'#'+sellerFragment.toString());
}
const initialLines=parseSummaryFragment(location.hash);
let quoteCode=new URLSearchParams(location.hash.slice(1)).get('ref')||'';
if(!/^POL-[0-9]{8}-[A-F0-9]{8}$/.test(quoteCode))quoteCode=newQuoteReference();
let sellerProfile=null,alias=null,quote=null,products=new Map(),pricingEnabled=false;
let quoteDraftDirty=false;
let sellerLoginInProgress=false;
let stopCustomerReply=null,stopCancellation=null,stopPaymentReport=null,clientChoice=null,clientClosure='',cancellationRequest=null,paymentReport=null;
const choiceLabels={accept:'Sí, quiere comprar',decline:'No desea los productos',change:'Solicitó modificaciones'};
// La vista pública contiene solo IDs/cantidades del enlace y datos ya publicados
// en el catálogo: nunca lee sparkQuotes ni datos personales sin autenticación.
function publicPreviewLines(fragment){
 const raw=new URLSearchParams(String(fragment||'').replace(/^#/,'')).get('pedido')||'';
 if(!raw||raw.length>1650)return [];
 const parts=raw.split(',');
 if(parts.length>20)return [];
 const seen=new Set(),lines=[];
 for(const part of parts){
  const found=/^([A-Za-z0-9_-]{1,140})=(0|[1-9][0-9]{0,3})$/.exec(part);
  if(!found||seen.has(found[1]))return [];
  seen.add(found[1]);
  lines.push({id:found[1],quantity:Number(found[2])});
 }
 return lines;
}
const previewItems=publicPreviewLines(location.hash);
function previewText(parent,tag,content){
 const node=document.createElement(tag);
 node.textContent=content;parent.append(node);return node;
}
async function renderPublicPreview(){
 el('public-preview-reference').textContent='Referencia: '+quoteCode;
 const area=el('public-preview-items');
 area.replaceChildren();
 if(!previewItems.length){
  el('public-preview-total-usd').textContent='Por consultar';
  el('public-preview-total-ves').textContent='Por consultar';
  el('public-preview-status').textContent='Este enlace contiene solo la referencia privada, no el detalle público. Puedes abrir la cotización original con sus productos o entrar como vendedor autorizado para consultarla.';
  return;
 }
 try{
  let catalog;
  try{catalog=await loadPublicSnapshot();}
  catch{catalog=await loadPublicCatalog(window.CATALOGO_FIREBASE);}
  let verified=false;
  try{catalog=applyLivePricing(catalog,await readLivePricing(window.CATALOGO_FIREBASE));verified=true;}
  catch(error){console.warn('Vista pública con última copia publicada:',error.message);}
  let rate=null;
  if(catalog.pricingEnabled===true){
   try{rate=await fetchBcvRate();}catch{}
  }
  const result=calculateReviewedQuote(previewItems,catalog.products,catalog.pricingEnabled===true,rate?.usd_ves??null);
  for(const line of result.lines){
   const section=document.createElement('section');section.className='product';
   previewText(section,'h2',line.name);
   if(line.brand)previewText(section,'small',line.brand);
   previewText(section,'p',line.quantity>0?'Cantidad solicitada o confirmada: '+line.quantity:'No disponible en esta tienda · Cantidad 0');
   if(line.quantity>0){
    const price=document.createElement('div');price.className='total';
    previewText(price,'span','Precio unitario');
    previewText(price,'strong',line.unitUSD===null?'Por consultar':formatUSD(line.unitUSD));
    section.append(price);
    const subtotal=document.createElement('div');subtotal.className='total';
    previewText(subtotal,'span','Subtotal');
    previewText(subtotal,'strong',line.subtotalUSD===null?'Por consultar':formatUSD(line.subtotalUSD));
    section.append(subtotal);
   }
   area.append(section);
  }
  el('public-preview-total-usd').textContent=result.complete?formatUSD(result.totalUSD):'Por confirmar';
  el('public-preview-total-ves').textContent=result.totalVES!==null?formatVES(result.totalVES):'Por confirmar';
  el('public-preview-rate').textContent=rate
   ?'Tasa BCV referencial: 1 USD = Bs. '+formatBcvRate(rate.usd_ves)+' · '+rate.effective_date
   :'Tasa BCV sin verificar; no se muestra conversión sin una tasa válida.';
  el('public-preview-status').textContent=!catalog.pricingEnabled
   ?'Los precios públicos están desactivados. El vendedor autorizado debe confirmar los importes.'
   :!result.complete
    ?'Uno o más productos carecen de precio público verificable.'
    :verified?'Precios públicos vigentes al consultar. No constituye factura fiscal ni confirma existencias.'
     :'Precios referenciales de la última publicación disponible; verificar antes de cobrar.';
 }catch(error){
  el('public-preview-status').textContent='No se pudo cargar el detalle público. Comprueba la conexión; puedes ingresar como vendedor autorizado para revisar la cotización.';
  console.warn('Error en vista previa de cotización:',error.message);
 }
}
el('show-seller-login').onclick=()=>{
 el('public-quote-preview').hidden=true;
 el('login-card').hidden=false;
};
el('back-to-public-preview').onclick=()=>{
 el('login-card').hidden=true;
 el('public-quote-preview').hidden=false;
};
renderPublicPreview();

function showQuote(){
 quoteDraftDirty=false;
 el('public-quote-preview').hidden=true;el('login-card').hidden=true;el('editor').hidden=false;
 el('ref').textContent=quote.code;el('identity').textContent=sellerProfile.name+' · '+sellerProfile.branch+' · '+sellerProfile.code;
 el('phone').value=quote.phone||incomingPhone||'';
 el('phone').readOnly=Boolean(incomingPhone&&!quote.phone);
 el('phone').title=el('phone').readOnly?'Número recibido desde la solicitud del cliente':'Número registrado en esta cotización';
 const customer=splitPrivateNote(quote.note);
 el('customer-name').value=customer.name||incomingCustomerName||'';
 el('customer-name').readOnly=Boolean(customer.name||incomingCustomerName);
 el('note').value=customer.note;
 el('items').replaceChildren();
 for(const item of quote.items){
  const product=products.get(item.id);
  const card=document.createElement('section');card.className='product';
  const heading=document.createElement('h2');heading.textContent=product?.name||'Producto no encontrado';card.append(heading);
  const details=document.createElement('small');
  details.textContent=(product?.brand||'')+' · Solicitadas: '+item.requested+' · '+(product?.status==='sold_out'?'Agotado':product?'Verificar existencias':'No disponible');
  card.append(details);
  const price=product?.price_usd;
  if(pricingEnabled&&price!==undefined&&price!==null&&Number.isFinite(Number(price))&&Number(price)>0){
   const amounts=document.createElement('p');
   amounts.className='help';
   const showAmounts=()=>{amounts.textContent='Precio catálogo: '+formatUSD(price)+' por unidad · Subtotal confirmado: '+
    formatUSD(Math.round(Number(price)*100)*item.confirmed/100);};
   showAmounts();
   card.append(amounts);
   card.updateAmounts=showAmounts;
  }else{
   const priceInfo=document.createElement('p');
   priceInfo.className='help';priceInfo.textContent='Precio por confirmar con Poladent';
   card.append(priceInfo);
  }
  const availability=document.createElement('label');availability.className='availability-selector';
  availability.textContent='Disponibilidad en esta tienda';
  const select=document.createElement('select');
  const availableOption=document.createElement('option');availableOption.value='available';availableOption.textContent='Disponible';
  const missingOption=document.createElement('option');missingOption.value='missing';missingOption.textContent='No disponible en esta tienda';
  select.append(availableOption,missingOption);
  select.value=item.confirmed>0?'available':'missing';
  availability.append(select);card.append(availability);
  const statusLine=document.createElement('p');statusLine.className='help';
  card.append(statusLine);
  const controls=document.createElement('div');controls.className='controls';
  const label=document.createElement('strong');label.textContent='Cantidad disponible para el cliente';
  const buttons=document.createElement('div');buttons.className='quantity';
  const minus=document.createElement('button');minus.type='button';minus.textContent='−';minus.setAttribute('aria-label','Reducir una unidad disponible');
  const value=document.createElement('strong');value.textContent=String(item.confirmed);
  const plus=document.createElement('button');plus.type='button';plus.textContent='+';plus.setAttribute('aria-label','Aumentar una unidad disponible');
  const redraw=()=>{
   select.value=item.confirmed>0?'available':'missing';
   value.textContent=String(item.confirmed);
   statusLine.textContent=item.confirmed===0
    ?'NO DISPONIBLE · El producto permanece en el pedido original y aparecerá al cliente con cantidad 0.'
    :item.confirmed<item.requested
     ?'Disponibilidad parcial: '+item.confirmed+' de '+item.requested+' unidades solicitadas.'
     :'Disponible para cotizar: '+item.confirmed+' unidades.';
   statusLine.style.color=item.confirmed===0?'#a42932':'#415d76';
   buttons.hidden=item.confirmed===0;
   card.updateAmounts?.();updateTotal();el('sharing').hidden=true;
  };
  select.onchange=()=>{
   if(select.value==='missing')item.confirmed=0;
   else{
    if(product?.status!=='available'){
     notice('El catálogo indica agotado o no disponible. No se puede confirmar existencias sin actualizar el catálogo.');
     select.value='missing';return;
    }
    item.confirmed=Math.max(1,Math.min(item.requested,item.confirmed||item.requested));
   }
   quoteDraftDirty=true;
   redraw();quickFlowUI();
  };
  const change=delta=>{
   if(product?.status!=='available' && delta>0){
    notice('Este producto no aparece como disponible. Comprueba inventario.');return;
   }
   item.confirmed=Math.max(0,Math.min(item.requested,item.confirmed+delta));
   quoteDraftDirty=true;
   redraw();quickFlowUI();
  };
  minus.onclick=()=>change(-1);plus.onclick=()=>change(1);
  redraw();
  buttons.append(minus,value,plus);controls.append(label,buttons);card.append(controls);el('items').append(card);
 }
 updateTotal();el('sharing').hidden=true;
 decisionUI();
}
function updateTotal(){
 let total=0,ok=pricingEnabled;
 for(const p of quote.items){
  const item=products.get(p.id),price=item?.price_usd;
  if(p.confirmed>0){
   if(price===null||price===undefined||price===''||!Number.isFinite(Number(price))||Number(price)<=0)ok=false;
   else total+=Math.round(Number(price)*100)*p.confirmed;
  }
 }
 el('total').textContent=ok?(total/100).toLocaleString('es-VE',{style:'currency',currency:'USD'}):'Por confirmar';
}
async function fetchProducts(items){
 const ids=[...new Set(items.map(x=>x.id))];
 // Leer en paralelo: antes cada artículo esperaba al anterior.
 const [contacts,live,entries]=await Promise.all([
  getDoc(doc(db,'catalogPublic','_catalog_contacts')).catch(()=>null),
  readLivePricing(window.CATALOGO_FIREBASE).catch(error=>{
   console.warn('Usando última publicación pública disponible:',error.message);return null;
  }),
  Promise.all(ids.map(id=>getDoc(doc(db,'catalogPublic',id)).then(snap=>[id,snap]).catch(error=>{
   console.warn('Producto no disponible:',id,error.message);return [id,null];
  })))
 ]);
 const setting=contacts?.data()||{};
 pricingEnabled=setting.pricing?.enabled===true||setting.show_prices===true||setting.prices_enabled===true;
 if(live?.enabled===false)pricingEnabled=false;
 if(live?.enabled===true&&live.indexed)pricingEnabled=true;
 products=new Map();
 for(const [id,snap] of entries){
  if(!snap?.exists()||!['available','sold_out'].includes(snap.data().status))continue;
  const data={...snap.data()};
  if(live?.enabled===false)delete data.price_usd;
  else if(live?.enabled===true&&live.indexed){
   if(Object.prototype.hasOwnProperty.call(live.prices,id))data.price_usd=live.prices[id];
   else delete data.price_usd;
  }
  products.set(id,data);
 }
}
async function validateSeller(){
 const user=auth.currentUser;
 if(!user||!alias)throw Error('Tu sesión no está autorizada.');
 const [a,profile]=await Promise.all([
  getDoc(doc(db,'sparkQuoteCodes',alias.code)),
  getDoc(doc(db,'sparkQuoteSellers',user.uid))
 ]);
 if(!profile.exists()||!a.exists()||a.data().uid!==user.uid||profile.data().active!==true)
  throw Error('Cuenta no autorizada o desactivada por el administrador.');
 sellerProfile=profile.data();return user.uid;
}
function sellerAccessMessage(error){
 const code=String(error?.code||'');
 if(code==='permission-denied'||code==='permissions-denied'){
  return 'No se puede acceder con esta sesión. Si el pedido pertenece a otro vendedor, el administrador debe reasignarlo. Puedes iniciar sesión con tu código autorizado.';
 }
 return error?.message||'Comprueba la conexión e inténtalo de nuevo.';
}
async function openQuote(){
 const uid=await validateSeller();
 const target=doc(db,'sparkQuotes',quoteCode);
 // Firestore puede denegar la lectura de un documento inexistente porque
 // la regla get exige propietario. El permiso create se valida al escribir.
 let snapshot=null;
 let initialReadDenied=false;
 try{snapshot=await getDoc(target);}
 catch(error){
  if(error.code!=='permission-denied')throw error;
  initialReadDenied=true;
 }
 if(!snapshot?.exists()){
  if(!initialLines.length){
   if(initialReadDenied)throw Error('Esta cotización no está disponible para tu cuenta. Pide al administrador verificar a qué vendedor está asignada.');
   throw Error('La cotización todavía no existe. Abre el enlace original del pedido con sus productos.');
  }
  const lines=validLines(initialLines);
  await fetchProducts(lines);
  for(const line of lines){
   if(products.get(line.id)?.status!=='available')line.confirmed=0;
  }
  const record={code:quoteCode,seller_uid:uid,seller_code:sellerProfile.code,branch:sellerProfile.branch,
   status:'en_revision',revision:0,items:lines,phone:'',note:'',created_at:serverTimestamp(),updated_at:serverTimestamp()};
  try{await setDoc(target,record);}
  catch(error){
   if(error.code==='permission-denied'){
    // Si el documento existe y pertenece a otro vendedor, Firestore impide
    // sobrescribirlo; nunca modificar asignaciones desde el navegador.
    throw Error('No se pudo abrir este pedido con tu código. Puede estar asignado a otro vendedor; solicita al administrador que lo reasigne.');
   }
   throw error;
  }
  snapshot=await getDoc(target);
 }
 if(!snapshot.exists())throw Error('No se pudo encontrar la cotización.');
 if(snapshot.data()?.seller_uid!==uid)
  throw Error('Esta cotización está asignada a otro vendedor. Pide al administrador que la reasigne.');
 quote={...snapshot.data(),items:validLines(snapshot.data().items)};
 if(products.size===0||quote.items.some(x=>!products.has(x.id)))await fetchProducts(quote.items);
 showQuote();startDecisionWatch();
}

el('login-form').onsubmit=async event=>{
 event.preventDefault();
 const button=el('login');button.disabled=true;notice('');
 sellerLoginInProgress=true;
 try{
  const code=privateCode(el('code').value),pin=el('pin').value;
  if(!codePattern.test(code))throw Error('Introduce un código VEN-001 válido.');
  const a=await getDoc(doc(db,'sparkQuoteCodes',code));
  if(!a.exists()||a.data().active!==true)throw Error('Vendedor no encontrado o inactivo.');
  alias={...a.data(),code};
  await signInWithEmailAndPassword(auth,alias.login_email,pin);el('pin').value='';
  await openQuote();
 }catch(e){notice('No se pudo entrar: '+sellerAccessMessage(e))}
 finally{sellerLoginInProgress=false;button.disabled=false}
};
function refreshCustomerAskLink(){
 if(!quote)return;
 const ready=quote.status==='revisada'&&/^[a-f0-9]{48}$/.test(quote.response_token||'')&&
  Boolean(quote.phone)&&!clientChoice&&!clientClosure&&!cancellationRequest;
 el('sharing').hidden=!ready;
 if(!ready)return;
 const link=reviewedURL(quote.code,quote.items,splitPrivateNote(quote.note).note,sellerProfile.branch,quote.response_token,splitPrivateNote(quote.note).name,quote.phone);
 el('preview').href=link;
 el('whatsapp').href=whatsappURL(quote.phone,link,quote.code);
 el('whatsapp').textContent=localStorage.getItem('poladent-quote-sent-'+quote.code)==='1'
  ?'Volver a enviar al cliente por WhatsApp · Sí o No'
  :'Preguntar al cliente por WhatsApp · Sí o No';
}
// Un único paso principal visible; las acciones originales quedan operativas
// para no alterar pagos, permisos, WhatsApp ni cancelaciones.
function quickFlowUI(){
 if(!quote)return;
 const closed=['pagada','cancelada','entregada'].includes(quote.status)||Boolean(clientClosure);
 const choice=clientChoice?.choice||'';
 const contacted=localStorage.getItem('poladent-contacted-'+quote.code)==='1';
 const alreadySent=localStorage.getItem('poladent-quote-sent-'+quote.code)==='1';
 const saved=quote.status==='revisada'&&!quoteDraftDirty;
 let step=1,heading='',description='',mode='none';
 if(closed){
  step=4;heading=quote.status==='pagada'||clientClosure==='pagada'?'Factura pagada y cerrada':'Cotización cerrada';
  description='No hay más acciones comerciales pendientes en esta cotización.';
 }else if(choice==='accept'){
  step=4;heading=contacted?'Cliente atendido · Registrar pago':'El cliente aceptó · Continúa por WhatsApp';
  description=contacted?'Cuando el pago se haya recibido y comprobado, introduce la referencia en el formulario siguiente.':
   'Pulsa para continuar la atención. Después podrás registrar el pago recibido.';
  if(!contacted)mode='continue';
 }else if(choice==='decline'){
  step=3;heading='El cliente no desea continuar';description='Respuesta registrada. Si corresponde, solicita al administrador la cancelación en Más opciones.';
 }else if(choice==='change'){
  step=3;heading='El cliente solicita cambios';description='El administrador puede revisar esta solicitud para coordinar una nueva propuesta.';
 }else if(saved){
  step=alreadySent?3:2;
  heading=alreadySent?'Cotización preparada · Esperando respuesta':'Cotización guardada · Envíala al cliente';
  description=alreadySent?'Puedes reenviar el enlace si el cliente no lo ha recibido. Su respuesta Sí o No aparecerá automáticamente.':
   'Pulsa una sola vez para abrir WhatsApp con el mensaje y la cotización actualizada.';
  mode='send';
 }else{
  heading=quoteDraftDirty?'Hay cambios sin guardar':'Revisa las existencias';description='Marca Disponible o No disponible. Verifica nombre y WhatsApp, y guarda para preparar el envío.';
  mode='save';
 }
 el('quick-stage').textContent='Paso '+step+' de 4 · Venta rápida';
 el('quick-title').textContent=heading;
 el('quick-description').textContent=description;
 for(let n=1;n<=4;n++){
  const indicator=el('quick-step-'+n);
  indicator.setAttribute('aria-current',n===step?'step':'false');
 }
 const save=el('quick-save'),send=el('quick-send'),cont=el('quick-continue');
 save.hidden=mode!=='save';
 save.disabled=Boolean(el('save').disabled);
 send.hidden=mode!=='send';
 cont.hidden=mode!=='continue';
 if(mode==='send'){
  send.href=el('whatsapp').href||'';
  send.textContent=alreadySent?'Reenviar cotización por WhatsApp':'Enviar cotización por WhatsApp';
  if(!send.href||!send.href.startsWith('https://wa.me/')){
   send.hidden=true;
   el('quick-description').textContent='Comprueba nombre, teléfono y cantidades. Guarda de nuevo la cotización para generar el enlace.';
   save.hidden=false;
  }
 }
 if(mode==='continue')cont.href=el('continue-whatsapp').href||'';
 el('quick-confirmation').textContent=closed?'Pedido finalizado.':alreadySent&&!choice?'Esperando respuesta del cliente.':'';
}
for(const field of ['customer-name','phone','note']){
 el(field).addEventListener('input',()=>{
  if(!quote)return;
  quoteDraftDirty=true;
  quickFlowUI();
 });
}
el('quick-save').onclick=()=>{
 if(!quote||el('save').disabled)return;
 el('save-form').requestSubmit(el('save'));
};
el('quick-send').addEventListener('click',event=>{
 if(!quote||!el('quick-send').href.startsWith('https://wa.me/')){
  event.preventDefault();return;
 }
 // Abrió WhatsApp; no se presume que el mensaje se entregó.
 localStorage.setItem('poladent-quote-sent-'+quote.code,'1');
 decisionUI();
});
el('quick-continue').addEventListener('click',event=>{
 if(!quote||!el('quick-continue').href.startsWith('https://wa.me/')){
  event.preventDefault();return;
 }
 localStorage.setItem('poladent-contacted-'+quote.code,'1');
 decisionUI();
});
function decisionUI(){
 const panel=el('decision-panel');
 if(!quote){panel.hidden=true;return;}
 panel.hidden=quote.status==='en_revision'&&!clientChoice;
 const closed=['pagada','cancelada','entregada'].includes(quote.status)||Boolean(clientClosure);
 el('quote-state').value=quote.status==='pagada'?'Factura pagada':quote.status==='cancelada'?'Factura cancelada':'Revisada';
 const choice=clientChoice?.choice||'';
 el('decision-summary').textContent=closed
  ?(quote.status==='pagada'||clientClosure==='pagada'?'Factura pagada y cerrada':'Factura cancelada y cerrada')
  :choiceLabels[choice]||'El cliente todavía no ha respondido esta cotización.';
 el('decision-date').textContent=clientChoice?.created_at?.toDate
  ?'Respuesta registrada: '+clientChoice.created_at.toDate().toLocaleString('es-VE'):'';
 el('continue-actions').hidden=closed||choice!=='accept';
 const contactStarted=localStorage.getItem('poladent-contacted-'+quote.code)==='1';
 el('continue-whatsapp').hidden=contactStarted||Boolean(paymentReport);
 el('payment-step').hidden=closed||choice!=='accept'||(!contactStarted&&!paymentReport);
 el('payment-report-form').hidden=closed;
 el('payment-report-status').hidden=!paymentReport;
 el('payment-report-status').textContent=paymentReport
  ?'Referencia de pago registrada: '+paymentReport.payment_reference+'. '+(closed?'Venta cerrada.':'Confirma para finalizar la venta.'):'';
 el('payment-reference').required=!paymentReport;
 el('payment-reference').disabled=Boolean(paymentReport);

 el('cancel-request-form').hidden=closed||Boolean(cancellationRequest)||quote.status==='en_revision';
 const phone=normalizeVenezuelanPhone(quote.phone||incomingPhone);
 if(phone){
  const message='Hola. Te escribe POLADENT Casa Dental sobre tu cotización '+quote.code+'. Vamos a continuar con la atención de tu pedido.';
  el('continue-whatsapp').href='https://wa.me/'+phone+'?text='+encodeURIComponent(message);
 }else{
  el('continue-actions').hidden=true;
 }
 const requestStatus=el('cancel-request-status');
 requestStatus.hidden=!cancellationRequest;
 requestStatus.textContent=cancellationRequest
  ?'Solicitud de cancelación enviada al administrador. Motivo: '+cancellationRequest.reason+
   '. La cotización permanece revisada hasta que el administrador decida.':'';
 // Una cotización cerrada no puede continuar editándose.
 const disabled=closed||Boolean(clientChoice);
 for(const id of ['save','customer-name','phone','note']){
  el(id).disabled=disabled;
 }
 for(const control of el('items').querySelectorAll('button,select'))control.disabled=disabled;
 refreshCustomerAskLink();
 if(closed)el('sharing').hidden=true;
 quickFlowUI();
}
function clearDecisionWatch(){
 if(stopCustomerReply){stopCustomerReply();stopCustomerReply=null;}
 if(stopCancellation){stopCancellation();stopCancellation=null;}
 if(stopPaymentReport){stopPaymentReport();stopPaymentReport=null;}
 clientChoice=null;clientClosure='';cancellationRequest=null;paymentReport=null;
}
function startDecisionWatch(){
 clearDecisionWatch();
 if(!quote)return;
 const ref=quote.code;
 stopCustomerReply=onSnapshot(doc(db,'sparkQuoteResponses',ref),snapshot=>{
  if(!quote||quote.code!==ref)return;
  clientChoice=snapshot.exists()?snapshot.data():null;
  clientClosure=clientChoice?.closure||'';
  decisionUI();
 },error=>notice('No se pudo consultar la respuesta del cliente: '+error.message));
 stopPaymentReport=onSnapshot(doc(db,'sparkQuotePaymentReports',ref),snapshot=>{
  if(!quote||quote.code!==ref)return;
  paymentReport=snapshot.exists()?snapshot.data():null;
  decisionUI();
 },error=>{
  el('payment-report-form').hidden=true;
  notice('El reporte de pago todavía no está habilitado: '+error.message);
 });
 stopCancellation=onSnapshot(doc(db,'sparkQuoteCancellationRequests',ref),snapshot=>{
  if(!quote||quote.code!==ref)return;
  cancellationRequest=snapshot.exists()?snapshot.data():null;
  decisionUI();
 },error=>{
  // Mostrar la decisión del cliente aunque la colección de solicitudes todavía
  // esté pendiente de autorización en Firestore.
  el('cancel-request-form').hidden=true;
  notice('La solicitud de cancelación aún no está habilitada: '+error.message);
 });
 decisionUI();
}
el('whatsapp').addEventListener('click',()=>{
 if(!quote)return;
 // Solo registra que el vendedor abrió WhatsApp, no finge que el mensaje fue entregado.
 localStorage.setItem('poladent-quote-sent-'+quote.code,'1');
 el('whatsapp').textContent='Volver a enviar al cliente por WhatsApp · Sí o No';
 notice('WhatsApp abierto con la cotización. La respuesta Sí/No del cliente aparecerá aquí automáticamente cuando la registre.');
});
el('continue-whatsapp').addEventListener('click',()=>{
 if(!quote)return;
 localStorage.setItem('poladent-contacted-'+quote.code,'1');
 decisionUI();
});
el('payment-report-form').onsubmit=async event=>{
 event.preventDefault();
 if(!quote||clientChoice?.choice!=='accept'||clientClosure||['pagada','cancelada'].includes(quote.status)){
  notice('La cotización debe estar aceptada y abierta para reportar un pago.');return;
 }
 const paymentReference=paymentReport?.payment_reference||safeString(el('payment-reference').value,120);
 if(paymentReference.length<5){notice('Indica la referencia o detalle del pago.');return;}
 if(!window.confirm('¿Confirmas bajo tu responsabilidad que el pago fue recibido y comprobado? La factura se marcará como PAGADA y se cerrará inmediatamente. Esta acción no se puede deshacer desde el vendedor.'))return;
 const button=el('report-payment');button.disabled=true;
 try{
  const uid=await validateSeller();
  const ref=quote.code;
  const quoteRef=doc(db,'sparkQuotes',ref);
  const responseRef=doc(db,'sparkQuoteResponses',ref);
  const reportRef=doc(db,'sparkQuotePaymentReports',ref);
  await runTransaction(db,async tx=>{
   const current=await tx.get(quoteRef);
   const response=await tx.get(responseRef);
   const payment=await tx.get(reportRef);
   const cancel=await tx.get(doc(db,'sparkQuoteCancellationRequests',ref));
   if(!current.exists()||current.data().seller_uid!==uid||current.data().status!=='revisada')
    throw Error('La cotización está cerrada o asignada a otro vendedor.');
   if(!response.exists()||response.data().choice!=='accept'||response.data().closure)
    throw Error('El cliente debe haber aceptado la cotización y no debe estar cerrada.');
   if(payment.exists()&&payment.data().seller_uid!==uid)throw Error('La referencia fue registrada por otro vendedor.');
   if(cancel.exists())throw Error('Existe una solicitud de cancelación; el administrador debe resolverla.');
   if(!payment.exists())tx.set(reportRef,{
    reference:ref,seller_uid:uid,seller_code:sellerProfile.code,
    payment_reference:paymentReference,created_at:serverTimestamp()
   });
   tx.update(responseRef,{closure:'pagada'});
   tx.update(quoteRef,{status:'pagada',updated_at:serverTimestamp()});
  });
  quote.status='pagada';
  clientClosure='pagada';
  paymentReport={payment_reference:paymentReference};
  el('payment-reference').value='';
  decisionUI();
  notice('Factura PAGADA y CERRADA. El administrador ya puede verla en el historial.');
 }catch(error){notice('No se pudo cerrar la factura: '+error.message)}
 finally{button.disabled=false}
};
el('cancel-request-form').onsubmit=async event=>{
 event.preventDefault();
 const reason=safeString(el('cancel-reason').value,180);
 if(reason.length<8){notice('Explica el motivo con al menos 8 caracteres.');return;}
 if(!quote||['pagada','cancelada','entregada'].includes(quote.status))
  {notice('La cotización ya está cerrada.');return;}
 if(!window.confirm('¿Enviar al administrador una solicitud de cancelación? No cerrará la cotización.'))return;
 const button=el('send-cancel-request');button.disabled=true;
 try{
  const uid=await validateSeller();
  await setDoc(doc(db,'sparkQuoteCancellationRequests',quote.code),{
   reference:quote.code,seller_uid:uid,seller_code:sellerProfile.code,
   reason,created_at:serverTimestamp()
  });
  el('cancel-reason').value='';
  notice('Solicitud enviada. El administrador deberá autorizar la cancelación.');
 }catch(error){notice('No se pudo solicitar la cancelación: '+error.message)}
 finally{button.disabled=false}
};
el('logout').onclick=async()=>{
 clearDecisionWatch();await signOut(auth);quote=null;alias=null;sellerProfile=null;
 el('editor').hidden=true;el('login-card').hidden=true;el('public-quote-preview').hidden=false;
};
async function transact(patch){
 const target=doc(db,'sparkQuotes',quote.code);
 const uid=await validateSeller();
 const updated=await runTransaction(db,async transaction=>{
  const fresh=await transaction.get(target),old=fresh.data();
  if(!old||old.seller_uid!==uid)throw Error('Otro vendedor tiene asignada esta cotización.');
  if(['pagada','entregada','cancelada'].includes(old.status))throw Error('La venta ya está cerrada.');
  if(old.revision!==quote.revision)throw Error('La cotización cambió. Recarga el enlace antes de seguir.');
  const originalItems=validLines(old.items),revisedItems=validLines(patch.items);
  if(originalItems.length!==revisedItems.length||
   originalItems.some((item,index)=>item.id!==revisedItems[index].id||item.requested!==revisedItems[index].requested))
   throw Error('No puedes eliminar productos ni cambiar las cantidades originalmente solicitadas.');
  const result={...patch,revision:old.revision+1,updated_at:serverTimestamp()};
  transaction.update(target,result);
  return {...old,...result};
 });
 quote={...updated,items:validLines(updated.items)};
 return quote;
}
el('save-form').onsubmit=async event=>{
 event.preventDefault();const button=el('save');button.disabled=true;
 el('quick-save').disabled=true;
 el('quick-title').textContent='Guardando cotización…';
 try{
  const phone=normalizeVenezuelanPhone(el('phone').value);
  const note=combinePrivateNote(el('customer-name').value,safeString(el('note').value,300));
  if(!phone)throw Error('Escribe un número de WhatsApp válido.');
  // La transacción confirma que los IDs y cantidades solicitadas
  // originales siguen intactos. Nunca elimina productos.
  const response_token=quote.response_token||newResponseToken();
  await transact({items:validLines(quote.items),phone,note,status:'revisada',response_token});
  showQuote();
  decisionUI();
  const link=reviewedURL(quote.code,quote.items,splitPrivateNote(quote.note).note,sellerProfile.branch,quote.response_token,splitPrivateNote(quote.note).name,quote.phone),send=whatsappURL(phone,link,quote.code);
  el('preview').href=link;el('whatsapp').href=send;el('sharing').hidden=false;
  quickFlowUI();
  notice('Cotización guardada. Pulsa «Preguntar al cliente por WhatsApp» para obtener una respuesta Sí o No.');
 }catch(e){notice('No se pudo guardar: '+e.message)}finally{button.disabled=false;quickFlowUI();}
};
if(!initialLines.length&&!/^POL-[0-9]{8}-[A-F0-9]{8}$/.test(new URLSearchParams(location.hash.slice(1)).get('ref')||'')){
 notice('Abre una cotización desde el catálogo o utiliza un enlace con referencia válida.');
 el('login').disabled=true;
}

// Reutilizar la sesión ya autenticada del mismo dispositivo sin volver a pedir PIN.
// Se valida en Firestore que el vendedor continúa autorizado en cada apertura.
onAuthStateChanged(auth,async user=>{
 if(!user||sellerLoginInProgress)return;
 if(el('editor').hidden===false)return;
 try{
  const profile=await getDoc(doc(db,'sparkQuoteSellers',user.uid));
  if(!profile.exists()||profile.data()?.active!==true){
   await signOut(auth);
   notice('La sesión anterior ya no está activa. Entra como vendedor con tu código y PIN.');
   return;
  }
  const code=profile.data().code;
  if(!codePattern.test(code)){
   await signOut(auth);
   notice('El código de la sesión anterior ya no está disponible. Identifícate de nuevo.');
   return;
  }
  const codeDoc=await getDoc(doc(db,'sparkQuoteCodes',code));
  if(!codeDoc.exists()||codeDoc.data()?.uid!==user.uid||codeDoc.data()?.active!==true){
   await signOut(auth);
   notice('El vendedor cambió de PIN o dejó de estar autorizado. Inicia sesión con el código vigente.');
   return;
  }
  alias={...codeDoc.data(),code};
  el('code').value=code;
  await openQuote();
  notice('Sesión de vendedor recuperada. Para cambiar de vendedor, pulsa Salir.');
 }catch(error){
  if(error.code==='permission-denied'){
   // La sesión obsoleta no debe impedir ver la cotización pública.
   await signOut(auth).catch(()=>{});
   alias=null;sellerProfile=null;
   el('editor').hidden=true;
   el('public-quote-preview').hidden=false;
   el('login-card').hidden=true;
   notice('No se pudo recuperar la sesión anterior. La cotización sigue visible. Pulsa «Soy vendedor» para iniciar sesión con tu código y PIN actual.');
  }else{
   notice('No se pudo recuperar la sesión anterior: '+sellerAccessMessage(error));
  }
 }
});