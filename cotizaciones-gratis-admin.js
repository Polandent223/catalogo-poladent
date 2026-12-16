import {initializeApp,deleteApp} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js';
import {getAuth,createUserWithEmailAndPassword,signInWithEmailAndPassword,signOut,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js';
import {getFirestore,doc,getDoc,getDocs,collection,writeBatch,updateDoc,serverTimestamp,runTransaction,onSnapshot} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js';
import {privateCode,codePattern,safeString,sellerLoginEmail} from './spark-quote-core.js';
import {splitPrivateNote} from './spark-quote-customer.js';
import {quoteFollowup,QUOTE_FOLLOWUP_LABELS} from './spark-quote-followup.js';
import {calculateReviewedQuote} from './spark-quote-pricing.js';
import {readLivePricing} from './catalog-live-pricing.js';
import {formatUSD,formatVES} from './catalog-pricing.js';
const app=initializeApp(window.CATALOGO_FIREBASE),auth=getAuth(app),db=getFirestore(app);
const el=id=>document.getElementById(id),notice=x=>el('feedback').textContent=x;
let people=[];
let stopResponses=null;
let stopCancellationRequests=null;
let stopPaymentReports=null;
let stopQuotes=null;
let quoteRefreshTimer=null;
let liveInbox=null;
function scheduleQuoteRefresh(){
 if(quoteRefreshTimer!==null)clearTimeout(quoteRefreshTimer);
 quoteRefreshTimer=setTimeout(()=>{
  quoteRefreshTimer=null;
  listQuotes(true).catch(error=>notice('No se pudieron actualizar las solicitudes: '+error.message));
 },120);
}
// Abrir una bandeja específica desde el administrador general sin
// alterar ninguna cotización ni crear otra sesión.
const requestedInbox=new URLSearchParams(location.search).get('bandeja');
if(['sin_atender','sin_seguimiento','en_gestion','no_continuan','cerradas','todas'].includes(requestedInbox)){
 el('quote-followup-filter').value=requestedInbox;
}
el('generate-pin').onclick=()=>{
 // Firebase Auth exige al menos seis caracteres; generar un PIN
 // numérico aleatorio de 10 dígitos sin usar Math.random().
 const digits=[];
 while(digits.length<10){
  const bytes=new Uint8Array(16);crypto.getRandomValues(bytes);
  for(const byte of bytes){
   if(byte>=250)continue; // evita sesgo de módulo 10
   digits.push(String(byte%10));
   if(digits.length===10)break;
  }
 }
 el('seller-pin').value=digits.join('');
 notice('PIN numérico de 10 dígitos generado. Puedes usar de 6 a 12 dígitos; cópialo y entrégalo en privado.');
};
el('copy-pin').onclick=async()=>{
 if(!el('seller-pin').value){notice('Primero escribe o genera un PIN.');return;}
 try{await navigator.clipboard.writeText(el('seller-pin').value);notice('PIN copiado. Compártelo únicamente con el vendedor correspondiente.');}
 catch{notice('Selecciona el campo del PIN para copiarlo manualmente.');}
};
function textNode(tag,value){const e=document.createElement(tag);e.textContent=value;return e;}
async function adminOnly(user){
 if(!user)throw Error('Inicia sesión de administrador.');
 const snap=await getDoc(doc(db,'catalogAdmins',user.uid));
 if(snap.data()?.active!==true)throw Error('La cuenta no está autorizada como administrador de Poladent.');
 return true;
}
onAuthStateChanged(auth,async user=>{
 if(stopResponses){stopResponses();stopResponses=null;}
 if(stopCancellationRequests){stopCancellationRequests();stopCancellationRequests=null;}
 if(stopPaymentReports){stopPaymentReports();stopPaymentReports=null;}
 if(stopQuotes){stopQuotes();stopQuotes=null;}
 if(quoteRefreshTimer!==null){clearTimeout(quoteRefreshTimer);quoteRefreshTimer=null;}
 liveInbox=null;
 el('panel').hidden=true;el('login-panel').hidden=!user;
 if(!user)return;
 try{
  await adminOnly(user);el('login-panel').hidden=true;el('panel').hidden=false;
  await listSellers();await listQuotes();
  liveInbox={quotes:null,responses:null,cancellations:null,payments:null};
  // Los cuatro listeners ya reciben los documentos. Reutilizar sus
  // snapshots evita volver a descargar toda la bandeja por cada cambio.
  const useSnapshot=(key,snapshot)=>{
   if(!liveInbox)return;
   liveInbox[key]=snapshot;
   if(Object.values(liveInbox).every(Boolean))scheduleQuoteRefresh();
  };
  stopQuotes=onSnapshot(collection(db,'sparkQuotes'),
   snap=>useSnapshot('quotes',snap),
   error=>console.warn('Solicitudes en vivo:',error.code||error.message));
  stopPaymentReports=onSnapshot(collection(db,'sparkQuotePaymentReports'),
   snap=>useSnapshot('payments',snap),
   error=>console.warn('Pagos en vivo:',error.code||error.message));
  stopCancellationRequests=onSnapshot(collection(db,'sparkQuoteCancellationRequests'),
   snap=>useSnapshot('cancellations',snap),
   error=>console.warn('Cancelaciones en vivo:',error.code||error.message));
  stopResponses=onSnapshot(collection(db,'sparkQuoteResponses'),
   snap=>useSnapshot('responses',snap),
   error=>console.warn('Respuestas en vivo:',error.code||error.message));
 }catch(e){notice(e.message);el('panel').hidden=true;el('login-panel').hidden=false;}
});
el('login-form').onsubmit=async event=>{
 event.preventDefault();try{await signInWithEmailAndPassword(auth,el('email').value.trim(),el('password').value);el('password').value='';}catch(e){notice('No pudimos iniciar sesión: '+e.message)}
};
el('logout').onclick=()=>signOut(auth);
async function listSellers(){
 await adminOnly(auth.currentUser);
 const records=await getDocs(collection(db,'sparkQuoteCodes'));
 people=await Promise.all(records.docs.map(async d=>{
  const a=d.data(),p=await getDoc(doc(db,'sparkQuoteSellers',a.uid));
  return {code:d.id,uid:a.uid,name:p.data()?.name||d.id,branch:p.data()?.branch||a.branch,active:p.data()?.active===true};
 }));
 people.sort((a,b)=>a.code.localeCompare(b.code));
 const area=el('sellers');area.replaceChildren();
 if(!people.length){area.append(textNode('p','No hay vendedores registrados.'));return;}
 for(const p of people){
  const card=document.createElement('div');card.className='product';
  const h=textNode('strong',p.name+' · '+p.code);
  const info=textNode('p',p.branch+' · '+(p.active?'Activo':'Inactivo'));
  const edit=document.createElement('button');edit.className='quiet';edit.textContent='Editar o cambiar PIN';
  edit.onclick=()=>{
   el('seller-name').value=p.name;el('seller-code').value=p.code;el('seller-branch').value=p.branch;
   el('seller-active').checked=p.active;el('seller-pin').value='';
   el('seller-form').scrollIntoView({behavior:'smooth',block:'start'});
   notice('Editando '+p.code+'. Para conservar el PIN, deja el campo vacío.');
  };
  card.append(h,info,edit);area.append(card);
 }
}
el('refresh-sellers').onclick=()=>listSellers().catch(e=>notice(e.message));
el('seller-form').onsubmit=async event=>{
 event.preventDefault();const button=el('save-seller');button.disabled=true;
 let temporaryApp=null,account=null;
 try{
  await adminOnly(auth.currentUser);
  const code=privateCode(el('seller-code').value),name=safeString(el('seller-name').value,70),
    branch=el('seller-branch').value,pin=el('seller-pin').value,active=el('seller-active').checked;
  if(!codePattern.test(code)||name.length<2||!['Valencia','Maracay'].includes(branch))
   throw Error('Revisa nombre, código VEN-001 y sede.');
  if(pin&&!/^\d{6,12}$/.test(pin))
   throw Error('Escribe un PIN numérico de 6 a 12 dígitos. Firebase no permite contraseñas de solo 4 dígitos.');
  const alias=doc(db,'sparkQuoteCodes',code),old=await getDoc(alias),previous=old.data();
  if(!old.exists()&&!pin)throw Error('El vendedor nuevo necesita un PIN.');
  let uid=previous?.uid,loginEmail=previous?.login_email;
  if(pin){
   // Un app secundario crea la credencial sin cerrar la sesión del administrador.
   temporaryApp=initializeApp(window.CATALOGO_FIREBASE,'crear-vendedor-'+Date.now());
   const secondaryAuth=getAuth(temporaryApp);loginEmail=sellerLoginEmail(code);
   account=await createUserWithEmailAndPassword(secondaryAuth,loginEmail,pin);
   uid=account.user.uid;
   await signOut(secondaryAuth);
  }
  const batch=writeBatch(db);
  if(previous?.uid && previous.uid!==uid)
   batch.update(doc(db,'sparkQuoteSellers',previous.uid),{active:false,updated_at:serverTimestamp()});
  batch.set(doc(db,'sparkQuoteSellers',uid),{
   code,name,branch,active,updated_at:serverTimestamp()
  },{merge:true});
  batch.set(alias,{uid,login_email:loginEmail,branch,active,updated_at:serverTimestamp()});
  await batch.commit();
  el('seller-pin').value='';notice('Vendedor '+name+' guardado correctamente. '+(pin?'El nuevo PIN sustituye al anterior.':''));
  await listSellers();
 }catch(e){
  notice('No se pudo guardar: '+e.message+(account?' La credencial técnica creada no tiene permisos hasta guardar el vendedor; puedes volver a intentar.':''));
 }finally{if(temporaryApp)await deleteApp(temporaryApp).catch(()=>{});button.disabled=false}
};
async function getQuoteDetails(q){
 const items=Array.isArray(q.items)?q.items:[];
 const ids=new Set(items.map(i=>String(i.id)));
 const products=[];
 for(const id of ids){
  if(!/^[A-Za-z0-9_-]{1,140}$/.test(id))continue;
  try{
   let snap=await getDoc(doc(db,'catalogPublic',id));
   if(!snap.exists())snap=await getDoc(doc(db,'catalogProducts',id));
   if(snap.exists())products.push({id,...snap.data()});
  }catch(error){console.warn('Sin ficha para '+id,error.code||error.message)}
 }
 let live=null;
 try{live=await readLivePricing(window.CATALOGO_FIREBASE);}catch{}
 for(const p of products){
  if(live?.enabled&&live.indexed){
   p.price_usd=Object.prototype.hasOwnProperty.call(live.prices,p.id)?live.prices[p.id]:null;
  }
 }
 const confirmed=items.map(i=>({id:String(i.id),quantity:Number(i.confirmed||0)}));
 return calculateReviewedQuote(confirmed,products,live?.enabled===true,null);
}
function makeCommercialSheet(q,result){
 const area=el('print-sheet');area.replaceChildren();
 const add=(tag,txt,parent=area)=>{const n=document.createElement(tag);n.textContent=txt;parent.append(n);return n;};
 const customer=splitPrivateNote(q.note);
 add('h1','POLADENT CASA DENTAL');
 add('h2','Comprobante comercial de cotización · No es factura fiscal');
 add('p','Referencia: '+q.code);
 add('p','Cliente: '+(customer.name||'Nombre no registrado'));
 add('p','WhatsApp: '+(q.phone||'No registrado'));
 add('p','Sede: '+q.branch+' · Vendedor: '+q.seller_code);
 add('p','Estado: '+q.status+' · Generado: '+new Date().toLocaleString('es-VE',{timeZone:'America/Caracas'}));
 const table=document.createElement('table');table.style.cssText='width:100%;border-collapse:collapse';
 const headings=document.createElement('tr');
 for(const col of ['Producto','Cantidad','Unitario USD','Subtotal USD'])add('th',col,headings);
 table.append(headings);
 for(const i of result.lines){
  const row=document.createElement('tr');
  for(const value of [i.name,String(i.quantity),i.unitUSD===null?'Por consultar':formatUSD(i.unitUSD),i.subtotalUSD===null?'Por consultar':formatUSD(i.subtotalUSD)])add('td',value,row);
  table.append(row);
 }
 area.append(table);
 add('h2','Total estimado: '+(result.complete?formatUSD(result.totalUSD):'Por confirmar'));
 add('p','Importes referenciales del catálogo público al imprimir, sujetos a confirmación. No constituye factura fiscal ni prueba de pago.');
 if(customer.note)add('p','Observaciones: '+customer.note);
}
async function listQuotes(fromLive=false){
 if(!auth.currentUser)throw Error('Sesión de administrador no disponible.');
 let quoteRecords,replyRecords,cancelRecords,paymentRecords;
 if(fromLive&&liveInbox&&Object.values(liveInbox).every(Boolean)){
  ({quotes:quoteRecords,responses:replyRecords,
    cancellations:cancelRecords,payments:paymentRecords}=liveInbox);
 }else{
  await adminOnly(auth.currentUser);
  [quoteRecords,replyRecords,cancelRecords,paymentRecords]=await Promise.all([
   getDocs(collection(db,'sparkQuotes')),
   getDocs(collection(db,'sparkQuoteResponses')).catch(error=>{
    console.warn('Respuestas no disponibles:',error.code||error.message);return null;
   }),
   getDocs(collection(db,'sparkQuoteCancellationRequests')).catch(error=>{
    console.warn('Solicitudes de cancelación no disponibles:',error.code||error.message);return null;
   }),
   getDocs(collection(db,'sparkQuotePaymentReports')).catch(error=>{
    console.warn('Pagos no disponibles:',error.code||error.message);return null;
   })
  ]);
 }
 const quotes=quoteRecords.docs.map(d=>({id:d.id,...d.data()}))
  .sort((a,b)=>(b.updated_at?.seconds||0)-(a.updated_at?.seconds||0));
 const replies=new Map((replyRecords?.docs||[]).map(d=>[d.id,d.data()]));
 const cancellations=new Map((cancelRecords?.docs||[]).map(d=>[d.id,d.data()]));
 const payments=new Map((paymentRecords?.docs||[]).map(d=>[d.id,d.data()]));
 const categories={sin_atender:0,sin_seguimiento:0,en_gestion:0,no_continuan:0,cerradas:0};
 const now=Date.now();
 const classified=quotes.map(q=>{
  const bucket=quoteFollowup(q,replies.get(q.code),now);
  categories[bucket]++;
  return {...q,followupBucket:bucket};
 });
 const countArea=el('quote-followup-counts');countArea.replaceChildren();
 for(const [key,label] of Object.entries(QUOTE_FOLLOWUP_LABELS)){
  const counter=textNode('strong',label+': '+categories[key]);
  counter.style.cssText='display:inline-block;border:1px solid #d7e3ed;border-radius:10px;padding:8px 10px;font-size:13px';
  countArea.append(counter);
 }
 const filter=el('quote-followup-filter').value;
 const visible=classified.filter(q=>filter==='todas'||q.followupBucket===filter).slice(0,200);
 const area=el('quotes');area.replaceChildren();
 if(!visible.length){area.append(textNode('p',quotes.length?'No hay solicitudes en esta bandeja.':'Todavía no hay cotizaciones guardadas.'));return;}
 if(classified.length>visible.length&&filter==='todas')area.append(textNode('p','Mostrando 200 solicitudes recientes de '+classified.length+'; los contadores incluyen todas.'));
 for(const q of visible){
  const card=document.createElement('div');card.className='product';
  const customer=splitPrivateNote(q.note);
  const reply=replies.get(q.code)||null;
  const cancellation=cancellations.get(q.code)||null;
  const payment=payments.get(q.code)||null;
  card.append(textNode('strong',(customer.name||'Cliente sin nombre registrado')+' · '+q.code));
  card.append(textNode('p','Sede: '+q.branch+' · Contacto: '+(q.phone||'Sin número registrado')));
  const state=q.status==='pagada'?'Factura pagada':q.status==='cancelada'?'Factura cancelada':'Revisada';
  card.append(textNode('p','Vendedor: '+q.seller_code+' · Estado: '+state+' · Revisión: '+q.revision));
  const followup=textNode('p','Seguimiento: '+QUOTE_FOLLOWUP_LABELS[q.followupBucket]);
  followup.style.cssText=q.followupBucket==='sin_atender'||q.followupBucket==='sin_seguimiento'
   ?'font-weight:800;color:#a33323;background:#fff2e8;padding:8px;border-radius:8px'
   :'font-weight:650;color:#47637b';
  card.append(followup);
  if(q.created_at?.toDate)card.append(textNode('small','Recibida: '+q.created_at.toDate().toLocaleString('es-VE')));
  if(q.updated_at?.toDate)card.append(textNode('small',' · Último movimiento: '+q.updated_at.toDate().toLocaleString('es-VE')));
  const responseText=reply?.choice==='accept'?'Sí, desea comprar':reply?.choice==='decline'?'No desea los productos':reply?.choice==='change'?'Solicitó modificaciones':'Sin respuesta registrada';
  const responseLine=textNode('p','Respuesta del cliente: '+responseText);
  responseLine.style.fontWeight='700';
  if(reply?.choice==='accept'&&q.status==='cancelada')responseLine.style.color='#b92c34';
  card.append(responseLine);
  if(reply?.created_at?.toDate)card.append(textNode('small','Respuesta registrada: '+reply.created_at.toDate().toLocaleString('es-VE')));
  if(payment){
   const alert=textNode('p',(q.status==='pagada'?'PAGO CONFIRMADO Y FACTURA CERRADA POR EL VENDEDOR: ':'PAGO REGISTRADO POR EL VENDEDOR: ')+payment.payment_reference);
   alert.style.cssText='font-weight:700;color:#165884;background:#e9f5ff;padding:10px;border-radius:8px';
   card.append(alert);
   if(payment.created_at?.toDate)card.append(textNode('small','Registrado por '+(payment.seller_code||q.seller_code)+': '+payment.created_at.toDate().toLocaleString('es-VE')));
  }
  if(cancellation){
   const alert=textNode('p','SOLICITUD DEL VENDEDOR PARA CANCELAR: '+cancellation.reason);
   alert.style.cssText='color:#973224;font-weight:700;background:#fff4ed;padding:10px;border-radius:8px';
   card.append(alert);
   if(reply?.choice==='accept'){
    const warning=textNode('p','ATENCIÓN: EL CLIENTE ACEPTÓ, PERO EL VENDEDOR SOLICITA CANCELAR. Debes revisar esta diferencia antes de cerrar.');
    warning.style.cssText='color:#a6212e;font-weight:800';
    card.append(warning);
   }
   if(cancellation.created_at?.toDate)card.append(textNode('small','Solicitud: '+cancellation.created_at.toDate().toLocaleString('es-VE')));
  }
  card.append(textNode('small','Los importes definitivos se verifican por WhatsApp.'));
  const detail=document.createElement('div');detail.hidden=true;detail.style.cssText='margin:12px 0;padding:8px;background:#f0f5fa;border-radius:8px';
  const controls=document.createElement('div');controls.style.cssText='display:flex;gap:8px;flex-wrap:wrap;margin-top:8px';
  const show=document.createElement('button');show.type='button';show.className='quiet';show.textContent='Ver productos';
  const print=document.createElement('button');print.type='button';print.className='quiet';print.textContent='Imprimir comprobante';
  let currentDetails=null;
  async function loadDetails(){
   detail.hidden=false;detail.replaceChildren(textNode('p','Cargando los productos de esta cotización…'));
   currentDetails=await getQuoteDetails(q);
   detail.replaceChildren();
   for(const item of currentDetails.lines){
    detail.append(textNode('p',item.name+' · '+item.quantity+' unidad(es) · '+(item.subtotalUSD===null?'Precio por consultar':formatUSD(item.subtotalUSD))));
   }
   detail.append(textNode('strong','Total estimado USD: '+(currentDetails.complete?formatUSD(currentDetails.totalUSD):'Por confirmar')));
   detail.hidden=false;
  }
  show.onclick=async()=>{try{if(detail.hidden)await loadDetails();else detail.hidden=true;}catch(e){detail.replaceChildren(textNode('p','Error al cargar productos: '+e.message));detail.hidden=false;notice('No se pudieron cargar los artículos: '+e.message)}};
  print.onclick=async()=>{try{await loadDetails();makeCommercialSheet(q,currentDetails);window.print();}catch(e){detail.replaceChildren(textNode('p','Error al imprimir: '+e.message));detail.hidden=false;notice('No se pudo preparar la impresión: '+e.message)}};
  controls.append(show,print);card.append(controls,detail);
  if(!['pagada','cancelada','entregada'].includes(q.status)){
   const actions=document.createElement('div');actions.style.cssText='display:flex;gap:8px;flex-wrap:wrap;margin-top:8px';
   async function closeQuote(newStatus,reason=''){
    await adminOnly(auth.currentUser);
    const quoteRef=doc(db,'sparkQuotes',q.code),replyRef=doc(db,'sparkQuoteResponses',q.code);
    await runTransaction(db,async tx=>{
     const [current,response]=await Promise.all([tx.get(quoteRef),tx.get(replyRef)]);
     if(!current.exists())throw Error('La cotización ya no existe.');
     const currentStatus=current.data().status;
     if(['pagada','cancelada','entregada'].includes(currentStatus))throw Error('Esta cotización ya fue cerrada.');
     const note=reason?(String(current.data().note||'')+'\\n[Motivo de cancelación: '+reason+']').slice(0,400):current.data().note;
     tx.update(quoteRef,{status:newStatus,note,updated_at:serverTimestamp()});
     if(response.exists())tx.update(replyRef,{closure:newStatus});
     else tx.set(replyRef,{reference:q.code,choice:'none',token:'',closure:newStatus,created_at:serverTimestamp()});
    });
    notice('Cotización '+q.code+' cerrada como '+newStatus+'.');
    await listQuotes();
   }
   const paid=document.createElement('button');paid.type='button';paid.textContent='Registrar factura pagada';
   paid.onclick=async()=>{
    if(!confirm((payment?'El vendedor reportó un pago ('+payment.payment_reference+'). ':'')+'¿Verificaste que el dinero fue recibido en POLADENT? Al confirmar se cerrará automáticamente como Factura pagada.'))return;
    try{await closeQuote('pagada');}catch(e){notice('No fue posible cerrar: '+e.message)}
   };
   const cancelled=document.createElement('button');cancelled.type='button';cancelled.className='quiet';cancelled.textContent='Autorizar cancelación';
   cancelled.onclick=async()=>{
    const reason=window.prompt(reply?.choice==='accept'
     ?'ATENCIÓN: el cliente aceptó. Explica por qué debe cancelarse la venta:'
     :'Indica el motivo obligatorio de la cancelación:');
    if(reason===null)return;
    const trimmed=reason.trim().slice(0,160);
    if(trimmed.length<8){notice('Debes escribir un motivo de al menos 8 caracteres.');return;}
    if(!confirm('¿Confirmas cerrar y cancelar la cotización? El motivo quedará registrado.'))return;
    try{await closeQuote('cancelada',trimmed);}catch(e){notice('No fue posible cancelar: '+e.message)}
   };
   actions.append(paid,cancelled);card.append(actions);
  }
  if(!['pagada','entregada','cancelada'].includes(q.status)){
   const row=document.createElement('div');row.style.cssText='display:flex;gap:8px;flex-wrap:wrap;margin-top:12px';
   const select=document.createElement('select');const empty=document.createElement('option');empty.textContent='Reasignar a…';empty.value='';select.append(empty);
   for(const p of people.filter(x=>x.active && x.uid!==q.seller_uid)){const o=document.createElement('option');o.value=p.code;o.textContent=p.name+' · '+p.branch;select.append(o)}
   const move=document.createElement('button');move.className='quiet';move.textContent='Transferir';
   move.onclick=async()=>{
    const selected=people.find(x=>x.code===select.value);
    if(!selected){notice('Elige un vendedor activo.');return}
    if(!confirm('¿Transferir '+q.code+' a '+selected.name+'?'))return;
    try{
     await updateDoc(doc(db,'sparkQuotes',q.code),{
      seller_uid:selected.uid,seller_code:selected.code,branch:selected.branch,updated_at:serverTimestamp()
     });
     notice('Cotización transferida.');await listQuotes();
    }catch(e){notice('No se pudo transferir: '+e.message)}
   };
   row.append(select,move);card.append(row);
  }
  area.append(card);
 }
}
el('refresh-quotes').onclick=()=>listQuotes().catch(e=>notice(e.message));
el('quote-followup-filter').onchange=()=>listQuotes(Boolean(liveInbox&&Object.values(liveInbox).every(Boolean))).catch(e=>notice(e.message));