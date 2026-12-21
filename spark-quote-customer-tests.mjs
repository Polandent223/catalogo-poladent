import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normalizeCustomerName,splitPrivateNote,combinePrivateNote} from './spark-quote-customer.js';
assert.equal(normalizeCustomerName('  María   Pérez  '),'María Pérez');
assert.equal(normalizeCustomerName('X\nY'),'X Y');
const encoded=combinePrivateNote('María Pérez','Tenemos dos unidades');
assert.deepEqual(splitPrivateNote(encoded),{name:'María Pérez',note:'Tenemos dos unidades'});
assert.deepEqual(splitPrivateNote('Pedido anterior sin nombre'),{name:'',note:'Pedido anterior sin nombre'});
assert.equal(combinePrivateNote('','Solo observación'),'Solo observación');
assert.ok(combinePrivateNote('Ana'.repeat(100),'Comentario'.repeat(100)).length<=400);
const cart=readFileSync('quote-cart.js','utf8');
const seller=readFileSync('cotizaciones-gratis-vendedor.js','utf8');
const admin=readFileSync('cotizaciones-gratis-admin.js','utf8');
const sheet=readFileSync('cotizaciones-gratis-admin.html','utf8');
assert.ok(cart.includes("fragment.set('cliente',clientName)"));
assert.ok(seller.includes("sellerFragment.delete('cliente')"));
assert.ok(seller.includes("combinePrivateNote("));
assert.ok(seller.includes("splitPrivateNote(quote.note).note"));
assert.ok(admin.includes("customer.name||'Cliente sin nombre registrado'"));
assert.ok(admin.includes("getQuoteDetails(q)"));
assert.ok(admin.includes("makeCommercialSheet(q,currentDetails)"));
assert.ok(sheet.includes('id="print-sheet"'));
const customerPage=readFileSync('cotizacion-gratis-revisada.js','utf8');
const sellerPage=readFileSync('cotizaciones-gratis-vendedor.js','utf8');
const sellerHtml=readFileSync('cotizaciones-gratis-vendedor.html','utf8');
const adminPage=readFileSync('cotizaciones-gratis-admin.js','utf8');
assert.ok(customerPage.includes("setDoc(replyRef"),'Respuesta del cliente se guarda en Firestore.');
assert.ok(customerPage.includes("if(responseSnap?.exists())"),'Se ocultan botones tras una respuesta anterior.');
assert.ok(customerPage.includes("closure==='pagada'"),'El cliente ve cierre por pago.');
assert.ok(customerPage.includes("closure==='cancelada'"),'El cliente ve cierre por cancelación.');
assert.ok(sellerPage.includes("onAuthStateChanged(auth"),'El vendedor debe reutilizar su sesión existente.');
assert.ok(!sellerHtml.includes('value="pago_pendiente"'),'No mostrar estados antiguos al vendedor.');
assert.ok(!sellerHtml.includes('id="save-status"'),'No mostrar controles antiguos de estados.');
assert.ok(adminPage.includes("collection(db,'sparkQuoteResponses')"),'Administrador consulta respuesta registrada.');
assert.ok(adminPage.includes("Autorizar cancelación"),'Administrador debe validar cancelación.');
assert.ok(adminPage.includes("Registrar factura pagada"),'Administrador controla el pago.');
const sellerDecisionHtml=readFileSync('cotizaciones-gratis-vendedor.html','utf8');
const rules=readFileSync('firestore.rules','utf8');
assert.ok(sellerDecisionHtml.includes('id="decision-summary"'),'El vendedor ve la respuesta del cliente.');
assert.ok(sellerDecisionHtml.includes('id="cancel-request-form"'),'El vendedor solicita la cancelación con motivo.');
assert.ok(sellerDecisionHtml.includes('id="continue-whatsapp"'),'El vendedor puede continuar una aceptación.');
assert.ok(sellerPage.includes("onSnapshot(doc(db,'sparkQuoteResponses'"),'Respuesta del cliente se observa en tiempo real.');
assert.ok(sellerPage.includes("onSnapshot(doc(db,'sparkQuoteCancellationRequests'"),'Solicitud registrada se observa en tiempo real.');
assert.ok(sellerPage.includes("setDoc(doc(db,'sparkQuoteCancellationRequests'"),'El vendedor envía solicitud privada al administrador.');
assert.ok(adminPage.includes("SOLICITUD DEL VENDEDOR PARA CANCELAR"),'El administrador ve los motivos.');
assert.ok(adminPage.includes("EL CLIENTE ACEPTÓ, PERO EL VENDEDOR SOLICITA CANCELAR"),'Se señala la discrepancia.');
assert.ok(rules.includes('match /sparkQuoteCancellationRequests/{ref}'),'Existe colección de solicitudes protegida.');
assert.ok(rules.includes('allow update, delete: if false;'),'Solicitud no puede alterarse por vendedores.');
assert.ok(sellerDecisionHtml.includes('id="payment-step"'),'Vendedor ve paso de reportar pago tras contactar.');
assert.ok(sellerDecisionHtml.includes('id="payment-report-form"'),'Existe formulario explícito de pago reportado.');
assert.ok(sellerPage.includes("localStorage.setItem('poladent-contacted-'"),'WhatsApp lleva al siguiente paso local.');
assert.ok(sellerPage.includes("onSnapshot(doc(db,'sparkQuotePaymentReports'"),'El reporte de pago se recupera en tiempo real.');
assert.ok(sellerPage.includes("await runTransaction(db,async tx=>"),'Pago y cierre deben registrarse atómicamente.');
assert.ok(sellerPage.includes("tx.update(responseRef,{closure:'pagada'})"),'Se cierra la respuesta pública del cliente.');
assert.ok(sellerPage.includes("tx.update(quoteRef,{status:'pagada'"),'El vendedor cierra de forma inmediata la factura tras confirmar el pago.');
assert.ok(adminPage.includes("PAGO CONFIRMADO Y FACTURA CERRADA POR EL VENDEDOR"),'El administrador ve la venta cerrada.');
assert.ok(rules.includes('match /sparkQuotePaymentReports/{ref}'),'La seguridad controla reportes de pago.');
assert.ok(rules.includes("getAfter(/databases/$(database)/documents/sparkQuotePaymentReports/$(ref))"),'El cierre exige referencia de pago inmutable.');
const publicReviewHtml=readFileSync('cotizacion-gratis-revisada.html','utf8');
const cartSummaryHtml=readFileSync('solicitud.html','utf8');
const sellerCore=readFileSync('spark-quote-core.js','utf8');
assert.ok(!cartSummaryHtml.includes('summary-seller')&&!cartSummaryHtml.includes('Soy vendedor'),'La cotización inicial del cliente no debe mostrar controles de vendedor.');
assert.ok(cartSummaryHtml.includes('id="summary-total-usd"'),'El enlace inicial mantiene precios públicos USD.');
assert.ok(cartSummaryHtml.includes('id="summary-total-ves"'),'El enlace inicial mantiene referencia BCV.');
assert.ok(!publicReviewHtml.includes('quote-seller-link')&&!publicReviewHtml.includes('Soy vendedor'),'La cotización del cliente no debe mostrar acceso de vendedor.');
assert.ok(!customerPage.includes('quote-seller-link'),'El código del cliente no debe intentar abrir controles privados del vendedor.');
assert.ok(sellerPage.includes("if(!initialLines.length)throw Error("),'El vendedor solo crea pedidos nuevos con líneas reales.');
assert.ok(sellerPage.includes("try{snapshot=await getDoc(target);}")&&
 sellerPage.indexOf("try{snapshot=await getDoc(target);}")<sellerPage.indexOf("await setDoc(target,record)"),
 'El vendedor comprueba primero si el pedido existe antes de intentar crearlo.');
assert.ok(sellerPage.includes("if(!snapshot?.exists())"),
 'El vendedor crea el pedido solo si no se pudo encontrar el existente.');
assert.ok(sellerPage.includes("snapshot.data()?.seller_uid!==uid"),
 'Sólo el vendedor asignado puede atender una cotización reabierta.');
assert.ok(sellerPage.includes("let snapshot=await getDoc(target)"),'El vendedor reabre cotizaciones existentes por referencia.');
assert.ok(sellerPage.includes("refreshCustomerAskLink()"),'El vendedor conserva el enlace de pregunta por WhatsApp al reabrir.');
assert.ok(sellerHtml.includes('Preguntar al cliente por WhatsApp · Sí o No'),'Acción directa para preguntar si quiere comprar.');
assert.ok(sellerPage.includes('card.updateAmounts?.()'),'Los subtotales se actualizan al modificar cantidades.');
assert.ok(sellerPage.includes("readLivePricing(window.CATALOGO_FIREBASE)"),'El vendedor usa precios públicos vigentes cuando estén disponibles.');
assert.ok(sellerCore.includes("params.set('respuesta',responseToken)"),'La respuesta se mantiene vinculada al código seguro.');
const followupHtml=readFileSync('cotizaciones-gratis-admin.html','utf8');
assert.ok(sellerHtml.includes('No disponible') && sellerPage.includes("missingOption.value='missing'"),
 'Vendedor puede marcar la disponibilidad en su tienda sin borrar productos.');
assert.ok(sellerPage.includes('item.confirmed=0'),'Marcar no disponible asigna cantidad cero.');
assert.ok(sellerPage.includes("item.id!==revisedItems[index].id||item.requested!==revisedItems[index].requested"),
 'La transacción preserva el producto y cantidad originalmente solicitados.');
assert.ok(customerPage.includes('NO DISPONIBLE EN ESTA TIENDA'),'El cliente ve el artículo agotado sin eliminarlo.');
assert.ok(customerPage.includes('No se cobra este artículo'),'Un artículo no disponible no se cobra.');
assert.ok(followupHtml.includes('id="quote-followup-filter"'),'El administrador puede filtrar las solicitudes sin atender.');
assert.ok(followupHtml.includes('Sin seguimiento o abandonadas'),'El administrador ve las solicitudes olvidadas.');
assert.ok(adminPage.includes('quoteFollowup(q,replies.get(q.code),now)'),'El seguimiento se clasifica sin cambiar el estado de venta.');
assert.ok(sellerHtml.includes('id="pin"'),'Acceso de vendedores existente sin cambios.');
const numericPinHtml=readFileSync('cotizaciones-gratis-admin.html','utf8');
const numericPinJs=readFileSync('cotizaciones-gratis-admin.js','utf8');
assert.ok(numericPinHtml.includes('id="seller-pin" type="password" inputmode="numeric" pattern="[0-9]{6,12}"'),'Crear vendedor requiere PIN numérico Firebase compatible.');
assert.ok(numericPinJs.includes("if(pin&&!/^\\d{6,12}$/.test(pin))"),'No permitir PIN de 4 dígitos que Firebase rechazaría.');
assert.ok(numericPinJs.includes("crypto.getRandomValues(bytes)"),'PIN aleatorio no usa Math.random.');
assert.ok(numericPinJs.includes("if(byte>=250)continue"),'Generación numérica evita sesgo módulo.');
assert.ok(sellerHtml.includes('id="public-quote-preview"'),'La cotización pública aparece antes del formulario de acceso.');
assert.ok(sellerHtml.includes('id="login-card" hidden'),'Código y PIN están ocultos hasta pulsar Soy vendedor.');
assert.ok(sellerHtml.includes('id="show-seller-login"'),'La vista previa ofrece acceso al vendedor autorizado.');
assert.ok(sellerPage.includes("const previewItems=publicPreviewLines(location.hash)"),'La vista previa utiliza las líneas del enlace.');
assert.ok(sellerPage.includes("loadPublicSnapshot()"),'La vista previa utiliza el catálogo público.');
assert.ok(sellerPage.includes("calculateReviewedQuote(previewItems"),'La vista previa calcula precios públicos USD y BCV sin datos privados.');
assert.ok(!sellerPage.includes("getDoc(doc(db,'sparkQuotes',quoteCode))"),'La vista previa no lee cotizaciones privadas por referencia.');
assert.ok(sellerPage.includes("Promise.all(ids.map(id=>getDoc("),
 'Los productos del vendedor se consultan en paralelo.');
assert.ok(sellerPage.includes("getDoc(doc(db,'sparkQuoteCodes',alias.code))")&&
 sellerPage.includes("const [a,profile]=await Promise.all("),
 'Los permisos del vendedor se comprueban con lecturas paralelas.');
assert.ok(adminPage.includes("[quoteRecords,replyRecords,cancelRecords,paymentRecords]=await Promise.all("),
 'Las bandejas del administrador se cargan en paralelo.');
assert.ok(adminPage.includes("if(fromLive&&liveInbox&&Object.values(liveInbox).every(Boolean))"),
 'Las actualizaciones del administrador reutilizan snapshots sin consultas repetidas.');
assert.ok(adminPage.includes("liveInbox[key]=snapshot"),
 'Los cambios de las solicitudes se reflejan usando datos recibidos en vivo.');
assert.ok(adminPage.includes("scheduleQuoteRefresh()"),
 'Se agrupan las notificaciones del administrador.');
assert.ok(sellerPage.includes("localStorage.setItem('poladent-quote-sent-'"),
 'El cambio de texto del botón WhatsApp es inmediato y local.');
assert.ok(sellerHtml.includes('id="public-preview-customer"'),
 'El enlace dirigido al vendedor puede mostrar los datos recibidos antes de ingresar.');
assert.ok(publicReviewHtml.includes('id="customer-identity"'),
 'La cotización personalizada muestra nombre y teléfono.');
assert.ok(sellerCore.includes("params.set('cliente',name)")&&sellerCore.includes("params.set('telefono',phone)"),
 'Los datos se adjuntan solo al enlace personalizado del cliente, sin cambiar Firestore.');
const quickCss=readFileSync('cotizaciones-vendedor.css','utf8');
assert.ok(sellerHtml.includes('id="quick-flow"')&&sellerHtml.includes('id="quick-save"'),
 'Venta rápida mantiene una acción principal para guardar el pedido.');
assert.ok(sellerHtml.includes('id="quick-send"')&&sellerHtml.includes('id="quick-continue"'),
 'Venta rápida tiene acciones directas para enviar y continuar por WhatsApp.');
assert.ok(sellerHtml.includes('id="payment-report-form"')&&sellerHtml.includes('id="cancel-request-form"'),
 'Venta rápida conserva pago seguro y cancelación autorizada.');
assert.ok(sellerPage.includes("function quickFlowUI()")&&sellerPage.includes("quickFlowUI();"),
 'La etapa principal cambia con el estado de la cotización.');
assert.ok(sellerPage.includes("el('save-form').requestSubmit(el('save'))"),
 'Guardar utiliza el formulario protegido existente, no una escritura alternativa.');
assert.ok(sellerPage.includes("localStorage.setItem('poladent-quote-sent-'"),
 'La confirmación local de abrir WhatsApp no suplanta la aceptación del cliente.');
assert.ok(sellerPage.includes("localStorage.setItem('poladent-contacted-'"),
 'La continuación prepara el paso de pago sin registrar una venta ficticia.');
assert.ok(quickCss.includes('.quick-mode .quick-steps')&&quickCss.includes('.quick-mode .quick-flow'),
 'La venta rápida usa interfaz legible en móvil.');
assert.ok(sellerPage.includes("if(error.code!=='permission-denied')throw error"),
 'Se distingue el documento inexistente o protegido de errores de conexión.');
assert.ok(sellerPage.includes("initialReadDenied=true"),
 'La primera lectura denegada no impide intentar crear un pedido real.');
assert.ok(sellerPage.includes("await signOut(auth).catch(()=>{})"),
 'Una sesión anterior desautorizada se libera para permitir ingresar otra vez.');
assert.ok(sellerPage.includes("sellerLoginInProgress=true")&&sellerPage.includes("if(!user||sellerLoginInProgress)return"),
 'Recuperación automática no compite con el inicio de sesión explícito.');
console.log('Nombre del cliente privado, referencias existentes y comprobante comercial: OK.');
