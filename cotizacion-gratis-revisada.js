import {initializeApp} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js';
import {getFirestore,doc,getDoc} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js';
const app=initializeApp(window.CATALOGO_FIREBASE,'spark-public-quote'),db=getFirestore(app);
const params=new URLSearchParams(location.hash.slice(1));
const feedback=document.getElementById('feedback');
function put(message){feedback.textContent=message}
const reference=params.get('ref')||'';
document.getElementById('reference').textContent=/^POL-[0-9]{8}-[A-F0-9]{8}$/.test(reference)?'Referencia '+reference:'Resumen sin referencia';
async function main(){
 const input=params.get('pedido')||'';
 if(!input||input.length>1650)throw Error('El enlace de revisión está incompleto.');
 const entries=input.split(',');
 if(entries.length>20)throw Error('El resumen excede el máximo de productos.');
 const seen=new Set(),items=[];
 for(const part of entries){
  const match=/^([A-Za-z0-9_-]{1,140})=(0|[1-9][0-9]{0,3})$/.exec(part);
  if(!match||seen.has(match[1]))throw Error('El resumen contiene un producto inválido.');
  seen.add(match[1]);items.push({id:match[1],quantity:Number(match[2])});
 }
 const container=document.getElementById('items');
 for(const line of items){
  const snapshot=await getDoc(doc(db,'catalogPublic',line.id));
  const data=snapshot.exists()?snapshot.data():null;
  const section=document.createElement('div');section.className='product';
  const h=document.createElement('h2');h.textContent=data?.status==='available'||data?.status==='sold_out'?data.name:'Producto retirado o no disponible';
  const quantity=document.createElement('p');quantity.textContent=line.quantity?'Cantidad informada: '+line.quantity:'Sin disponibilidad confirmada';
  section.append(h,quantity);container.append(section);
 }
 const note=(params.get('nota')||'').slice(0,200);
 document.getElementById('note').textContent=note?'Observación informativa: '+note:'';
 put('Confirma este resumen directamente con POLADENT por WhatsApp. Los enlaces compartidos no son documentos firmados ni comprobantes de pago.');
}
main().catch(e=>put(e.message));