import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {calculateReviewedQuote} from './spark-quote-pricing.js';
import {quoteReplyContacts,customerReplyURL} from './spark-quote-replies.js';
const products=[
 {id:'a',name:'Limas',brand:'Denco',status:'available',price_usd:1.95},
 {id:'b',name:'Puntas',brand:'Denco',status:'available',price_usd:3.50},
 {id:'c',name:'Espejo',brand:'ADALTA',status:'sold_out',price_usd:2.80}
];
const standard=calculateReviewedQuote([{id:'a',quantity:2},{id:'b',quantity:1},{id:'c',quantity:0}],products,true,70.25);
assert.equal(standard.totalUSD,7.40);
assert.equal(standard.totalVES,519.85);
assert.equal(standard.lines[0].unitUSD,1.95);
assert.equal(standard.lines[0].subtotalUSD,3.90);
assert.equal(standard.lines[2].quantity,0);
assert.equal(standard.complete,true);
assert.equal(calculateReviewedQuote([{id:'a',quantity:1}],products,true).totalVES,null);
const noPrices=calculateReviewedQuote([{id:'a',quantity:1}],products,false,70.25);
assert.equal(noPrices.totalUSD,null);
assert.equal(noPrices.lines[0].unitUSD,null);
const unknown=calculateReviewedQuote([{id:'unknown',quantity:1}],products,true,70.25);
assert.equal(unknown.complete,false);
assert.equal(unknown.lines[0].name,'Producto retirado o no disponible');
const partial=calculateReviewedQuote([{id:'a',quantity:1},{id:'missing',quantity:2}],products,true,70.25);
assert.equal(partial.totalUSD,null);
assert.equal(partial.totalVES,null);
assert.throws(()=>calculateReviewedQuote([{id:'a',quantity:-1}],products,true),/Cantidad/);
assert.throws(()=>calculateReviewedQuote([{id:'a',quantity:10000}],products,true),/Cantidad/);
const contacts=quoteReplyContacts([{label:'Valencia',phone:'584226710634'},{label:'Duplicado',phone:'584226710634'},{label:'Otro',phone:'INVALID'}]);
assert.equal(contacts.length,1);
assert.equal(contacts[0].label,'Valencia');
const accept=customerReplyURL('584226710634','POL-20261215-A1B2C3D4','accept');
assert.ok(accept.startsWith('https://wa.me/584226710634?text='));
assert.match(new URL(accept).searchParams.get('text'),/SÍ, ACEPTO/);
assert.match(new URL(accept).searchParams.get('text'),/POL-20261215-A1B2C3D4/);
const decline=customerReplyURL('584226710634','POL-20261215-A1B2C3D4','decline');
assert.match(new URL(decline).searchParams.get('text'),/NO, GRACIAS/);
const change=customerReplyURL('584226710634','POL-20261215-A1B2C3D4','change');
assert.match(new URL(change).searchParams.get('text'),/SOLICITAR CAMBIOS/);
assert.equal(customerReplyURL('bad','POL-20261215-A1B2C3D4','accept'),'');
assert.equal(customerReplyURL('584226710634','bad','accept'),'');
assert.equal(customerReplyURL('584226710634','POL-20261215-A1B2C3D4','paid'),'');
const viewer=readFileSync('cotizacion-gratis-revisada.js','utf8');
const html=readFileSync('cotizacion-gratis-revisada.html','utf8');
assert.ok(viewer.includes('readLivePricing('),'Usar índice público de precios actualizado.');
assert.ok(viewer.includes('fetchBcvRate()'),'Validar tasa BCV antes de calcular Bs.');
assert.ok(viewer.includes('calculateReviewedQuote('),'Calcular importes sobre productos públicos.');
assert.ok(!viewer.includes('sparkQuotes'),'La página pública no puede leer cotizaciones privadas.');
assert.ok(viewer.includes("params.get('telefono')")&&viewer.includes("params.get('cliente')"),
 'Los datos del cliente se leen solo del enlace personalizado que recibió.');
assert.ok(!viewer.includes("getDoc(doc(db,'sparkQuotes'"),
 'La cotización pública nunca consulta información privada de clientes.');
assert.ok(html.includes('id="customer-identity"'),
 'La factura personalizada muestra nombre y WhatsApp recibidos en el enlace.');
assert.ok(!viewer.includes("doc(db,'sparkQuotes'"),'La página pública no lee datos privados del pedido.');
for(const id of ['total-usd','total-ves','rate-info','quote-date','reply-panel','reply-contact','reply-accept','reply-decline','reply-change'])assert.ok(html.includes('id="'+id+'"'));
assert.ok(html.includes('no constituye un comprobante fiscal'));
assert.ok(viewer.includes('customerReplyURL('));
assert.ok(viewer.includes('quoteReplyContacts('));
console.log('Cotización comercial: unitarios, subtotales, total USD, BCV, importes ausentes y privacidad correctos.');
