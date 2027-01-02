import {configured,adminCheck,restoreSession,login,logout,listAdminOverview,uploadImage,getPhotoTemplate,savePhotoTemplate,savePreparedProductPhoto} from './firebase-client.js?v=20270102-camera1';
import {DEFAULT_LAYOUT,prepareBackground,prepareTransparent,prepareLightBackground,prepareAutomaticPhoto,composePhoto,imageFile} from './photo-studio-render.js?v=20270102-camera1';
import {eligiblePhotoProducts,inspectPhoto} from './photo-audit.js?v=20270102-camera1';
const $=s=>document.querySelector(s);
const message=(s,error=false)=>{$('#photo-message').textContent=s;$('#photo-message').className=error?'sync-error':'';};
const batchMessage=s=>$('#photo-batch-status').textContent=s;
const productLabel=p=>p.name+' · '+p.brand+(p.axiloop_barcode?' · '+p.axiloop_barcode:'');
let products=[],template=null,background=null,pendingBackground=null,pendingURL='',current=null,foreground=null,cutoutRef=null,busy=false,rows=[],limit=30,batchCurrent=null,taskToken=0,newOriginal=null,newPhotoURL="",cameraLoading=false;
const layout=()=>({scale:Number($('#photo-scale').value)/100,anchor:Number($('#photo-anchor').value)/100});
const validURL=v=>typeof v==='string'&&/^https:\/\//.test(v);
const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;};
function updateControls(){
 $('#photo-save-background').disabled=busy||!pendingBackground;
 $('#photo-cancel-background').disabled=busy||!pendingBackground;
 $('#photo-save').disabled=busy||!current||!foreground||!template||!background||!!pendingBackground||cameraLoading||!!newOriginal&&!$('#studio-camera-review').checked;
 $('#photo-load-saved').disabled=busy||!validURL(current?.photo_cutout_url);
 $('#photo-use-current').disabled=busy||!validURL(current?.image_url);
 $('#photo-cut-light').disabled=busy||!validURL(current?.image_url);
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
 if(!value){updateControls();if(auditProducts.length)renderAudit();}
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
function resetStudioCamera(){
 if(newPhotoURL)URL.revokeObjectURL(newPhotoURL);
 newPhotoURL='';newOriginal=null;cameraLoading=false;
 $('#studio-camera').value='';$('#studio-gallery').value='';$('#studio-camera-review').checked=false;
 $('#studio-camera-review-wrap').hidden=true;$('#studio-camera-clear').hidden=true;$('#studio-camera-status').textContent='';
 $('#studio-original-caption').textContent='Fotografía actual';
}
function restoreCurrentImage(){
 const img=$('#photo-current');if(validURL(current?.image_url))img.src=current.image_url;else img.removeAttribute('src');
}
async function pickStudioPhoto(input){
 const file=input.files[0];if(!file||!current||busy)return;
 resetStudioCamera();const token=++taskToken;batchCurrent=null;foreground=null;cutoutRef=null;cameraLoading=true;
 newPhotoURL=URL.createObjectURL(file);$('#photo-current').src=newPhotoURL;$('#studio-original-caption').textContent='Nueva foto original';
 $('#studio-camera-clear').hidden=false;$('#studio-camera-status').textContent='Preparando recorte y fondo Poladent…';drawPreview();updateControls();
 try{
  const p=await prepareAutomaticPhoto(file);if(token!==taskToken)return;
  foreground=p.cutout;newOriginal=p.original;
  // Vista de la foto original decodificada (también en formatos que el navegador pueda leer).
  $('#photo-current').src=p.original.toDataURL('image/jpeg',.92);
  $('#photo-scale').value=Math.round(p.layout.scale*100);$('#photo-anchor').value=Math.round(p.layout.anchor*100);
  $('#studio-camera-review-wrap').hidden=false;drawPreview();
  $('#studio-camera-status').textContent='Vista previa lista. Comprueba bordes, colores y etiquetas antes de guardar.';
 }catch(e){
  if(token!==taskToken)return;
  foreground=null;newOriginal=null;$('#studio-camera-status').textContent='No se generó un recorte seguro. '+e.message;drawPreview();
 }finally{if(token===taskToken){cameraLoading=false;updateControls();}}
}
$('#studio-camera').onchange=()=>pickStudioPhoto($('#studio-camera'));
$('#studio-gallery').onchange=()=>pickStudioPhoto($('#studio-gallery'));
$('#studio-camera-review').onchange=updateControls;
$('#studio-camera-clear').onclick=()=>{taskToken++;resetStudioCamera();foreground=null;cutoutRef=null;restoreCurrentImage();drawPreview();updateControls();};
function selectProduct(p){
 resetStudioCamera();taskToken++;current=p||null;foreground=null;cutoutRef=null;batchCurrent=null;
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
  initializeAudit();message('Selecciona un producto para preparar su fotografía.');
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
async function loadForeground(source,ref=null,light=false){
 resetStudioCamera();restoreCurrentImage();const token=++taskToken;foreground=null;cutoutRef=null;drawPreview();updateControls();
 try{const cut=await (light?prepareLightBackground(source):prepareTransparent(source));if(token!==taskToken)return;foreground=cut;cutoutRef=ref;drawPreview();message(light?'Recorte de fondo blanco listo para revisar. Comprueba que no falte ninguna parte del producto.':'Recorte listo. Ajusta el tamaño y revisa antes de guardar.');}
 catch(e){if(token!==taskToken)return;foreground=null;cutoutRef=null;drawPreview();message(e.message,true);}
 finally{updateControls();}
}
$('#photo-cutout').onchange=()=>{const f=$('#photo-cutout').files[0];if(f&&current){batchCurrent=null;loadForeground(f);}};
$('#photo-load-saved').onclick=()=>{if(current?.photo_cutout_url){batchCurrent=null;loadForeground(current.photo_cutout_url,{url:current.photo_cutout_url,path:current.photo_cutout_path||null});}};
$('#photo-cut-light').onclick=()=>{if(current?.image_url){batchCurrent=null;loadForeground(current.image_url,null,true);}};
$('#photo-use-current').onclick=()=>{if(current?.image_url){batchCurrent=null;loadForeground(current.image_url);}};
for(const id of ['#photo-scale','#photo-anchor'])$(id).oninput=()=>{
 drawPreview();
 if(batchCurrent){batchCurrent.layout=layout();batchCurrent.reviewed=!!foreground;$('#photo-batch-confirm').checked=false;renderBatch();}
};
async function saveComposition(p,cut,ref,l,originalCanvas=null){
 const c=document.createElement('canvas');c.width=c.height=1254;
 composePhoto(c,background,cut,l);
 const original=originalCanvas?await uploadImage(await imageFile(originalCanvas,'foto-original-'+p.id)):null;
 const savedRef=ref||await uploadImage(await imageFile(cut,'recorte-'+p.id));
 const composite=await uploadImage(await imageFile(c,'poladent-'+p.id));
 // El original y los recortes se conservan. Si la escritura falla, no
 // eliminamos archivos a ciegas (la confirmación de una red puede perderse).
 return savePreparedProductPhoto({id:p.id,expectedURL:p.image_url||'',expectedPath:p.image_path||null,composite,cutout:savedRef,revision:template.revision,layout:l,original});
}
async function refreshProducts(){
 products=(await listAdminOverview()).products;updateProductList();initializeAudit();
}
$('#photo-save').onclick=async()=>{
 if(busy||!foreground||!current||pendingBackground||cameraLoading||newOriginal&&!$('#studio-camera-review').checked||!confirm('¿Guardar la fotografía revisada de «'+current.name+'»? Conservaremos el original.'))return;
 lock(true);const id=current.id;
 try{
  await saveComposition(current,foreground,cutoutRef,layout(),newOriginal);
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
  foreground=await (row.mode==='light'?prepareLightBackground(row.source):prepareTransparent(row.source));cutoutRef=row.ref||null;drawPreview();row.reviewed=true;row.selected=true;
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
   const cut=await (row.mode==='light'?prepareLightBackground(row.source):prepareTransparent(row.source));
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
// Las decisiones de esta inspección se conservan solamente en esta sesión local.
const AUDIT_CACHE='poladent-photo-audit-v2';
const auditResults=new Map();
try{const saved=JSON.parse(sessionStorage.getItem(AUDIT_CACHE)||'null');if(saved?.version===2&&Date.now()-saved.time<24*60*60*1000)for(const [key,val] of saved.results||[])if(typeof key==='string'&&['transparent','opaque','error','prepared','missing'].includes(val?.status))auditResults.set(key,val);}catch{}
function persistAudit(){try{sessionStorage.setItem(AUDIT_CACHE,JSON.stringify({version:2,time:Date.now(),results:[...auditResults]}));}catch{}}
let auditProducts=[],auditRunning=false,auditAbort=null,auditLimit=24;
const auditKey=p=>p.id+'|'+(p.image_url||'')+'|'+(p.photo_template_revision||'');
const auditState=p=>auditResults.get(auditKey(p))||{status:'pending'};
const auditLabels={transparent:'Transparente',opaque:'Necesita recorte',missing:'Sin fotografía',error:'No comprobada',prepared:'Preparada',pending:'Pendiente'};
function initializeAudit(){
 auditProducts=eligiblePhotoProducts(products);
 for(const p of auditProducts){
  if(!p.image_url)auditResults.set(auditKey(p),{status:'missing'});
  else if(p.photo_cutout_url&&p.photo_template_revision)auditResults.set(auditKey(p),{status:'prepared'});
 }
 renderAudit();
}
function renderAudit(){
 const counts={transparent:0,opaque:0,missing:0,error:0,prepared:0,pending:0};
 for(const p of auditProducts)counts[auditState(p).status]++;
 const wrap=$('#photo-audit-metrics');wrap.replaceChildren();
 for(const [status,count] of Object.entries(counts)){
  const card=el('div',undefined,'sync-metric');card.append(el('strong',count.toLocaleString('es-VE')),el('span',auditLabels[status]));wrap.append(card);
 }
 $('#photo-audit-status').textContent=(auditProducts.length-counts.pending).toLocaleString('es-VE')+' de '+auditProducts.length.toLocaleString('es-VE')+' fichas clasificadas'+(auditRunning?' · comprobando…':'');
 $('#photo-audit-start').disabled=auditRunning||busy||!counts.pending;
 $('#photo-audit-stop').disabled=!auditRunning;
 $('#photo-audit-transparent').disabled=auditRunning||busy||!counts.transparent;
 $('#photo-audit-light').disabled=auditRunning||busy||!counts.opaque;
 const filter=$('#photo-audit-filter').value,q=$('#photo-audit-search').value.toLowerCase().trim();
 const matched=auditProducts.filter(p=>auditState(p).status===filter&&(!q||productLabel(p).toLowerCase().includes(q)));
 const list=$('#photo-audit-list');list.replaceChildren();
 for(const p of matched.slice(0,auditLimit)){
  const result=auditState(p),row=el('div',undefined,'photo-audit-row'),info=el('div');
  info.append(el('strong',productLabel(p)),el('p',result.reason||auditLabels[result.status]+(result.width?' · '+result.width+' × '+result.height:'')));
  const btn=el('button','Ver ficha');btn.type='button';btn.disabled=busy;
  btn.onclick=()=>{if(busy)return;$('#photo-filter').value='all';$('#photo-search').value=p.axiloop_barcode;updateProductList(p.id);selectProduct(p);$('#photo-detail').scrollIntoView({behavior:'smooth',block:'start'});if(result.status==='transparent')loadForeground(p.image_url);};
  row.append(info,btn);list.append(row);
 }
 if(!matched.length)list.append(el('p','No hay fichas con este resultado.','sync-muted'));
 $('#photo-audit-more').hidden=matched.length<=auditLimit;
}
$('#photo-audit-filter').onchange=()=>{auditLimit=24;renderAudit();};
$('#photo-audit-search').oninput=()=>{auditLimit=24;renderAudit();};
$('#photo-audit-more').onclick=()=>{auditLimit+=24;renderAudit();};
$('#photo-audit-stop').onclick=()=>auditAbort?.abort();
$('#photo-audit-start').onclick=async()=>{
 if(auditRunning||busy)return;
 const queue=auditProducts.filter(p=>auditState(p).status==='pending');
 if(!queue.length)return;
 auditRunning=true;auditAbort=new AbortController();const signal=auditAbort.signal;
 let next=0,completed=0,lastRender=0;
 renderAudit();
 async function worker(){
  while(!signal.aborted&&next<queue.length){
   const p=queue[next++];
   const timeout=new AbortController(),timer=setTimeout(()=>timeout.abort(),15000);
   const pause=()=>timeout.abort();signal.addEventListener('abort',pause,{once:true});
   try{
    const result=await inspectPhoto(p,timeout.signal);
    if(!signal.aborted)auditResults.set(auditKey(p),result);
   }catch(e){if(!signal.aborted)auditResults.set(auditKey(p),{status:'error',reason:'Tiempo de espera agotado. Comprueba el enlace.'});}
   finally{clearTimeout(timer);signal.removeEventListener('abort',pause);}
   completed++;
   if(Date.now()-lastRender>700){renderAudit();persistAudit();lastRender=Date.now();}
  }
 }
 try{await Promise.all(Array.from({length:Math.min(6,queue.length)},worker));}
 finally{auditRunning=false;auditAbort=null;renderAudit();persistAudit();}
};
$('#photo-audit-transparent').onclick=()=>{
 if(auditRunning||busy)return;
 rows=auditProducts.filter(p=>auditState(p).status==='transparent').map(p=>({name:productLabel(p),product:p,source:p.image_url,layout:{...DEFAULT_LAYOUT},reason:'',reviewed:false,selected:false}));
 limit=30;renderBatch();$('#photo-batch-area').scrollIntoView({behavior:'smooth',block:'start'});
 message('Lote de fotos transparentes preparado. Revisa las vistas previas y conserva el producto original.');
};
$('#photo-audit-light').onclick=()=>{
 if(auditRunning||busy)return;
 rows=auditProducts.filter(p=>auditState(p).status==='opaque').map(p=>({name:productLabel(p),product:p,source:p.image_url,mode:'light',layout:{...DEFAULT_LAYOUT},reason:'Probar fondo blanco; revisar producto completo',reviewed:false,selected:false}));
 limit=30;renderBatch();$('#photo-batch-area').scrollIntoView({behavior:'smooth',block:'start'});
 message('Lote de recortes asistidos. Se omitirán automáticamente los fondos no uniformes. Revisa los bordes y etiquetas de cada vista previa antes de guardar.');
};
if(!configured){$('#photo-login').hidden=true;message('Firebase no está configurado.',true);}
else restoreSession().then(ok=>{if(ok)return openWorkspace();}).catch(e=>message(e.message,true));
