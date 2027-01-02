import{configured,login,logout,listProducts,getStorefrontSettings,listAdminOverview,uploadImage,validImage,saveProduct,publishProductNotice,publishGeneralNotice,deleteProduct,importProducts,removeImage,adminCheck,restoreSession,retryImageCleanups,getCustomerPortalAdminHealth,saveCustomerPortalEnabled,getPhotoTemplate}from'./catalog-service.js?v=20270102-camera1';
import{prepareCameraDraft,uploadCameraDraft}from'./photo-camera.js?v=20270102-camera1';
import{prepareOriginalPhoto,imageFile}from'./photo-studio-render.js?v=20270102-camera1';
import{initBulkImport}from'./bulk-import.js';
import{filterAdminProducts}from'./admin-product-filters.js';
const $=s=>document.querySelector(s),message=$('#admin-message'),form=$('#product-form');let products=[],editing=null,busy=false,visibleLimit=24,productAreas=[];
function fillAreaOptions(){
 const select=$('#product-area'),current=select.value;
 select.replaceChildren();
 const placeholder=document.createElement('option');placeholder.value='';
 placeholder.textContent='Sin asignar (automática si está activada)';
 select.append(placeholder);
 for(const area of productAreas){
   const opt=document.createElement('option');opt.value=area.id;
   opt.textContent=area.label+(area.enabled===false?' (oculta en catálogo)':'');
   select.append(opt);
 }
 if(current&&!productAreas.some(area=>area.id===current)){
   const extra=document.createElement('option');extra.value=current;extra.textContent='Área anterior: '+current;
   select.append(extra);
 }
 select.value=current;
}
async function fetchAreas(){
 try{
   const settings=await getStorefrontSettings();
   productAreas=settings.quick_areas||[];
 }catch(e){
   // Sigue permitiendo editar productos aunque las opciones no estén disponibles.
   productAreas=[];
 }
 fillAreaOptions();
}

function tell(s,error=false){message.textContent=s;message.className=error?'error':''}
function readableLoginError(error){
  if (['auth/invalid-credential','auth/wrong-password','auth/user-not-found','auth/invalid-login-credentials'].includes(error?.code)) {
    return 'Firebase rechazó el correo o la contraseña. Comprueba que usas el mismo correo de Authentication → Usuarios y la contraseña creada para ese usuario. No es la contraseña de tu correo electrónico. Para recuperarla, entra a Firebase → Authentication → Usuarios → menú ⋯ → Restablecer contraseña.';
  }
  if (error?.code==='auth/operation-not-allowed') {
    return 'Activa Correo electrónico/Contraseña en Firebase → Authentication → Método de acceso.';
  }
  if (error?.code==='auth/too-many-requests') {
    return 'Firebase bloqueó temporalmente nuevos intentos. Utiliza el restablecimiento de contraseña o vuelve a intentarlo más tarde.';
  }
  return error?.message || 'No se pudo iniciar sesión. Comprueba la configuración de Firebase.';
}
function showDiagnostic(error){
  const panel=$('#admin-diagnostic');
  panel.hidden=!error?.uid;
  if (!error?.uid) return;
  $('#admin-uid').textContent=error.uid;
  $('#admin-diagnostic-detail').textContent=error.reason==='missing-document'
    ? 'No encontramos un documento con este UID exacto en la colección catalogAdmins.'
    : error.reason==='invalid-active'
      ? 'El documento existe, pero el campo active no está guardado como Boolean true.'
      : 'No fue posible leer el permiso. Comprueba las reglas de Firestore y la base de datos (default).';
}
$('#copy-uid').onclick=async()=>{
  const uid=$('#admin-uid').textContent;
  try { await navigator.clipboard.writeText(uid); $('#copy-uid').textContent='UID copiado'; }
  catch { $('#admin-diagnostic-detail').textContent='Selecciona y copia el UID mostrado arriba.'; }
};
let customerPortalReady=false;
function lock(value){
 busy=value;
 document.querySelectorAll('#workspace button,#workspace input,#workspace select,#workspace textarea')
   .forEach(element=>{
     if(value){element.dataset.preLockDisabled=String(element.disabled);element.disabled=true;}
     else{
       element.disabled=element.dataset.preLockDisabled==='true';
       delete element.dataset.preLockDisabled;
     }
   });
 $('#customer-portal-switch').disabled=value||!customerPortalReady;
}
async function refresh(){const overview=await listAdminOverview();products=overview.products;render();$('#brands').replaceChildren();for(const b of new Set(products.map(p=>p.brand))){const o=document.createElement('option');o.value=b;$('#brands').append(o)}const pending=overview.cleanups;$('#image-cleanup-tools').hidden=pending.length===0;$('#pending-image-count').textContent=String(pending.length)}
function el(tag,text){const e=document.createElement(tag);if(text)e.textContent=text;return e}
function render(){
 const query=$('#admin-search').value;
 const statusFilter=$('#admin-status-filter').value;
 const matches=filterAdminProducts(products,query,statusFilter);
 const list=$('#admin-list');list.replaceChildren();
 const shown=Math.min(visibleLimit,matches.length);
 const labels={all:'productos',available:'productos disponibles',hidden:'productos ocultos',sold_out:'productos agotados'};
 $('#admin-visible-count').textContent=matches.length
   ?'Mostrando '+shown+' de '+matches.length+' '+(labels[statusFilter]||'productos')
   :'No se encontraron '+(labels[statusFilter]||'productos')+' con estos filtros.';
 $('#admin-more').hidden=matches.length<=visibleLimit;
 if(!matches.length){
   const empty=el('p','No hay productos que coincidan. Puedes cambiar el estado o la búsqueda.');
   empty.className='admin-empty-results';
   list.append(empty);
   return;
 }
 for(const p of matches.slice(0,visibleLimit)){
   const row=el('article');row.className='admin-item';
   const img=el('img');if(p.image_url)img.src=validImage(p.image_url);img.alt=p.name;img.loading='lazy';
   const content=el('div');
   content.append(el('strong',p.name),
     el('p',p.brand+' · '+({available:'Disponible',sold_out:'Agotado',hidden:'Oculto'}[p.status]||'Sin estado')));
   const edit=el('button','Editar');edit.onclick=()=>editProduct(p);
   const announce=el('button','Anunciar');
   announce.type='button';
   announce.className='quiet';
   announce.disabled=p.status!=='available'||(p.notification_mode||'none')!=='manual'||busy;
   announce.title=p.status!=='available'?'Solo productos disponibles':p.notification_mode==='manual'?'Publicar en Novedades del catálogo':'Selecciona Manual al editar el producto para anunciarlo';
   announce.onclick=()=>announceProduct(p);
   const remove=el('button','Eliminar');remove.onclick=()=>removeProduct(p);
   row.append(img,content,edit,announce,remove);list.append(row);
 }
}
async function announceProduct(p){
 if(busy||p.status!=='available')return;
 if(!confirm('¿Publicar «'+p.name+'» en las Novedades de POLADENT? Si el envío push está habilitado, el aviso se pondrá en cola para los dispositivos inscritos.'))return;
 lock(true);
 try{
  await publishProductNotice(p.id);
  $('#product-notice-feedback').textContent='Novedad publicada en el catálogo: '+p.name+'.';
  tell('Aviso publicado en Novedades. La publicación no confirma la entrega al dispositivo.');
 }catch(error){
  $('#product-notice-feedback').textContent='No se publicó el aviso: '+error.message;
  tell('No se pudo publicar la novedad: '+error.message,true);
 }finally{lock(false)}
}
$('#general-notice-form').onsubmit=async event=>{
 event.preventDefault();
 if(busy)return;
 const title=$('#general-notice-title').value.trim(),body=$('#general-notice-body').value.trim();
 if(!title||!body){tell('Completa el título y el mensaje.',true);return;}
 if(!confirm('¿Publicar este comunicado en las Novedades públicas de POLADENT? Si el servicio push está habilitado se pondrá en cola para los dispositivos inscritos.'))return;
 lock(true);
 try{
  await publishGeneralNotice(title,body);
  $('#general-notice-form').reset();
  $('#product-notice-feedback').textContent='Comunicado publicado en Novedades: '+title+'.';
  tell('Comunicado publicado. La publicación no confirma entrega al teléfono.');
 }catch(error){
  $('#product-notice-feedback').textContent='No se publicó el comunicado: '+error.message;
  tell('No se pudo publicar: '+error.message,true);
 }finally{lock(false);}
};
let cameraFile=null,cameraDraft=null,cameraPlain=null,cameraPreparing=false,cameraToken=0;
function resetCameraDraft(){
 cameraToken++;cameraFile=null;cameraDraft=null;cameraPlain=null;cameraPreparing=false;
 $('#image-file').value='';$('#image-camera').value='';$('#admin-camera-status').textContent='';
 $('#admin-camera-preview').hidden=true;$('#admin-camera-review-wrap').hidden=true;$('#admin-camera-review').checked=false;
 $('#admin-camera-retry').hidden=true;$('#admin-camera-clear').hidden=true;
 for(const id of ['#admin-camera-original','#admin-camera-result']){const c=$(id);c.getContext('2d').clearRect(0,0,c.width,c.height);}
}
function paintCameraCanvas(target,source){target.width=source.width;target.height=source.height;target.getContext('2d').drawImage(source,0,0);}
async function pickCameraFile(input,other){
 const file=input.files[0];if(!file||busy)return;
 resetCameraDraft();other.value='';cameraFile=file;cameraPreparing=true;const token=++cameraToken;
 $('#image-url').value='';$('#admin-camera-clear').hidden=false;
 $('#admin-camera-status').textContent='Preparando la fotografía…';
 try{
  const t=await getPhotoTemplate();const draft=await prepareCameraDraft(file,t);
  if(token!==cameraToken)return;
  cameraDraft=draft;paintCameraCanvas($('#admin-camera-original'),draft.original);paintCameraCanvas($('#admin-camera-result'),draft.preview);
  $('#admin-camera-preview').hidden=false;$('#admin-camera-review-wrap').hidden=false;
  $('#admin-camera-status').textContent='Vista previa lista. Revisa que el producto esté completo antes de guardar.';
 }catch(error){
  if(token!==cameraToken)return;
  $('#admin-camera-status').textContent='No se generó una foto segura: '+error.message+' Puedes repetir la toma o conservar la original sin fondo.';
  $('#admin-camera-retry').hidden=false;
 }finally{if(token===cameraToken)cameraPreparing=false;}
}
$('#image-camera').onchange=()=>pickCameraFile($('#image-camera'),$('#image-file'));
$('#image-file').onchange=()=>pickCameraFile($('#image-file'),$('#image-camera'));
$('#admin-camera-clear').onclick=resetCameraDraft;
$('#admin-camera-retry').onclick=async()=>{
 if(!cameraFile||busy||cameraPreparing)return;
 const token=++cameraToken;cameraPreparing=true;
 try{
  const original=await prepareOriginalPhoto(cameraFile);if(token!==cameraToken)return;
  cameraPlain=original;cameraDraft=null;$('#admin-camera-review-wrap').hidden=true;$('#admin-camera-retry').hidden=true;
  $('#admin-camera-status').textContent='Se conservará la foto completa sin aplicar el fondo oficial.';
 }catch(e){if(token===cameraToken)$('#admin-camera-status').textContent=e.message;}
 finally{if(token===cameraToken)cameraPreparing=false;}
};
function clear(){editing=null;form.reset();resetCameraDraft();$('#product-id').value='';$('#editor-title').textContent='Nuevo producto';$('#notification-mode').value='none'}
function editProduct(p){resetCameraDraft();editing=p;fillAreaOptions();if(p.area_id&&!productAreas.some(a=>a.id===p.area_id)){const option=document.createElement('option');option.value=p.area_id;option.textContent='Área anterior: '+p.area_id;$('#product-area').append(option);}$('#product-area').value=p.area_id||'';$('#product-id').value=p.id;for(const key of ['name','brand','description','status'])$('#'+key).value=p[key]||'';$('#sort-order').value=p.sort_order;$('#notification-mode').value=p.notification_mode||'none';$('#price-usd').value=p.price_usd??'';$('#image-file').value='';$('#image-url').value=p.image_path?'':p.image_url;$('#editor-title').textContent='Editar producto';form.scrollIntoView({behavior:'smooth'})}
async function showWorkspace(){
 await adminCheck();
 await Promise.all([refresh(),fetchAreas()]);
 $('#login-form').hidden=true;$('#workspace').hidden=false;
 tell('Sesión iniciada. Los cambios guardados se publican en el catálogo.');
 void loadCustomerPortalSettings();
}
async function loadCustomerPortalSettings(){
 const toggle=$('#customer-portal-switch');
 const status=$('#customer-portal-status');
 const explanation=$('#customer-portal-explanation');
 toggle.disabled=true;
 customerPortalReady=false;
 status.textContent='Comprobando';
 try{
   const state=await getCustomerPortalAdminHealth();
   toggle.checked=state.enabled===true;
   status.textContent=state.enabled?'Activado':'Desactivado';
   if(state.ready){
     customerPortalReady=true;
     toggle.disabled=false;
     explanation.textContent='Puedes activar o desactivar las cuentas sin bloquear el catálogo libre. '+
       'La cédula identifica la cuenta; el acceso exige un correo verificado.';
   }else{
     explanation.textContent='El servicio está desplegado, pero falta la clave de protección de cédulas. No puede activarse.';
   }
 }catch(error){
   status.textContent='Desactivado';
   toggle.checked=false;
   explanation.textContent='El registro permanece bloqueado hasta desplegar y verificar el servicio seguro. '+
     'No se modifican datos ni el catálogo público.';
 }
}
$('#customer-portal-switch').addEventListener('change',async event=>{
 const toggle=event.currentTarget,target=toggle.checked;
 toggle.disabled=true;
 if(!confirm(target?'¿Activar registro opcional y Mi cuenta para todos los visitantes?':
   '¿Ocultar Mi cuenta y desactivar nuevas solicitudes guardadas? Las anteriores se conservarán.')){
   toggle.checked=!target;toggle.disabled=false;return;
 }
 try{
   const response=await saveCustomerPortalEnabled(target);
   toggle.checked=response.enabled;
   $('#customer-portal-status').textContent=response.enabled?'Activado':'Desactivado';
   tell(response.enabled?'Portal activado. El catálogo sigue disponible sin registro.':
     'Portal desactivado. Los registros privados anteriores se conservaron.');
 }catch(error){
   toggle.checked=!target;tell('No se cambió el portal: '+error.message,true);
 }
 finally{await loadCustomerPortalSettings();}
});
$('#login-form').onsubmit=async e=>{e.preventDefault();const button=e.submitter;button.disabled=true;tell('Entrando…');showDiagnostic(null);try{await login($('#email').value.trim(),$('#password').value);$('#password').value='';await showWorkspace()}catch(err){tell(readableLoginError(err),true);showDiagnostic(err)}finally{button.disabled=false}};
$('#logout').onclick=async()=>{try{await logout()}finally{location.reload()}};$('#new-product').onclick=clear;$('#cancel-edit').onclick=clear;$('#admin-search').oninput=()=>{visibleLimit=24;render()};$('#admin-status-filter').onchange=()=>{visibleLimit=24;render()};$('#admin-more').onclick=()=>{visibleLimit+=24;render()};
form.onsubmit=async e=>{
 e.preventDefault();if(busy)return;
 const name=$('#name').value.trim(),brand=$('#brand').value.trim(),imageUrl=$('#image-url').value.trim();
 if(!name||!brand){tell('Escribe el nombre y la marca.',true);return;}
 if(cameraPreparing){tell('Espera a que termine la vista previa.',true);return;}
 if(cameraFile&&!cameraDraft&&!cameraPlain){tell('Repite la foto o elige expresamente conservar la original sin fondo.',true);return;}
 if(cameraDraft&&!$('#admin-camera-review').checked){tell('Revisa la fotografía y confirma que el producto esté completo.',true);return;}
 if(cameraFile&&imageUrl){tell('Elige la foto nueva o el enlace de imagen, no ambos.',true);return;}
 if(imageUrl&&!validImage(imageUrl)){tell('Indica una dirección HTTPS válida para la foto.',true);return;}
 if(!editing&&!cameraFile&&!imageUrl&&$('#status').value!=='hidden'){tell('Selecciona una imagen o pega su enlace.',true);return;}
 lock(true);let uploaded=null,saved=false,prepared=null;
 try{
  tell('Guardando producto…');
  if(cameraDraft){
   prepared=await uploadCameraDraft(cameraDraft,uploadImage);
   prepared.expectedURL=editing?.image_url||'';prepared.expectedPath=editing?.image_path||null;uploaded=prepared.composite;
  }else if(cameraPlain){uploaded=await uploadImage(await imageFile(cameraPlain,'foto-original'));}
  const body={name,brand,description:$('#description').value.trim(),area_id:$('#product-area').value,status:$('#status').value,price_usd:$('#price-usd').value.trim()||null,sort_order:Number($('#sort-order').value)||0,notification_mode:$('#notification-mode').value,image_url:uploaded?.url||imageUrl||editing?.image_url||'',image_path:uploaded?.path||(imageUrl&&imageUrl!==editing?.image_url?null:editing?.image_path)||null,source_key:editing?.source_key||null};
  const id=editing?.id;await saveProduct(id,body,prepared);saved=true;clear();await refresh();
  tell('Producto guardado. '+(!id&&body.status==='available'&&body.notification_mode==='automatic'?'Novedad publicada automáticamente. La entrega depende del servicio y del permiso.':body.status==='hidden'?'Se mantiene oculto para los clientes.':'Ya está actualizado para tus clientes.'));
 }catch(err){
  // No borrar archivos subidos cuando la escritura pudo haberse confirmado
  // en el servidor pero la conexión se interrumpió.
  tell(saved?'El producto se guardó, pero no pudimos actualizar la lista. Recarga la página.':err.message,true);
 }finally{lock(false);}
};
async function removeProduct(p){if(busy||!confirm('¿Eliminar «'+p.name+'»? Puedes marcarlo como agotado u ocultarlo si prefieres conservarlo.'))return;lock(true);try{const result=await deleteProduct(p);if(editing?.id===p.id)clear();await refresh();if(result?.pendingCleanup)tell('El producto desapareció del catálogo, PERO la fotografía no se eliminó de Cloudinary. Se guardó una tarea pendiente. Pulsa «Reintentar eliminación de fotografías». Detalle: '+result.error,true);else if(result?.imageDeleted)tell('Producto eliminado y fotografía borrada de Cloudinary.');else tell('Producto eliminado del catálogo.')}catch(e){tell(e.message,true)}finally{lock(false)}}
$('#retry-image-cleanup').onclick=async()=>{if(busy)return;lock(true);tell('Intentando eliminar las fotografías pendientes…');try{const result=await retryImageCleanups();await refresh();if(result.failures.length){tell('Se eliminaron '+result.deleted+' fotografía(s), pero '+result.failures.length+' siguen pendientes. '+result.failures[0].error,true)}else tell('Limpieza completada: '+result.deleted+' fotografía(s) eliminada(s) de Cloudinary.')}catch(error){tell(error.message,true)}finally{lock(false)}};
$('#copy-catalog').onclick=async()=>{try{await navigator.clipboard.writeText(new URL('./',location.href).href);tell('Enlace del catálogo copiado.')}catch{tell(new URL('./',location.href).href)}};
$('#import-adalta').onclick=async()=>{if(busy)return;const source=paginas.filter(p=>![1,16,30].includes(p.pagina));if(!confirm('¿Importar los 27 productos de ADALTA? Los ya importados se conservarán.'))return;lock(true);try{const existing=new Set(products.map(p=>p.source_key));const rows=source.filter(p=>!existing.has('adalta-'+p.pagina)).map(p=>({source_key:'adalta-'+p.pagina,name:p.nombre,brand:'ADALTA',status:'available',image_url:new URL(p.archivo,location.href).href,sort_order:p.pagina}));if(rows.length)await importProducts(rows);await refresh();tell(rows.length+' productos importados.')}catch(e){tell(e.message,true)}finally{lock(false)}};
if(!configured){$('#setup-notice').hidden=false;$('#login-form').hidden=true}else{restoreSession().then(ok=>{if(ok)showWorkspace().catch(e=>{logout();tell(e.message,true)})}).catch(e=>tell(e.message,true))}

initBulkImport({getProducts:()=>products, refresh, lock, uploadImage, removeImage, importProducts, tell});


