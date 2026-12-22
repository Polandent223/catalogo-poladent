import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {noticeMode,makeProductNotice,mergeProductNotices,PRODUCT_NOTICE_MODES} from './catalog-product-notices.js';
const read=x=>readFileSync(x,'utf8');
assert.deepEqual(PRODUCT_NOTICE_MODES,['manual','automatic','none']);
for(const value of PRODUCT_NOTICE_MODES)assert.equal(noticeMode(value),value);
assert.equal(noticeMode('invalid'),'none');
const product={name:'Resina Dental',brand:'POLADENT',status:'available',image_url:'https://example.com/photo.jpg'};
const notice=makeProductNotice('product-1',product,'2026-12-21T15:00:00.000Z');
assert.equal(notice.title,'Resina Dental');
assert.equal(notice.id,'product-1');
assert.throws(()=>makeProductNotice('product-1',{...product,status:'hidden'}),/Solo puedes anunciar/);
assert.throws(()=>makeProductNotice('product-1',{...product,status:'sold_out'}),/Solo puedes anunciar/);
const more=Array.from({length:26},(_,i)=>({...notice,id:'item-'+i,created_at:'2026-12-20T01:00:00Z'}));
const merged=mergeProductNotices(more,notice);
assert.equal(merged.length,20);
assert.equal(merged[0].id,notice.id);
assert.equal(mergeProductNotices(merged,{...notice,title:'Nuevo nombre'}).filter(x=>x.id===notice.id).length,1);
const admin=read('admin.js'),html=read('admin.html'),firebase=read('firebase-client.js');
const service=read('catalog-service.js'),catalog=read('index.html'),news=read('catalog-news.js');
for(const [value,label] of [['manual','Manual'],['automatic','Automática'],['none','Sin notificación']]){
 assert.ok(html.includes('value="'+value+'"')&&html.includes(label),'Formulario debe incluir '+value);
}
assert.ok(admin.includes("notification_mode:$('#notification-mode').value"),'Guardar modo individual.');
assert.ok(admin.includes("publishProductNotice(p.id)"),'Publicación manual protegida.');
assert.ok(service.includes('client.publishProductNotice(productId)'),'Acción mediante adaptador Firebase.');
assert.ok(firebase.includes("if(!id&&product.status==='available'&&product.notification_mode==='automatic')"),
 'Solo nuevos productos disponibles generan aviso automático.');
assert.ok(firebase.includes("await adminCheck();")&&firebase.includes("async function publishProductNotice("),
 'Publicación manual requiere sesión autorizada.');
assert.ok(firebase.includes("new_product_notices:mergeProductNotices("),'Publicar avisos solo en feed acotado.');
assert.ok(firebase.includes("batch.set(doc(db,'catalogPublic',CONTACTS_DOC)"),'No crear colecciones ni cambiar reglas.');
assert.ok(catalog.includes('id="catalog-news-trigger"')&&catalog.includes('catalog-news.js?v='),'Catálogo muestra novedades.');
assert.ok(news.includes("getDoc(doc(db,'catalogPublic','_catalog_contacts'))"),'Feed público ya autorizado.');
assert.ok(news.includes("dialog.showModal()"),'El visitante puede consultar novedades.');
assert.ok(!news.includes('requestPermission(')&&!news.includes('subscribe('),
 'No pedir permiso push sin emisor seguro real.');
assert.ok(catalog.includes('id="catalog-push-controls" hidden'),'Registro push voluntario oculto hasta verificar configuración.');
assert.ok(read('catalog-push.js').includes('Notification.requestPermission()'),'El permiso se pide desde la acción voluntaria de avisos.');
console.log('Tres modalidades de avisos y bandeja de Novedades: OK; envío remoto separado y controlado.');
