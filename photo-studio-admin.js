import {configured,adminCheck,restoreSession,login,logout,listAdminOverview,uploadImage,getPhotoTemplate,savePhotoTemplate,savePreparedProductPhoto} from './firebase-client.js?v=20270102-fotos1';
import {DEFAULT_LAYOUT,prepareBackground,prepareTransparent,composePhoto,imageFile} from './photo-studio-render.js?v=20270102-fotos1';
const $=s=>document.querySelector(s);
const message=(s,error=false)=>{$('#photo-message').textContent=s;$('#photo-message').className=error?'sync-error':'';};
const batchMessage=s=>$('#photo-batch-status').textContent=s;
const productLabel=p=>p.name+' · '+p.brand+(p.axiloop_barcode?' · '+p.axiloop_barcode:'');
let products=[],template=null,background=null,pendingBackground=null,pendingURL='',current=null,foreground=null,cutoutRef=null,busy=false,rows=[],limit=30,batchCurrent=null,taskToken=0;
const layout=()=>({scale:Number($('#photo-scale').value)/100,anchor:Number($('#photo-anchor').value)/100});
const validURL=v=>typeof v==='string'&&/^https:\/\//.test(v);
const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;};
function updateControls(){
 $('#photo-save-background').disabled=busy||!pendingBackground;
 $('#photo-cancel-background').disabled=busy||!pendingBackground;
 $('#photo-save').disabled=busy||!current||!foreground||!template||!background||!!pendingBackground;
 $('#photo-load-saved').disabled=busy||!validURL(current?.photo_cutout_url);
 $('#photo-use-current').disabled=busy||!validURL(current?.image_url);
 $('#photo-original').disabled=busy||!current||!Object.hasOwn(current,'photo_original_url')||current.image_url===current.photo_original_url;
 $('#photo-batch-analyze').disabled=busy||!$('#photo-batch-files').files.length;
 $('#photo-batch-apply').disabled=busy||!!pendingBackground||!$('#photo-batch-confirm').checked||!rows.some(r=>r.selected&&r.reviewed&&r.product);
}
function lock(value){
 busy=value;
 for(const e of document.querySelectorAll('#photo-workspace button,#photo-workspace input,#photo-workspace select')){
  if(value){e.dataset.disabledBefore=String(e.disabled);e.disabled=true;}
  else{e.disabled=e.dataset.disabledBefore==='true';delete e.dataset.disabledBefore;}
 }
 if(!value)updateControls();
}
function resetBatchApproval(){
 $('#photo-batch-confirm').checked=false;
 for(const r of rows){r.reviewed=false;r.selected=false;}
 renderBatch();
}
function updateProductList(keep=current?.id||''){
 const q=$('#photo-search').value.toLowerCase().trim(),filter=$('#photo-filter').value;
 const matched=products.filter(p=>(!q||[p.name,p.brand,p.axiloop_barcode,p.source_key,p.id].join(' ').toLowerCase().includes(q))&&
  (filter==='all'||filter==='missing'&&!p.image_url||filter==='prepared'&&p.photo_cutout_url||filter==='restore'&&Object.hasOwn(p,'photo_original_url')));
 const dropdown=$('#photo-product');dropdown.replaceChildren(new Option('Selecciona un producto ('+matched.length+')',''));
 for(const p of matched)dropdown.add(new Option(productLabel(p),p.id));
 if(keep&&matched.some(p=>p.id===keep))dropdown.value=keep;
}
function selectProduct(p){
 taskToken++;current=p||null;foreground=null;cutoutRef=null;batchCurrent=null;
 $('#photo-detail').hidden=!current;$('#photo-cutout').value='';
 if(current){
  const img=$('#photo-current');
  if(validURL(p.image_url))img.src=p.image_url;else img.removeAttribute('src');
  $('#photo-detail-status').textContent=Object.hasOwn(p,'photo_original_url')?'Fotografía original respaldada'+(p.photo_cutout_url?' · recorte preparado':''):(p.image_url?'La foto actual se respaldará al sustituirla.':'Ficha sin fotografía.');
  const l=p.photo_layout||DEFAULT_LAYOUT;$('#photo-scale').value=Math.round(l.scale*100);$('#photo-anchor').value=Math.round(l.anchor*100);
  $('#photo-product').value=p.id;
 }
 drawPreview();updateControls();
}
function drawPreview(){
 $('#photo-scale-label').textContent=$('#photo-scale').value+'%';$('#photo-anchor-label').textContent=$('#photo-anchor').value+'%';
 const canvas=$('#photo-preview'),ctx=canvas.getContext('2d');
 if(background&&foreground)composePhoto(canvas,background,foreground,layout());
 else if(background){ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(background,0,0,canvas.width,canvas.height);}
 else ctx.clearRect(0,0,canvas.width,canvas.height);
}
async function loadTemplate(){
 template=await getPhotoTemplate();const b=await prepareBackground(template.url);
 background?.close();background=b;
 $('#photo-background').src=template.url;$('#photo-template-status').textContent=template.revision==='poladent-original-20270102'?'Fondo original aprobado de Poladent':'Fondo personalizado guardado';
 drawPreview();
}
async function openWorkspace(){
 await adminCheck();lock(true);
 try{
  const data=await listAdminOverview();products=data.products;
  await loadTemplate();
  $('#photo-login').hidden=true;$('#photo-workspace').hidden=false;updateProductList();
  message('Selecciona un producto para preparar su fotografía.');
 }finally{lock(false);}
}
async function releaseLocalBackground(){
 pendingBackground=null;
 if(pendingURL){URL.revokeObjectURL(pendingURL);pendingURL='';}
 $('#photo-background-file').value='';
 await loadTemplate();resetBatchApproval();drawPreview();updateControls();
}
$('#photo-login').onsubmit=async e=>{e.preventDefault();e.submitter.disabled=true;try{await login($('#photo-email').value.trim(),$('#photo-password').value);$('#photo-password').value='';await openWorkspace();}catch(err){message(err.message,true);}finally{e.submitter.disabled=false;}};
$('#photo-logout').onclick=async()=>{await logout();location.reload();};
$('#photo-search').oninput=()=>{updateProductList();if(!$('#photo-product').value)selectProduct(null);};$('#photo-filter').onchange=()=>{updateProductList();if(!$('#photo-product').value)selectProduct(null);};
$('#photo-product').onchange=()=>selectProduct(products.find(p=>p.id===$('#photo-product').value));
$('#photo-background-file').onchange=async()=>{
 if(busy)return;
 const file=$('#photo-background-file').files[0];if(!file)return;
 lock(true);
 try{
  const b=await prepareBackground(file);background?.close();background=b;pendingBackground=file;
  if(pendingURL)URL.revokeObjectURL(pendingURL);pendingURL=URL.createObjectURL(file);
  $('#photo-background').src=pendingURL;$('#photo-template-status').textContent='Vista previa · aún no guardado';
  resetBatchApproval();drawPreview();message('Revisa el nuevo fondo y guárdalo si te gusta. Las fichas no han cambiado.');
 }catch(e){message(e.message,true);}
 finally{lock(false);}
};
$('#photo-cancel-background').onclick=async()=>{if(busy)return;lock(true);try{await releaseLocalBackground();message('Se mantiene el fondo guardado.');}catch(e){message(e.message,true);}finally{lock(false);}};
$('#photo-save-background').onclick=async()=>{
 if(busy||!pendingBackground||!confirm('¿Guardar este fondo como plantilla para las próximas fotos? No cambia las fotos ya publicadas.'))return;
 lock(true);
 try{const saved=await uploadImage(pendingBackground);template=await savePhotoTemplate(saved,template.revision);await releaseLocalBackground();message('Nuevo fondo guardado. Puedes reaplicarlo a recortes aprobados.');}
 catch(e){message(e.message,true);}finally{lock(false);}
};
async function loadForeground(source,ref=null){
 const token=++taskToken;foreground=null;cutoutRef=null;drawPreview();updateControls();
 try{const cut=await prepareTransparent(source);if(token!==taskToken)return;foreground=cut;cutoutRef=ref;drawPreview();message('Recorte listo. Ajusta el tamaño y revisa antes de guardar.');}
 catch(e){if(token!==taskToken)return;foreground=null;cutoutRef=null;drawPreview();message(e.message,true);}
 finally{updateControls();}
}
$('#photo-cutout').onchange=()=>{const f=$('#photo-cutout').files[0];if(f&&current){batchCurrent=null;loadForeground(f);}};
$('#photo-load-saved').onclick=()=>{if(current?.photo_cutout_url){batchCurrent=null;loadForeground(current.photo_cutout_url,{url:current.photo_cutout_url,path:current.photo_cutout_path||null});}};
$('#photo-use-current').onclick=()=>{if(current?.image_url){batchCurrent=null;loadForeground(current.image_url);}};
for(const id of ['#photo-scale','#photo-anchor'])$(id).oninput=()=>{
 drawPreview();
 if(batchCurrent){batchCurrent.layout=layout();batchCurrent.reviewed=!!foreground;$('#photo-batch-confirm').checked=false;renderBatch();}
};
async function saveComposition(p,cut,ref,l){
 const c=document.createElement('canvas');c.width=c.height=1254;
 composePhoto(c,background,cut,l);
 const savedRef=ref||await uploadImage(await imageFile(cut,'recorte-'+p.id));
 const composite=await uploadImage(await imageFile(c,'poladent-'+p.id));
 // El original y los recortes se conservan. Si la escritura falla, no
 // eliminamos archivos a ciegas (la confirmación de una red puede perderse).
 return savePreparedProductPhoto({id:p.id,expectedURL:p.image_url||'',expectedPath:p.image_path||null,composite,cutout:savedRef,revision:template.revision,layout:l});
}
async function refreshProducts(){
 products=(await listAdminOverview()).products;updateProductList();
}
$('#photo-save').onclick=async()=>{
 if(busy||!foreground||!current||pendingBackground||!confirm('¿Guardar la fotografía revisada de «'+current.name+'»? Conservaremos el original.'))return;
 lock(true);const id=current.id;
 try{
  await saveComposition(current,foreground,cutoutRef,layout());
  await refreshProducts();selectProduct(products.find(p=>p.id===id));rows=[];renderBatch();message('Fotografía guardada. La original sigue disponible.');
 }catch(e){message('No se pudo confirmar la fotografía: '+e.message,true);}finally{lock(false);}
};
$('#photo-original').onclick=async()=>{
 if(busy||!current||!confirm('¿Restaurar la foto original de «'+current.name+'»? No se borrará el recorte preparado.'))return;
 lock(true);const id=current.id;
 try{
  await savePreparedProductPhoto({id,expectedURL:current.image_url||'',expectedPath:current.image_path||null,restore:true});
  await refreshProducts();selectProduct(products.find(p=>p.id===id));rows=[];renderBatch();message('Fotografía original restaurada.');
 }catch(e){message(e.message,true);}finally{lock(false);}
};
function makeBatch(){
 const map=new Map();
 for(const p of products)for(const k of new Set([p.id,p.axiloop_barcode,p.source_key].filter(Boolean))){
   if(!map.has(k))map.set(k,[]);map.get(k).push(p);
 }
 const candidates=[...$('#photo-batch-files').files].map(file=>{
  const key=file.name.replace(/\.(png|webp)$/i,'');
  const matches=map.get(key)||[];
  return {name:file.name,source:file,product:matches.length===1?matches[0]:null,reason:matches.length>1?'Código ambiguo':matches.length?'':'No coincide con una ficha',layout:{...DEFAULT_LAYOUT},reviewed:false,selected:false};
 });
 const counts=new Map();for(const r of candidates)if(r.product)counts.set(r.product.id,(counts.get(r.product.id)||0)+1);
 for(const r of candidates)if(r.product&&counts.get(r.product.id)>1){r.product=null;r.reason='Varios archivos para el mismo producto';}
 return candidates;
}
$('#photo-batch-files').onchange=()=>{rows=[];renderBatch();updateControls();};
$('#photo-batch-analyze').onclick=()=>{rows=makeBatch();limit=30;renderBatch();message('Abre las vistas previas de las fichas coincidentes; aún no se guardó ningún cambio.');};
$('#photo-batch-reapply').onclick=()=>{
 rows=products.filter(p=>validURL(p.photo_cutout_url)).map(p=>({name:productLabel(p),product:p,source:p.photo_cutout_url,ref:{url:p.photo_cutout_url,path:p.photo_cutout_path||null},layout:p.photo_layout||{...DEFAULT_LAYOUT},reason:'',reviewed:false,selected:false}));
 limit=30;renderBatch();message('Revisa los recortes guardados con el fondo actual. No se ha publicado nada.');
};
async function previewBatch(row){
 if(busy||!row.product)return;
 selectProduct(row.product);batchCurrent=row;
 $('#photo-scale').value=Math.round(row.layout.scale*100);$('#photo-anchor').value=Math.round(row.layout.anchor*100);
 lock(true);
 try{
  foreground=await prepareTransparent(row.source);cutoutRef=row.ref||null;drawPreview();row.reviewed=true;row.selected=true;
  $('#photo-batch-confirm').checked=false;$('#photo-detail').scrollIntoView({behavior:'smooth',block:'start'});
  message('Vista previa de «'+row.product.name+'». Puedes ajustar la posición antes de aplicar el lote.');
 }catch(e){row.reason=e.message;row.reviewed=false;row.selected=false;message(e.message,true);}
 finally{lock(false);renderBatch();}
}
function renderBatch(){
 $('#photo-batch-area').hidden=!rows.length;
 const matched=rows.filter(r=>r.product).length,reviewed=rows.filter(r=>r.reviewed).length,checked=rows.filter(r=>r.selected&&r.reviewed).length;
 batchMessage(rows.length?rows.length+' archivos/fichas · '+matched+' coincidentes · '+reviewed+' vistas previas · '+checked+' seleccionadas.':'Ningún lote preparado.');
 const list=$('#photo-batch-list');list.replaceChildren();
 for(const row of rows.slice(0,limit)){
  const article=el('div',undefined,'photo-batch-row'),check=document.createElement('input');
  check.type='checkbox';check.checked=row.selected;check.disabled=busy||!row.reviewed||!row.product;check.setAttribute('aria-label','Seleccionar '+row.name);
  check.onchange=()=>{row.selected=check.checked;$('#photo-batch-confirm').checked=false;renderBatch();};
  const info=el('div');info.append(el('strong',row.product?productLabel(row.product):row.name),el('p',row.reason||(row.reviewed?'Vista previa lista':'Pendiente de revisar')));
  const button=el('button','Vista previa');button.type='button';button.disabled=busy||!row.product;button.onclick=()=>previewBatch(row);
  article.append(check,info,button);list.append(article);
 }
 $('#photo-batch-more').hidden=rows.length<=limit;updateControls();
}
$('#photo-batch-more').onclick=()=>{limit+=30;renderBatch();};
$('#photo-batch-select').onclick=()=>{for(const r of rows)r.selected=r.reviewed&&!!r.product;$('#photo-batch-confirm').checked=false;renderBatch();};
$('#photo-batch-clear').onclick=()=>{for(const r of rows)r.selected=false;$('#photo-batch-confirm').checked=false;renderBatch();};
$('#photo-batch-confirm').onchange=updateControls;
$('#photo-batch-apply').onclick=async()=>{
 if(busy||pendingBackground||!$('#photo-batch-confirm').checked)return;
 const chosen=rows.filter(r=>r.selected&&r.reviewed&&r.product);
 if(!chosen.length||!confirm('¿Guardar '+chosen.length+' fotografías revisadas? Se conservarán los originales.'))return;
 lock(true);let done=0;
 try{
  for(const row of chosen){
   batchMessage('Guardando '+(done+1)+' de '+chosen.length+' · '+row.product.name);
   const cut=await prepareTransparent(row.source);
   await saveComposition(row.product,cut,row.ref||null,row.layout);
   row.selected=false;row.reviewed=false;row.reason='Guardada';done++;
  }
  await refreshProducts();selectProduct(null);message('Lote guardado: '+done+' fotografías. Los originales se conservan.');
 }catch(e){
  message('Lote detenido: '+done+' de '+chosen.length+' fotos guardadas. '+e.message,true);
  try{await refreshProducts();const byId=new Map(products.map(p=>[p.id,p]));for(const row of rows){if(row.product){row.product=byId.get(row.product.id)||null;row.selected=false;row.reviewed=false;}}selectProduct(null);}catch{}
 }
 finally{$('#photo-batch-confirm').checked=false;lock(false);renderBatch();}
};
if(!configured){$('#photo-login').hidden=true;message('Firebase no está configurado.',true);}
else restoreSession().then(ok=>{if(ok)return openWorkspace();}).catch(e=>message(e.message,true));
