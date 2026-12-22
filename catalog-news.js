// Bandeja de novedades POLADENT. Visible mientras se abre el catálogo.
// No pide permisos push ni afirma enviar avisos fuera de la app.
import {validGeneralNotice} from './catalog-general-notices.js';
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
  p.textContent='Todavía no hay novedades anunciadas.';
  entries.append(p);return;
 }
 for(const notice of notices){
  if(notice.kind==='general'){
   const article=document.createElement('article');
   article.className='catalog-news-item catalog-news-general';
   const wrap=document.createElement('span');
   const small=document.createElement('small');small.textContent='Comunicado de POLADENT';
   const strong=document.createElement('strong');strong.textContent=notice.title;
   const body=document.createElement('p');body.textContent=notice.body;
   wrap.append(small,strong,body);article.append(wrap);entries.append(article);
   continue;
  }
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
  const data=snap.exists()?snap.data():{};
  const products=(Array.isArray(data.new_product_notices)?data.new_product_notices:[]).filter(x=>
   x&&/^[A-Za-z0-9_-]{1,140}$/.test(String(x.id||''))&&
   typeof x.title==='string'&&typeof x.brand==='string'&&typeof x.created_at==='string'&&Number.isFinite(Date.parse(x.created_at))
  ).slice(0,20).map(x=>({...x,kind:'product'}));
  const general=(Array.isArray(data.general_notices)?data.general_notices:[]).filter(validGeneralNotice).slice(0,20);
  notices=[...products,...general].sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at));
  if(dialog.open&&notices[0]?.created_at)localStorage.setItem(key,notices[0].created_at);
  render();status.textContent='Avisos publicados en el catálogo.';
 }catch(error){
  console.warn('Novedades de POLADENT no disponibles:',error.message);
  status.textContent='No pudimos actualizar las novedades. Vuelve a intentarlo.';
 }
}
function openNews(){
 if(!dialog.open)dialog.showModal();
 if(notices[0]?.created_at){
  localStorage.setItem(key,notices[0].created_at);
  render();
 }
 load();
}
trigger.addEventListener('click',openNews);
document.getElementById('catalog-news-close').onclick=()=>dialog.close();
if(new URL(location.href).searchParams.get('novedades')==='1')openNews();else load();
setInterval(()=>{if(!document.hidden)load()},10*60*1000);
