import {initializeApp} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js';
import {getAuth,signInWithEmailAndPassword,signOut,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js';
import {getFunctions,httpsCallable} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';
const app=initializeApp(window.CATALOGO_FIREBASE),auth=getAuth(app),fx=getFunctions(app,'us-central1');
const call=async(name,data)=>(await httpsCallable(fx,name)(data)).data;
const el=id=>document.getElementById(id);
const feedback=text=>el('feedback').textContent=text;
onAuthStateChanged(auth,user=>{el('admin-login').hidden=!!user;el('admin-panel').hidden=!user;if(user){refresh().catch(e=>feedback(e.message));refreshSellers().catch(e=>feedback(e.message));}});
el('admin-login-form').onsubmit=async e=>{e.preventDefault();try{await signInWithEmailAndPassword(auth,el('admin-email').value,el('admin-password').value);el('admin-password').value='';feedback('Sesión iniciada.');}catch(ex){feedback('No se pudo iniciar sesión. '+ex.message)}};
el('admin-logout').onclick=()=>signOut(auth);
el('seller-form').onsubmit=async e=>{e.preventDefault();try{
 const o=await call('quoteSellerSetup',{name:el('setup-name').value.trim(),code:el('setup-code').value.toUpperCase().trim(),branch:el('setup-branch').value,pin:el('setup-pin').value,active:el('setup-active').checked});
 el('setup-pin').value='';feedback('Vendedor '+o.name+' ('+o.code+') guardado en '+o.branch+'.');await refreshSellers();
}catch(ex){feedback(ex.message)}};
async function refresh(){
 const response=await call('quoteAdminOverview',{});
 el('overview-body').replaceChildren();
 for(const q of response.quotes){
  const tr=document.createElement('tr');
  [q.code,q.branch,q.seller_code,q.status,q.total_usd===null?'Por confirmar':'$'+Number(q.total_usd).toFixed(2)].forEach(s=>{const td=document.createElement('td');td.textContent=s;td.style.padding='8px';tr.append(td)});
  if(q.revision>0&&q.status!=='pagada'&&q.status!=='entregada'){
   const td=document.createElement('td'),btn=document.createElement('button');btn.textContent='Pago verificado';btn.onclick=async()=>{
    if(!confirm('¿Verificaste realmente este pago en Poladent?'))return;
    try{await call('quoteAdminStatus',{code:q.code,status:'pagada'});feedback('Pago verificado y registrado.');await refresh();}
    catch(ex){feedback(ex.message)}
   };td.append(btn);tr.append(td);
  }
  el('overview-body').append(tr);
 }
}
el('refresh-quotes').onclick=()=>refresh().catch(e=>feedback(e.message));
async function refreshSellers(){
 const response=await call('quoteAdminSellers',{});
 const list=el('seller-list');list.replaceChildren();
 if(!response.sellers.length){
  const empty=document.createElement('p');empty.textContent='Todavía no hay vendedores registrados.';list.append(empty);return;
 }
 for(const seller of response.sellers){
  const row=document.createElement('div');row.style.cssText='padding:13px;border:1px solid #d9e5ef;border-radius:12px;display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap';
  const info=document.createElement('div');
  const heading=document.createElement('strong');heading.textContent=seller.name+' · '+seller.code;
  const details=document.createElement('p');details.textContent=seller.branch+' · '+(seller.active?'Activo':'Inactivo');details.style.margin='5px 0';
  info.append(heading,details);
  const edit=document.createElement('button');edit.className='quiet';edit.textContent='Editar / Cambiar PIN';
  edit.onclick=()=>{
   el('setup-name').value=seller.name;el('setup-code').value=seller.code;
   el('setup-branch').value=seller.branch;el('setup-active').checked=seller.active;
   el('setup-pin').value='';el('setup-name').focus();
   document.getElementById('seller-form').scrollIntoView({behavior:'smooth',block:'start'});
   feedback('Editando '+seller.code+'. Deja el PIN vacío para conservarlo; escribe uno nuevo para reemplazarlo.');
  };
  row.append(info,edit);list.append(row);
 }
}
el('refresh-sellers').onclick=()=>refreshSellers().catch(e=>feedback(e.message));
