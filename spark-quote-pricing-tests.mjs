import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {calculateReviewedQuote} from './spark-quote-pricing.js';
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
const viewer=readFileSync('cotizacion-gratis-revisada.js','utf8');
const html=readFileSync('cotizacion-gratis-revisada.html','utf8');
assert.ok(viewer.includes('readLivePricing('),'Usar índice público de precios actualizado.');
assert.ok(viewer.includes('fetchBcvRate()'),'Validar tasa BCV antes de calcular Bs.');
assert.ok(viewer.includes('calculateReviewedQuote('),'Calcular importes sobre productos públicos.');
assert.ok(!viewer.includes('sparkQuotes'),'La página pública no puede leer cotizaciones privadas.');
assert.ok(!viewer.includes('phone'),'La página pública no puede incluir teléfono del cliente.');
for(const id of ['total-usd','total-ves','rate-info','quote-date'])assert.ok(html.includes('id="'+id+'"'));
assert.ok(html.includes('no constituye un comprobante fiscal'));
console.log('Cotización comercial: unitarios, subtotales, total USD, BCV, importes ausentes y privacidad correctos.');
