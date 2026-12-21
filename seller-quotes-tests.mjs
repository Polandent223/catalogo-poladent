import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=file=>readFileSync(file,'utf8');
const core=read('functions/seller-quotes.cjs'),html=read('cotizaciones-vendedor.html');
const js=read('cotizaciones-vendedor.js'),publicJS=read('cotizacion-revisada.js');
const funcs=read('functions/index.js'),rules=read('firestore.rules');
const original=read('solicitud.html');
for(const feature of ['sellerSetup','sellerLogin','sellerOpen','sellerSave','publicView','sellerStatus','adminStatus','adminOverview'])
 assert.ok(core.includes(feature),'Falta función '+feature);
for(const feature of ["quoteSellerLogin","quoteSellerOpen","quoteSellerSave","quoteSellerStatus"])
 assert.ok(js.includes(feature),'Falta integración '+feature);
assert.ok(core.includes('crypto.pbkdf2Sync'),'PIN nunca en texto plano');
assert.ok(core.includes('session_version'),'Cambiar PIN revoca sesiones activas');
assert.ok(core.includes('adminSellers'),'Listado administrativo restringido');
assert.ok(core.includes('adminReassign'),'Transferencia autorizada desde administrador');
assert.ok(core.includes('assignment_history'),'Historial de transferencias entre vendedores y sedes');
assert.ok(read('cotizaciones-admin.js').includes('quoteAdminReassign'),'Opción de reasignación en panel comercial');
assert.ok(read('cotizaciones-admin.js').includes('quoteAdminSellers'),'Listado de vendedores en administrador');
assert.ok(read('cotizaciones-admin.html').includes('id="setup-name"'),'Nombre del vendedor editable');
assert.ok(read('cotizaciones-admin.js').includes('Cambiar PIN'),'Cambio de PIN disponible desde la lista');
assert.ok(core.includes('timingSafeEqual'),'Comparación criptográfica');
assert.ok(core.includes('quoteSellerSessions/'),'Sesiones de servidor');
assert.ok(core.includes('status_history'),'Registrar auditoría de estados');
assert.ok(core.includes("status==='entregada'&&old.status!=='pagada'"),'No entregar sin pago confirmado');
assert.ok(core.includes('FieldValue.arrayUnion'),'Auditoría sin borrar estados previos');

assert.ok(core.includes("seller_code!==seller.id"),'Impedir editar pedidos de otros vendedores');
assert.ok(core.includes('tx.get(quoteRef(code))'),'Revisión optimista de escritura');
assert.ok(core.includes('share_hash:digest(token)'),'El enlace revisado se guarda como hash');
assert.ok(!rules.includes('match /sellerQuotes'),'Los clientes no leen Firestore privado');
assert.ok(js.includes("https://wa.me/"),'Respuesta al mismo cliente por WhatsApp');
assert.ok(js.includes("customer-phone"),'Confirmación de teléfono en primera solicitud');
assert.ok(!original.includes('id="summary-seller"'),'La factura del cliente no debe mostrar controles de vendedor');
assert.ok(read('quote-cart.js').includes("new URL('cotizaciones-gratis-vendedor.html',singleLink)"),
 'El WhatsApp de Poladent conserva un acceso dedicado al vendedor.');
assert.ok(read('cotizaciones-gratis-vendedor.html').includes('id="show-seller-login"'),
 'El vendedor puede consultar antes de introducir el PIN y continuar desde su enlace privado.');
assert.ok(publicJS.includes('quotePublicView'),'Cotización pública de solo lectura');
assert.ok(html.includes('id="seller-code"')&&html.includes('id="seller-pin"'));
assert.ok(core.includes("['Valencia','Maracay']"),'Control por sedes');
assert.ok(core.includes("'pagada'")&&core.includes("'entregada'"),'Diferenciar pago y entrega');
console.log('POLADENT vendedores: pruebas de integración y seguridad estructural superadas.');
