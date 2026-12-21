// Bandeja de novedades POLADENT. Visible mientras se abre el catálogo.
// No pide permisos push ni afirma enviar avisos fuera de la app.
import {initializeApp,getApps,getApp} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js';
import {getFirestore,doc,getDoc} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js';
const app=getApps().some(x=>x.name==='poladent-news')?getApp('poladent-news'):
 initializeApp(window.CATALOGO_FIREBASE,'poladent-news');
const db=getFirestore(app);
const trigger=document.getElementById('catalog-news-trigger');
const dialog=document.getElementById('catalog-news-dialog');
const entries=document.getElementById('catalog-news-entries');
const count=document.getElementById('catalog-news-count');
const status=document.getElementById('catalog-news-status');
const key='poladent-news-seen-v1';
let notices=[];
function productLink(item){
 const url=new URL('./',location.href);
 url.searchParams.set('catalogo','1');
 url.searchParams.set('marca',item.brand);
 url.hash='producto='+encodeURIComponent(item.id);
 return url.href;
}
function render(){
 entries.replaceChildren();
 const seen=localStorage.getItem(key)||'';
 const newCount=notices.filter(x=>x.created_at>seen).length;
 count.hidden=newCount===0;
 count.textContent=String(newCount);
 if(!notices.length){
  const p=document.createElement('p');
  p.textContent='Todavía no hay productos anunciados.';
  entries.append(p);return;
 }
 for(const notice of notices){
  const link=document.createElement('a');
  link.className='catalog-news-item';link.href=productLink(notice);
  if(/^https:\/\//.test(notice.image_url||'')){
   const img=document.createElement('img');img.src=notice.image_url;img.alt='';
   img.loading='lazy';link.append(img);
  }
  const wrap=document.createElement('span');
  const strong=document.createElement('strong');strong.textContent=notice.title;
  const small=document.createElement('small');small.textContent=notice.brand+' · Nuevo en POLADENT';
  wrap.append(strong,small);link.append(wrap);entries.append(link);
 }
}
async function load(){
 if(!window.CATALOGO_FIREBASE?.projectId)return;
 try{
  const snap=await getDoc(doc(db,'catalogPublic','_catalog_contacts'));
  const data=snap.exists()?snap.data()?.new_product_notices:[];
  notices=(Array.isArray(data)?data:[]).filter(x=>
   x&&/^[A-Za-z0-9_-]{1,140}$/.test(String(x.id||''))&&
   typeof x.title==='string'&&typeof x.brand==='string'&&typeof x.created_at==='string'
  ).slice(0,20);
  render();status.textContent='Avisos publicados en el catálogo. No son mensajes push al teléfono.';
 }catch(error){
  console.warn('Novedades de POLADENT no disponibles:',error.message);
  status.textContent='No pudimos actualizar las novedades. Vuelve a intentarlo.';
 }
}
trigger.addEventListener('click',()=>{
 dialog.showModal();
 if(notices[0]?.created_at){
  localStorage.setItem(key,notices[0].created_at);
  render();
 }
 load();
});
document.getElementById('catalog-news-close').onclick=()=>dialog.close();
load();
setInterval(()=>{if(!document.hidden)load()},10*60*1000);
