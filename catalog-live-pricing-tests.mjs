import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
 LIVE_PRICING_POLL_MS,buildPublicPriceIndex,parseLivePricingDocument,
 readLivePricing,applyLivePricing,parseLivePricingData,compactRecentProduct,upsertRecentPublicProducts,
 applyRecentPublicProducts,MAX_RECENT_PRODUCT_CHANGES
} from './catalog-live-pricing.js';
const read=file=>readFileSync(new URL('./'+file,import.meta.url),'utf8');
assert.equal(LIVE_PRICING_POLL_MS,120000);
const inventory=new Map([
 ['rodio',{status:'available',price_usd:1.77}],
 ['equipo',{status:'sold_out',price_usd:120.5}],
 ['hidden',{status:'hidden',price_usd:999}],
 ['noPrice',{status:'available',price_usd:null}],
 ['unpublished',{status:'available',price_usd:89}]
]);
const index=buildPublicPriceIndex(inventory,new Set(['rodio','equipo','hidden','noPrice']));
assert.deepEqual(index,{rodio:1.77,equipo:120.5});
const doc={fields:{
 kind:{stringValue:'contact_settings'},
 pricing:{mapValue:{fields:{
  enabled:{booleanValue:true},updated_at:{stringValue:'2026-11-18T14:35:07.178Z'},
  public_index_version:{integerValue:'1'}
 }}},
 pricing_public_prices:{mapValue:{fields:{
  rodio:{doubleValue:1.77},equipo:{doubleValue:120.5}
 }}},
 public_product_names:{mapValue:{fields:{
  rodio:{stringValue:'Material de rodio actualizado'},equipo:{stringValue:'Equipo actualizado'}
 }}}
}};
const live=parseLivePricingDocument(doc);
const sdkData={kind:'contact_settings',pricing:{enabled:true,public_index_version:1},pricing_public_prices:{rodio:1.77,equipo:120.5},public_product_names:{rodio:'Material de rodio actualizado'}};
assert.equal(parseLivePricingData(sdkData).names.rodio,'Material de rodio actualizado','La escucha SDK debe usar el mismo validador que REST.');
assert.equal(live.enabled,true);
assert.equal(live.indexed,true);
assert.deepEqual(live.prices,index);
assert.deepEqual(live.names,{rodio:'Material de rodio actualizado',equipo:'Equipo actualizado'});
const stale={products:[
 {id:'rodio',price_usd:2,name:'Espejo'},
 {id:'equipo',name:'Equipo'},
 {id:'hidden',price_usd:999,name:'Oculto'}
],pricingEnabled:false,snapshotPriceWarning:true};
const on=applyLivePricing(stale,live);
assert.equal(on.pricingEnabled,true,'El precio debe aparecer aunque la copia vieja esté desactivada.');
assert.equal(on.products[0].price_usd,1.77);
assert.equal(on.products[1].price_usd,120.5);
assert.equal(on.products[2].price_usd,undefined,'La ficha no publicada no recibe importe.');
assert.equal(on.products[0].name,'Material de rodio actualizado',
 'El nombre editado prevalece sobre la copia estática.');
assert.equal(on.products[1].name,'Equipo actualizado');
const off=applyLivePricing(on,parseLivePricingDocument({fields:{
 kind:{stringValue:'contact_settings'},
 pricing:{mapValue:{fields:{enabled:{booleanValue:false},public_index_version:{integerValue:'1'}}}}
}}));
assert.equal(off.pricingEnabled,false);
assert.ok(off.products.every(p=>p.price_usd===undefined),'Ocultar todos los importes cuando el administrador desactiva.');
// La actualización rápida de nombres es independiente de los precios.
const offWithName=parseLivePricingDocument({fields:{
 kind:{stringValue:'contact_settings'},
 pricing:{mapValue:{fields:{enabled:{booleanValue:false},public_index_version:{integerValue:'1'}}}},
 public_product_names:{mapValue:{fields:{rodio:{stringValue:'Nombre nuevo sin precios'}}}}
}});
assert.equal(applyLivePricing(stale,offWithName).products[0].name,'Nombre nuevo sin precios');
assert.equal(applyLivePricing(stale,offWithName).products[0].price_usd,undefined);
assert.equal(applyLivePricing(stale,offWithName).pricingEnabled,false);
const old=parseLivePricingDocument({fields:{
 kind:{stringValue:'contact_settings'},pricing:{mapValue:{fields:{enabled:{booleanValue:true}}}}
}});
assert.equal(old.indexed,false,'Compatibilidad con base existente sin índice.');
assert.equal(applyLivePricing(stale,old).pricingEnabled,false,'No inventar precios si la copia vieja no los contenía.');
assert.deepEqual(old.names,{},'Documentos anteriores siguen funcionando.');
const malformed=JSON.parse(JSON.stringify(doc));
malformed.fields.pricing_public_prices.mapValue.fields.rodio={stringValue:'1.777'};
assert.throws(()=>parseLivePricingDocument(malformed),/dos decimales|precio/i);
const called=[];
const fetched=await readLivePricing({projectId:'catalogo-poladent',apiKey:'public-key'},async(url,opts)=>{
 called.push({url,opts});
 return {ok:true,json:async()=>doc};
});
assert.equal(fetched.prices.rodio,1.77);
assert.equal(called.length,1,'Una sola lectura por revisión.');
assert.equal(new URL(called[0].url).pathname.split('/').pop(),'_catalog_contacts');
assert.ok(!called[0].url.includes('pageSize'),'No leer 255 productos.');
assert.equal(called[0].opts.cache,'no-store');
await assert.rejects(()=>readLivePricing({projectId:'catalogo-poladent',apiKey:'x'},async()=>({ok:false,status:403})));
const admin=read('firebase-client.js');
assert.ok(admin.includes('buildPublicPriceIndex(byId,new Set(published.map(p=>p.id)))'));
assert.ok(admin.includes('pricing_public_prices:active?prices:deleteField()'));
assert.ok(admin.includes('queuePublicRecentChanges(batch,[[key,product]]'),
 'La ficha se publica junto a su guardado.');
assert.ok(admin.includes('catalog_recent_products:recent'),
 'El índice reciente es ligero y acotado.');
assert.ok(admin.includes('new FieldPath(\'public_product_names\',key)'),
 'No sustituir el índice de nombres de otros productos.');
assert.ok(admin.includes('queuePublicRecentChanges(batch,[[String(product.id),'),
 'Las bajas se marcan inmediatamente para no mostrar fichas ocultas.');
assert.ok(admin.includes('queuePublicRecentChanges(batch,changes'),
 'Importación masiva actualiza índice sin requerir lectura pública masiva.');
assert.ok(admin.includes('{mergeFields}'),
 'Reemplazar únicamente la lista acotada, preservando resto del documento.');
assert.ok(admin.includes("mergeFields:['kind','status','pricing','pricing_public_prices']"));
assert.ok(admin.includes('public_index_version:1'));
assert.ok(admin.includes('livePrices[row.id]=row.after'));
assert.ok(admin.includes('revertedPrices[row.id]=row.before===null?deleteField():row.before'));
const publicCode=read('public-catalog.js');
assert.ok(publicCode.includes('await readLivePricing(cfg)'));
assert.ok(publicCode.includes('data=applyLivePricing(data,live)'));
assert.ok(publicCode.includes("if(document.visibilityState==='visible'&&!catalogRealtimeReady)"), 'Respaldo sólo cuando falle el listener en vivo.');
assert.ok(publicCode.includes('void refreshLivePricing();'));
assert.ok(publicCode.includes('p.name!==next.products[i]?.name'));
assert.ok(publicCode.includes("$('#detail-name').textContent=selected.name"));
assert.ok(publicCode.includes("searchIndex=new Map(products.map(p=>[p.id,normalize(p.name"));
const summary=read('solicitud.js');
assert.ok(summary.includes('data=applyLivePricing(data,await readLivePricing(cfg))'));
assert.ok(read('firestore.rules').includes('allow get, list: if true;'));

// NUEVO: pruebas del índice de actualizaciones públicas de bajo costo.
const baseDate='2026-12-01T10:00:00.000Z';
const laterDate='2026-12-01T10:05:00.000Z';
const sourceProduct={name:'Kit recién agregado',brand:'ADALTA',
  image_url:'https://res.cloudinary.com/ejemplo/image/upload/kit.webp',
  status:'available',description:'Nuevo artículo de prueba',sort_order:42,
  updated_at:laterDate,price_usd:20};
let recent=upsertRecentPublicProducts({},'kitnuevo',sourceProduct);
assert.equal(Object.keys(recent).length,1);
assert.equal(recent.kitnuevo.price_usd,undefined,'El índice no filtra precios ni datos privados.');
const staticCatalog=[{id:'anterior',name:'Producto anterior',brand:'ADALTA',
 image_url:'https://res.cloudinary.com/ejemplo/image/upload/ant.webp',
 status:'available'}];
const growing=applyRecentPublicProducts(staticCatalog,recent,baseDate);
assert.equal(growing.length,2,'Una ficha nueva debe verse antes del respaldo de GitHub.');
assert.equal(growing.find(p=>p.id==='kitnuevo').status,'available');
assert.deepEqual(applyRecentPublicProducts(staticCatalog,recent,'2026-12-01T10:06:00.000Z'),
 staticCatalog,'Tras el respaldo actualizado se ignoran deltas antiguos.');
const changed=upsertRecentPublicProducts(recent,'kitnuevo',{...sourceProduct,status:'sold_out',
 updated_at:'2026-12-01T10:07:00.000Z'});
assert.equal(applyRecentPublicProducts(growing,changed,baseDate).find(p=>p.id==='kitnuevo').status,'sold_out');
const hidden=upsertRecentPublicProducts(changed,'kitnuevo',{status:'hidden',
 updated_at:'2026-12-01T10:08:00.000Z'});
assert.equal(applyRecentPublicProducts(growing,hidden,baseDate).some(p=>p.id==='kitnuevo'),false,
 'Un producto oculto o eliminado no debe permanecer en el catálogo.');
assert.equal(applyRecentPublicProducts(staticCatalog,hidden,baseDate).length,1);
for(let i=0;i<120;i++)
 recent=upsertRecentPublicProducts(recent,'item_'+i,{...sourceProduct,
 updated_at:new Date(Date.parse(laterDate)+i*1000).toISOString()});
assert.equal(Object.keys(recent).length,MAX_RECENT_PRODUCT_CHANGES,
 'El documento de contactos debe permanecer pequeño tras muchas altas.');
assert.throws(()=>compactRecentProduct({...sourceProduct,image_url:'http://inseguro.com/a.jpg'}),
 /HTTPS/);
const docWithRecent=JSON.parse(JSON.stringify(doc));
function toValue(value){
 if(typeof value==='string')return{stringValue:value};
 if(typeof value==='number')return{doubleValue:value};
 if(typeof value==='boolean')return{booleanValue:value};
 if(value&&typeof value==='object')return{mapValue:{fields:Object.fromEntries(
   Object.entries(value).map(([key,item])=>[key,toValue(item)]))}};
 return{nullValue:null};
}
docWithRecent.fields.catalog_recent_products=toValue({kitnuevo:{
 ...compactRecentProduct(sourceProduct),updated_at:laterDate}});
const recentlyPublished=parseLivePricingDocument(docWithRecent);
const updatedCatalog=applyLivePricing({products:staticCatalog,pricingEnabled:true,
 snapshotCapturedAt:baseDate},recentlyPublished);
assert.ok(updatedCatalog.products.some(p=>p.id==='kitnuevo'),
 'La ficha nueva llega en la misma lectura pública utilizada para los USD.');
assert.equal(updatedCatalog.products.find(p=>p.id==='kitnuevo').price_usd,undefined,
 'Un producto nuevo NO debe recibir un precio no autorizado.');
docWithRecent.fields.pricing_public_prices.mapValue.fields.kitnuevo={doubleValue:20};
const newlyPriced=applyLivePricing({products:staticCatalog,pricingEnabled:true,
 snapshotCapturedAt:baseDate},parseLivePricingDocument(docWithRecent));
assert.equal(newlyPriced.products.find(p=>p.id==='kitnuevo').price_usd,20,
 'Con el índice USD activado, publicar el precio autorizado.');
// Si Firestore rechaza el documento ligero, la web conserva la copia anterior.
const publicCode2=read('public-catalog.js');
assert.ok(publicCode2.includes('products.length!==next.products.length'));
assert.ok(publicCode2.includes("$('#detail-status').textContent"));
assert.ok(publicCode2.includes('cartLines=restoreCart()'));
assert.ok(publicCode2.includes('snapshotCapturedAt,storefront:storefrontSettings'));

console.log('POLADENT: activación/apagado rápido, índice USD seguro, cotización y una lectura pública OK.');
