import {initializeApp} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js';
import {getFunctions,httpsCallable} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';
const $=id=>document.getElementById(id);
const qs=new URLSearchParams(location.hash.slice(1));
const usd=x=>x===null||x===undefined?'Por confirmar':new Intl.NumberFormat('es-VE',{style:'currency',currency:'USD'}).format(x);
const ves=x=>x===null||x===undefined?'Por confirmar':'Bs '+new Intl.NumberFormat('es-VE',{minimumFractionDigits:2,maximumFractionDigits:2}).format(x);
async function load(){
 try{
  const app=initializeApp(window.CATALOGO_FIREBASE);
  const call=httpsCallable(getFunctions(app,'us-central1'),'quotePublicView');
  const response=await call({code:qs.get('ref'),share_token:qs.get('t')});
  const q=response.data.quote;
  $('reference').textContent='Cotización '+q.code+' · Revisión '+q.revision;
  $('meta').textContent='POLADENT '+q.branch+' · Asesor '+q.seller_code+' · Estado: '+q.status;
  $('rows').replaceChildren();
  for(const item of q.items){
   const tr=document.createElement('tr');
   [item.name+(item.confirmed===0?' (agotado)':item.confirmed<item.requested?' (parcial)':''),
    String(item.confirmed)+' de '+String(item.requested),
    usd(item.subtotal_usd)].forEach(value=>{const td=document.createElement('td');td.textContent=value;tr.append(td)});
   $('rows').append(tr);
  }
  $('usd').textContent=usd(q.total_usd);
  $('ves').textContent=ves(q.total_ves);
  $('rate').textContent=q.rate?'Conversión a tasa referencial BCV: Bs '+q.rate+' por USD · vigencia '+q.rate_date+'. Confirma el importe antes de pagar.':'Tasa BCV pendiente de verificación; consulta el monto en bolívares.';
  $('note').textContent=q.note||'Contacta a POLADENT para confirmar disponibilidad y coordinar tu compra.';
 }catch(e){$('reference').textContent='Enlace no disponible';$('feedback').textContent='Esta cotización no se encontró o fue reemplazada por una revisión nueva. Solicita al vendedor el enlace actualizado.';}
}
load();