import{configured,adminCheck,restoreSession,login,logout,listAdminOverview,applyInventorySync}from'./firebase-client.js?v=20270102-inventario1';
import{readAxiloopZip,planInventory}from'./inventory-sync.js?v=20270102-inventario1';
const $=s=>document.querySelector(s);
let backup=null,existing=[],plan=[],selected=new Set(),busy=false,limit=40,mappings=Object.create(null),linking=null;
const fmt=new Intl.NumberFormat('es-VE');const usd=v=>v===null||v===undefined?'Sin precio':'$'+Number(v).toFixed(2);
const statusNames={available:'Disponible',sold_out:'Agotado',hidden:'Oculto'};
const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n;};
const message=(msg,isError=false)=>{$('#sync-message').textContent=msg;$('#sync-message').className=isError?'sync-error':'';};
const progress=msg=>$('#sync-progress').textContent=msg;
function options(){return {publish:$('#sync-publish').checked,stock:$('#sync-stock').checked,hideInactive:$('#sync-inactive').checked,mappings};}
function selectable(r){return ['new','update'].includes(r.action)&&!!r.payload;}
function autoSelect(){selected=new Set(plan.filter(r=>selectable(r)&&(!r.match||r.match==='Código vinculado')).map(r=>r.barcode));}
function lock(value){
 busy=value;
 for(const e of document.querySelectorAll('#sync-workspace input,#sync-workspace select,#sync-workspace button')){
  if(value){e.dataset.wasDisabled=String(e.disabled);e.disabled=true;}
  else{e.disabled=e.dataset.wasDisabled==='true';delete e.dataset.wasDisabled;}
 }
 if(!value)updateSummary();
}
function updateSummary(){
 const chosen=plan.filter(r=>selected.has(r.barcode)&&selectable(r));
 const adds=chosen.filter(r=>r.action==='new').length,updates=chosen.length-adds;
 const visible=chosen.filter(r=>r.payload.status!=='hidden').length;
 $('#sync-summary').textContent=fmt.format(chosen.length)+' seleccionadas: '+fmt.format(adds)+' nuevas y '+fmt.format(updates)+' actualizaciones/vínculos. '+fmt.format(visible)+' fichas quedarán visibles; las demás estarán ocultas.';
 $('#sync-apply').disabled=busy||!chosen.length||!$('#sync-confirm').checked;
}
function metrics(){
 const m=[['Activos en respaldo',backup.rows.filter(r=>r.active).length],['Nuevos',plan.filter(r=>r.action==='new').length],['Actualizaciones',plan.filter(r=>r.action==='update').length],['Sin foto (activos)',plan.filter(r=>r.active&&r.missingPhoto).length],['Omitidos / revisión',plan.filter(r=>r.action==='skip').length],['Sin cambios',plan.filter(r=>r.action==='same').length]];
 $('#sync-metrics').replaceChildren(...m.map(([label,value])=>{const d=el('div',undefined,'sync-metric');d.append(el('strong',fmt.format(value)),el('span',label));return d;}));
}
function renderList(){
 const q=$('#sync-search').value.trim().toLowerCase(),filter=$('#sync-filter').value;
 const rows=plan.filter(r=>(!q||[r.name,r.brand,r.barcode,r.category].join(' ').toLowerCase().includes(q))&&
  (filter==='all'||filter==='changes'&&selectable(r)||filter==='missing'&&r.active&&r.missingPhoto||filter==='selected'&&selected.has(r.barcode)&&selectable(r)||filter===r.action));
 $('#sync-count').textContent='Mostrando '+fmt.format(Math.min(rows.length,limit))+' de '+fmt.format(rows.length);
 $('#sync-more').hidden=rows.length<=limit;
 const list=$('#sync-list');list.replaceChildren();
 for(const r of rows.slice(0,limit)){
   const row=el('article',undefined,'sync-row'),input=document.createElement('input');
   input.type='checkbox';input.checked=selectable(r)&&selected.has(r.barcode);input.disabled=busy||!selectable(r);input.setAttribute('aria-label','Seleccionar '+r.name+' '+r.barcode);
   input.onchange=()=>{if(input.checked)selected.add(r.barcode);else selected.delete(r.barcode);$('#sync-confirm').checked=false;updateSummary();};
   const info=el('div'),detail=el('div');
   info.append(el('strong',r.name),el('p',r.brand+(r.category?' · '+r.category:'')+' · '+r.barcode),el('p',r.reason),el('p',r.missingPhoto?'Sin foto':'Foto vinculada o existente',r.missingPhoto?'sync-error':'sync-muted'));
   const labels={new:'Nuevo',update:'Actualizar / vincular',same:'Sin cambios',skip:'Omitido'};
   detail.append(el('span',labels[r.action], 'sync-badge '+(r.action==='skip'?'sync-warn':r.action==='same'?'sync-good':'')));
   if(r.payload){
     const p=existing.find(x=>x.id===r.target);
     detail.append(el('p',(p?usd(p.price_usd)+' → ':'')+usd(r.payload.price_usd),'sync-price'),el('p','Estado: '+statusNames[r.payload.status]));
     if(r.match&&r.match!=='Código vinculado'&&p)detail.append(el('p','Ficha actual: '+p.name+(p.description?' · '+p.description:'')+'. Marca '+p.brand+'. Verifica antes de marcar.'));
   }else if(r.currency==='USD'&&r.price!==null)detail.append(el('p',usd(r.price),'sync-price'));
   const url=r.payload?.image_url||r.image_url;
   if(url){const a=el('a','Ver fotografía','sync-photo-link');a.href=url;a.target='_blank';a.rel='noopener noreferrer';detail.append(a);}
   if(r.active&&r.sale&&r.currency==='USD'&&r.price!==null&&r.match!=='Código vinculado'&&!r.reason.includes('Código duplicado')){
      const link=el('button','Vincular ficha existente');link.type='button';link.disabled=busy;link.onclick=()=>openLink(r);detail.append(link);
   }
   row.append(input,info,detail);list.append(row);
 }
 if(!rows.length)list.append(el('p','No hay fichas para este filtro.'));
 updateSummary();
}
function showLinkChoices(){
 const q=$('#sync-link-search').value.trim().toLowerCase(),list=$('#sync-link-list');list.replaceChildren();
 const candidates=existing.filter(p=>!p.axiloop_barcode&&!/^axiloop-/.test(p.source_key||'')&&(!q||[p.name,p.brand,p.description,p.source_key].join(' ').toLowerCase().includes(q)));
 for(const p of candidates.slice(0,40)){
   const b=el('button',p.name+' · '+p.brand+' · '+usd(p.price_usd)+(p.description?' · '+p.description:''),'sync-link-choice');b.type='button';
   b.onclick=()=>{if(!confirm('¿Vincular el código '+linking.barcode+' a «'+p.name+'» de Poladent?'))return;mappings[linking.barcode]=p.id;$('#sync-link-dialog').close();recompute();};
   list.append(b);
 }
 if(!candidates.length)list.append(el('p','No encontramos fichas sin vínculo con ese texto.'));
 else if(candidates.length>40)list.append(el('p','Afina la búsqueda para ver otras fichas.'));
}
function openLink(r){if(busy)return;linking=r;$('#sync-link-title').textContent=r.name+' · '+r.brand+' · '+r.barcode;$('#sync-link-search').value=r.name;showLinkChoices();$('#sync-link-dialog').showModal();}
$('#sync-link-search').oninput=showLinkChoices;
$('#sync-link-close').onclick=()=>$('#sync-link-dialog').close();
$('#sync-link-reset').onclick=()=>{if(linking)delete mappings[linking.barcode];$('#sync-link-dialog').close();recompute();};
function recompute(){
 if(!backup)return;
 plan=planInventory(backup.rows,existing,options());autoSelect();limit=40;$('#sync-confirm').checked=false;
 metrics();renderList();
}
async function openWorkspace(){
 await adminCheck();$('#sync-login').hidden=true;$('#sync-workspace').hidden=false;message('Sesión iniciada. Selecciona el respaldo Axiloop.');
}
$('#sync-login').onsubmit=async e=>{e.preventDefault();e.submitter.disabled=true;try{await login($('#sync-email').value.trim(),$('#sync-password').value);$('#sync-password').value='';await openWorkspace();}catch(err){message(err.message,true);}finally{e.submitter.disabled=false;}};
$('#sync-logout').onclick=async()=>{await logout();location.reload();};
$('#sync-file').onchange=()=>{
 backup=null;plan=[];selected.clear();mappings=Object.create(null);$('#sync-review').hidden=true;$('#sync-confirm').checked=false;
 $('#sync-analyze').disabled=!$('#sync-file').files.length;progress('');
};
$('#sync-analyze').onclick=async()=>{
 if(busy)return;lock(true);message('Abriendo las tablas de productos y comprobando el catálogo actual…');
 try{
  const [b,o]=await Promise.all([readAxiloopZip($('#sync-file').files[0]),listAdminOverview()]);
  backup=b;existing=o.products;mappings=Object.create(null);
  const hasStock=b.rows.some(r=>r.stock!==null);
  $('#sync-publish').checked=false;$('#sync-stock').checked=false;$('#sync-inactive').checked=false;
  $('#sync-stock').dataset.wasDisabled=String(!hasStock);
  $('#sync-stock-note').textContent=hasStock?'Solo se aplicarán cantidades explícitas válidas.':'Este respaldo no incluye existencias actuales explícitas. No se deducen del historial de movimientos.';
  const when=new Date(b.date);$('#sync-source').textContent=b.company+(Number.isNaN(when.getTime())?'':' · '+when.toLocaleDateString('es-VE'));
  $('#sync-filter').value='changes';$('#sync-search').value='';$('#sync-review').hidden=false;message('Análisis completo. Aún no se han guardado cambios.');
 }catch(e){backup=null;$('#sync-review').hidden=true;message(e.message,true);}
 finally{lock(false);if(backup)recompute();}
};
for(const id of ['#sync-publish','#sync-stock','#sync-inactive'])$(id).onchange=recompute;
for(const id of ['#sync-search','#sync-filter'])$(id).addEventListener(id==='#sync-search'?'input':'change',()=>{limit=40;renderList();});
$('#sync-more').onclick=()=>{limit+=40;renderList();};
$('#sync-select-safe').onclick=()=>{autoSelect();$('#sync-confirm').checked=false;renderList();};
$('#sync-clear').onclick=()=>{selected.clear();$('#sync-confirm').checked=false;renderList();};
$('#sync-confirm').onchange=updateSummary;
$('#sync-apply').onclick=async()=>{
 if(busy||!$('#sync-confirm').checked)return;
 const chosen=plan.filter(r=>selected.has(r.barcode)&&selectable(r));if(!chosen.length)return;
 if(!confirm('¿Guardar '+chosen.length+' fichas seleccionadas? Las fichas visibles se publicarán; las ocultas permanecerán privadas. No se enviarán avisos.'))return;
 lock(true);progress('Verificando que el catálogo no haya cambiado…');
 try{
  const fresh=(await listAdminOverview()).products;
  const freshPlan=planInventory(backup.rows,fresh,options());
  const freshByCode=new Map(freshPlan.filter(selectable).map(r=>[r.barcode,r]));
  const unchanged=chosen.every(r=>JSON.stringify(r)===JSON.stringify(freshByCode.get(r.barcode)));
  if(!unchanged)throw Error('El catálogo cambió después de la revisión. Vuelve a analizar antes de guardar.');
  await applyInventorySync(chosen,(done,total)=>progress('Guardadas '+fmt.format(done)+' de '+fmt.format(total)+' fichas…'));
  progress('Sincronización completada: '+fmt.format(chosen.length)+' fichas guardadas.');message('Cambios guardados correctamente.');
  existing=(await listAdminOverview()).products;plan=planInventory(backup.rows,existing,options());selected.clear();metrics();
 }catch(e){
  progress('Operación detenida. '+e.message);message(e.message,true);
  try{existing=(await listAdminOverview()).products;plan=planInventory(backup.rows,existing,options());selected.clear();metrics();}catch{backup=null;$('#sync-review').hidden=true;}
 }finally{$('#sync-confirm').checked=false;lock(false);if(backup)renderList();}
};
if(!configured){$('#sync-login').hidden=true;message('Firebase no está configurado.',true);}
else restoreSession().then(ok=>{if(ok)return openWorkspace();}).catch(e=>message(e.message,true));
