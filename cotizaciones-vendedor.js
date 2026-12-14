import {parseSummaryFragment} from './quote-cart.js';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js';
import {getFunctions,httpsCallable} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';
const app=initializeApp(window.CATALOGO_FIREBASE);
const functions=getFunctions(app,'us-central1');
const call=async(name,data)=>(await httpsCallable(functions,name)(data)).data;
const el=id=>document.getElementById(id);
const feedback=(msg,success=false)=>{el('feedback').textContent=msg;el('feedback').className=success?'success':'';};
const money=value=>value===null||value===undefined?'Por confirmar':
 new Intl.NumberFormat('es-VE',{style:'currency',currency:'USD'}).format(value);
const ves=value=>value===null||value===undefined?'Pendiente de tasa':
 'Bs '+new Intl.NumberFormat('es-VE',{minimumFractionDigits:2,maximumFractionDigits:2}).format(value);
const params=new URLSearchParams(location.hash.slice(1));
let code=params.get('ref')||'';
if(!/^POL-[0-9]{8}-[A-F0-9]{8}$/.test(code)){
 const day=new Date().toISOString().slice(0,10).replace(/-/g,'');
 const bytes=new Uint8Array(4);crypto.getRandomValues(bytes);
 code='POL-'+day+'-'+[...bytes].map(x=>x.toString(16).padStart(2,'0')).join('').toUpperCase();
 // Original order remains in the fragment; reference is added without personal data.
 params.set('ref',code);location.replace('#'+params.toString());
}
const lines=parseSummaryFragment(location.hash);
if(!lines.length){feedback('Este enlace no contiene un pedido válido. Ábrelo desde la solicitud del cliente.');el('login-form').querySelector('button').disabled=true;}
let token='',seller='',branch='',quote=null,phone='',shareURL='';
function setView(){
 el('login-screen').hidden=!!quote;el('edit-screen').hidden=!quote;
 if(quote)render();
}
function render(){
 el('seller-identity').textContent=seller+' · '+branch;
 el('quote-code').textContent=quote.code;
 el('quote-branch').textContent='Sede '+branch;
 el('quote-version').textContent='Revisión '+quote.revision;
 el('customer-phone').value=phone;
 el('seller-note').value=quote.note||'';
 el('product-list').replaceChildren();
 quote.items.forEach(item=>{
  const box=document.createElement('section');box.className='product';
  const title=document.createElement('h2');title.textContent=item.name;
  const details=document.createElement('small');
  details.textContent=item.brand+' · Solicitadas: '+item.requested+' · '+(item.unit_usd===null?'Precio por confirmar':money(item.unit_usd)+' c/u');
  const row=document.createElement('div');row.className='controls';
  const label=document.createElement('span');label.textContent='Confirmadas en tienda';
  const controls=document.createElement('div');controls.className='quantity';
  const minus=document.createElement('button');minus.type='button';minus.textContent='−';minus.setAttribute('aria-label','Quitar una unidad');
  const count=document.createElement('strong');count.textContent=String(item.confirmed);
  const plus=document.createElement('button');plus.type='button';plus.textContent='+';plus.setAttribute('aria-label','Confirmar una unidad adicional');
  function adjust(delta){
   item.confirmed=Math.max(0,Math.min(item.requested,item.confirmed+delta));
   count.textContent=String(item.confirmed);
   updateTotals();el('send-panel').hidden=true;
  }
  minus.onclick=()=>adjust(-1);plus.onclick=()=>adjust(1);
  controls.append(minus,count,plus);row.append(label,controls);
  box.append(title,details,row);el('product-list').append(box);
 });
 updateTotals();
 el('send-panel').hidden=true;
}
function updateTotals(){
 const priced=quote.items.filter(item=>item.confirmed>0);
 const total=priced.every(item=>item.unit_usd!==null)
  ?priced.reduce((n,item)=>n+Math.round(item.unit_usd*100)*item.confirmed,0)/100:null;
 el('total-usd').textContent=money(total);
 el('total-ves').textContent=quote.rate&&total!==null?ves(Math.round(total*100*quote.rate)/100):'Se verifica al guardar';
}
const busy=(button,on)=>{button.disabled=on;button.dataset.original??=button.textContent;button.textContent=on?'Procesando…':button.dataset.original;};
el('login-form').addEventListener('submit',async event=>{
 event.preventDefault();const button=event.submitter;busy(button,true);feedback('');
 try{
  const data=await call('quoteSellerLogin',{code:el('seller-code').value.trim().toUpperCase(),pin:el('seller-pin').value});
  token=data.token;seller=data.code;branch=data.branch;el('seller-pin').value='';
  const opened=await call('quoteSellerOpen',{token,code,items:lines});
  quote=opened.quote;phone=opened.phone||'';setView();
 }catch(e){feedback(e.message||'No pudimos abrir el pedido. Comprueba tu código y PIN.');}finally{busy(button,false)}
});
el('logout-button').onclick=()=>{token='';quote=null;phone='';shareURL='';setView();feedback('Sesión cerrada.',true);};
el('save-form').addEventListener('submit',async event=>{
 event.preventDefault();if(!quote)return;
 const button=event.submitter;busy(button,true);feedback('');
 try{
  const confirmed=quote.items.map(item=>({id:item.id,confirmed:item.confirmed}));
  const result=await call('quoteSellerSave',{token,code,revision:quote.revision,items:confirmed,
   phone:el('customer-phone').value,note:el('seller-note').value});
  quote=result.quote;phone=result.phone;
  const url=new URL('cotizacion-revisada.html',location.href);
  url.hash='ref='+encodeURIComponent(code)+'&t='+encodeURIComponent(result.share_token);
  shareURL=url.href;
  const message='Hola, te saluda POLADENT Casa Dental, sede '+branch+'. Revisamos tu solicitud '+code+
   ' y confirmamos las cantidades disponibles. Consulta aquí tu cotización revisada: '+shareURL+
   '\nLos precios y la disponibilidad están sujetos a confirmación hasta concretar el pedido.';
  const whatsapp='https://wa.me/'+phone+'?text='+encodeURIComponent(message);
  el('send-whatsapp').href=whatsapp;
  el('public-preview').href=shareURL;
  el('quote-status').value='revisada';
  el('quote-version').textContent='Revisión '+quote.revision;
  el('send-panel').hidden=false;
  feedback('Revisión guardada. Ahora puedes enviarla al cliente por WhatsApp.',true);
 }catch(e){feedback(e.message||'No se pudo guardar. Comprueba tu conexión.');}finally{busy(button,false)}
});
el('copy-review').onclick=async()=>{
 try{await navigator.clipboard.writeText(shareURL);feedback('Enlace copiado.',true)}
 catch{feedback('No se pudo copiar; abre la vista revisada y copia su dirección.')}
};
el('update-status').onclick=async()=>{
 try{const out=await call('quoteSellerStatus',{token,code,status:el('quote-status').value});
  feedback('Estado registrado: '+out.status,true);}
 catch(e){feedback(e.message||'No se pudo actualizar el estado.');}
};
