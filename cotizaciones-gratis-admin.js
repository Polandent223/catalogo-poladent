import {initializeApp,deleteApp} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js';
import {getAuth,createUserWithEmailAndPassword,signInWithEmailAndPassword,signOut,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js';
import {getFirestore,doc,getDoc,getDocs,collection,writeBatch,updateDoc,serverTimestamp} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js';
import {privateCode,codePattern,safeString,sellerLoginEmail} from './spark-quote-core.js';
const app=initializeApp(window.CATALOGO_FIREBASE),auth=getAuth(app),db=getFirestore(app);
const el=id=>document.getElementById(id),notice=x=>el('feedback').textContent=x;
let people=[];
el('generate-pin').onclick=()=>{
 const chars='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
 const bytes=new Uint8Array(18);crypto.getRandomValues(bytes);
 el('seller-pin').value=[...bytes].map(x=>chars[x%chars.length]).join('');
 notice('PIN seguro generado. Cópialo y entrégalo al vendedor por un medio privado antes de guardar.');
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
 el('panel').hidden=true;el('login-panel').hidden=!user;
 if(!user)return;
 try{await adminOnly(user);el('login-panel').hidden=true;el('panel').hidden=false;await listSellers();await listQuotes();}
 catch(e){notice(e.message);el('panel').hidden=true;el('login-panel').hidden=false;}
});
el('login-form').onsubmit=async event=>{
 event.preventDefault();try{await signInWithEmailAndPassword(auth,el('email').value.trim(),el('password').value);el('password').value='';}catch(e){notice('No pudimos iniciar sesión: '+e.message)}
};
el('logout').onclick=()=>signOut(auth);
async function listSellers(){
 await adminOnly(auth.currentUser);
 const records=await getDocs(collection(db,'sparkQuoteCodes'));
 people=[];
 for(const d of records.docs){
  const a=d.data(),p=await getDoc(doc(db,'sparkQuoteSellers',a.uid));
  people.push({code:d.id,uid:a.uid,name:p.data()?.name||d.id,branch:p.data()?.branch||a.branch,active:p.data()?.active===true});
 }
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
  if(pin&&(pin.length<10||pin.length>64||!/[A-Za-z]/.test(pin)||!/\d/.test(pin)))
   throw Error('El PIN debe tener de 10 a 64 caracteres e incluir letras y números.');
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
async function listQuotes(){
 await adminOnly(auth.currentUser);
 const docs=await getDocs(collection(db,'sparkQuotes'));
 const quotes=docs.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(b.updated_at?.seconds||0)-(a.updated_at?.seconds||0)).slice(0,100);
 const area=el('quotes');area.replaceChildren();
 if(!quotes.length){area.append(textNode('p','Todavía no hay cotizaciones guardadas en modo gratuito.'));return;}
 for(const q of quotes){
  const card=document.createElement('div');card.className='product';
  card.append(textNode('strong',q.code+' · '+q.branch));
  card.append(textNode('p','Vendedor: '+q.seller_code+' · Estado: '+q.status+' · Revisión: '+q.revision));
  card.append(textNode('small','Los importes definitivos se verifican por WhatsApp.'));
  if(q.revision>0 && !['pagada','entregada','cancelada'].includes(q.status)){
   const paid=document.createElement('button');paid.textContent='Confirmar pago verificado';
   paid.onclick=async()=>{
    if(!confirm('Confirma únicamente después de verificar que el dinero fue recibido por Poladent.'))return;
    try{await updateDoc(doc(db,'sparkQuotes',q.code),{status:'pagada',updated_at:serverTimestamp()});notice('Pago registrado.');await listQuotes();}
    catch(e){notice('No se pudo cambiar el estado: '+e.message)}
   };
   card.append(paid);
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