// POLADENT: estado ligero de precios, sin descargar los 255 documentos del catálogo.
// El administrador publica el índice sólo mientras precios públicos estén activados.
import {decodeFirestoreValue} from './catalog-public-data.js';
import {cleanUSD} from './catalog-pricing.js';
import {normalizeFeaturedProductIds} from './storefront-settings.js?v=20261126-destacados-pc1';

export const LIVE_PRICING_POLL_MS=120000;
const MAX_PUBLIC_PRICES=5000;

// Sólo cambios recientes; evita consultar 250+ fichas en cada visita pública.
// El índice vive en el mismo documento que el catálogo ya lee para precios.
export const MAX_RECENT_PRODUCT_CHANGES=96;
const PRODUCT_ID_RE=/^[A-Za-z0-9_-]{1,140}$/;
const VALID_PUBLIC_STATUS=new Set(['available','sold_out']);
export function compactRecentProduct(product){
  const updated_at=typeof product?.updated_at==='string'&&Number.isFinite(Date.parse(product.updated_at))
    ?product.updated_at:new Date().toISOString();
  if(product?.status==='hidden')return {status:'hidden',updated_at};
  const name=String(product?.name||'').trim().slice(0,180);
  const brand=String(product?.brand||'').trim().slice(0,80);
  const image_url=String(product?.image_url||'');
  if(!name||!brand||!VALID_PUBLIC_STATUS.has(product?.status)||
    !/^https:\/\/[^ ]+/i.test(image_url)||image_url.length>1500)
    throw Error('El producto necesita nombre, marca, disponibilidad e imagen HTTPS para publicarse.');
  return {
    name,brand,image_url,status:product.status,
    description:String(product.description||'').slice(0,700),
    area_id:/^[a-z0-9-]{1,55}$/.test(String(product.area_id||''))?product.area_id:'',
    sort_order:Math.max(0,Math.min(100000,Number(product.sort_order)||0)),
    updated_at
  };
}
export function upsertRecentPublicProducts(current,id,product){
  const key=String(id||'');
  if(!PRODUCT_ID_RE.test(key))throw Error('Identificador de producto no válido.');
  const list=Object.entries(current&&typeof current==='object'&&!Array.isArray(current)?current:{})
    .filter(([existing,entry])=>PRODUCT_ID_RE.test(existing)&&existing!==key&&
      entry&&typeof entry==='object'&&!Array.isArray(entry)&&
      Number.isFinite(Date.parse(entry.updated_at||'')));
  const entry=compactRecentProduct(product);
  list.push([key,entry]);
  list.sort((a,b)=>Date.parse(a[1].updated_at)-Date.parse(b[1].updated_at)
    ||String(a[0]).localeCompare(String(b[0])));
  return Object.fromEntries(list.slice(-MAX_RECENT_PRODUCT_CHANGES));
}
export function applyRecentPublicProducts(products,recent,snapshotCapturedAt){
  if(!recent||typeof recent!=='object'||Array.isArray(recent))return products;
  const cutoff=Date.parse(snapshotCapturedAt||'');
  const byId=new Map(products.map(p=>[String(p.id),p]));
  let changed=false;
  for(const [id,p] of Object.entries(recent).slice(0,MAX_RECENT_PRODUCT_CHANGES)){
    if(!PRODUCT_ID_RE.test(id)||!p||typeof p!=='object'||Array.isArray(p))continue;
    const time=Date.parse(p.updated_at||'');
    if(!Number.isFinite(time)||(Number.isFinite(cutoff)&&time<=cutoff))continue;
    if(p.status==='hidden'){
      if(byId.delete(id))changed=true;
      continue;
    }
    if(!VALID_PUBLIC_STATUS.has(p.status)||typeof p.name!=='string'||!p.name.trim()||
      p.name.length>180||typeof p.brand!=='string'||!p.brand.trim()||p.brand.length>80||
      typeof p.image_url!=='string'||p.image_url.length>1500||!p.image_url.startsWith('https://'))continue;
    const old=byId.get(id);
    const next={
      ...(old||{}),id,
      name:p.name,brand:p.brand,image_url:p.image_url,status:p.status,
      description:typeof p.description==='string'?p.description.slice(0,700):old?.description||'',
      sort_order:Number.isFinite(Number(p.sort_order))?Number(p.sort_order):0,
      area_id:typeof p.area_id==='string'?p.area_id:'',
      updated_at:p.updated_at,
      emergency_fallback:false
    };
    byId.set(id,next);
    changed=true;
  }
  if(!changed)return products;
  return [...byId.values()].sort((a,b)=>String(a.brand).localeCompare(String(b.brand),'es')||
    (Number(a.sort_order)||0)-(Number(b.sort_order)||0)||
    String(a.name).localeCompare(String(b.name),'es'));
}

export function buildPublicPriceIndex(products,publishedIds){
 const index={};
 for(const [id,p] of products){
  if(!publishedIds.has(id)||!['available','sold_out'].includes(p.status))continue;
  let amount=null;
  try{amount=cleanUSD(p.price_usd);}catch{amount=null;}
  if(amount!==null)index[id]=amount;
 }
 return index;
}

export function parseLivePricingDocument(document){
 const raw=document?.fields;
 if(!raw||typeof raw!=='object')throw Error('Sin ajustes públicos de precios.');
 return parseLivePricingData(Object.fromEntries(Object.entries(raw).map(([key,value])=>[key,decodeFirestoreValue(value)])));
}
// El listener en vivo utiliza la misma validación que la lectura REST.
export function parseLivePricingData(data){
 if(!data||data.kind!=='contact_settings'||typeof data.pricing?.enabled!=='boolean')
  throw Error('No se encontró una publicación de precios válida.');
 const enabled=data.pricing.enabled===true;
 const indexed=data.pricing.public_index_version===1;
 const result={enabled,indexed,prices:{},names:{},recent:{},highlights:null,updatedAt:typeof data.pricing.updated_at==='string'
   ?data.pricing.updated_at:''};
 // Reutilizar la misma lectura de precios, incluso cuando están apagados.
 // Sólo nombres públicos válidos, con sus IDs de producto.
 const rawNames=data.public_product_names;
 if(rawNames&&typeof rawNames==='object'&&!Array.isArray(rawNames)&&
   Object.keys(rawNames).length<=5000){
  for(const [id,name] of Object.entries(rawNames)){
   if(/^[A-Za-z0-9_-]{1,140}$/.test(id)&&typeof name==='string'&&
     name.trim().length>0&&name.trim().length<=180){
    result.names[id]=name.trim();
   }
  }
 }
 const recent=data.catalog_recent_products;
 if(recent&&typeof recent==='object'&&!Array.isArray(recent)&&Object.keys(recent).length<=MAX_RECENT_PRODUCT_CHANGES)
   result.recent=recent;
 // El mismo documento ya contiene los ajustes del diseño comercial.
 // Leer sólo el bloque de destacados evita nuevas consultas de Firestore.
 const sf=data.storefront;
 if(sf&&typeof sf==='object'&&!Array.isArray(sf)){
  result.highlights={
   featured_products_enabled:sf.featured_products_enabled===true,
   featured_products_title:typeof sf.featured_products_title==='string'
     &&sf.featured_products_title.trim().length<=72&&sf.featured_products_title.trim()
       ?sf.featured_products_title.trim():'Productos destacados',
   featured_product_ids:normalizeFeaturedProductIds(sf.featured_product_ids),
   featured_products_include_sold_out:sf.featured_products_include_sold_out===true
  };
 }
 if(!enabled)return result;
 if(!indexed)return result; // Versión anterior: conservar la copia de GitHub.
 const rawPrices=data.pricing_public_prices;
 if(!rawPrices||typeof rawPrices!=='object'||Array.isArray(rawPrices)||
    Object.keys(rawPrices).length>MAX_PUBLIC_PRICES)
  throw Error('El índice público de precios está incompleto.');
 for(const [id,amount] of Object.entries(rawPrices)){
  if(!/^[A-Za-z0-9_-]{1,140}$/.test(id))throw Error('Identificador de precio inválido.');
  const price=cleanUSD(amount);
  if(price===null)throw Error('Precio público no válido.');
  result.prices[id]=price;
 }
 return result;
}

export async function readLivePricing(config,request=fetch){
 if(config?.projectId!=='catalogo-poladent'||!config.apiKey)
  throw Error('No está configurado el catálogo oficial.');
 const url=new URL('https://firestore.googleapis.com/v1/projects/'+
  encodeURIComponent(config.projectId)+'/databases/(default)/documents/catalogPublic/_catalog_contacts');
 url.searchParams.set('key',config.apiKey);
 const response=await request(url.href,{headers:{Accept:'application/json'},
  cache:'no-store',signal:AbortSignal.timeout(5000)});
 if(!response.ok)throw Error('No fue posible leer el estado de precios (HTTP '+response.status+').');
 return parseLivePricingDocument(await response.json());
}

export function applyLivePricing(catalog,live){
 if(!catalog||!Array.isArray(catalog.products)||typeof live?.enabled!=='boolean')
  throw Error('No se pudo aplicar el estado público de precios.');
 const names=live.names||{};
 const catalogWithHighlights=live.highlights
  ?{...catalog,storefront:{...(catalog.storefront||{}),...live.highlights}}
  :catalog;
 const namedProducts=applyRecentPublicProducts(catalog.products,live.recent,catalog.snapshotCapturedAt).map(p=>{
  const publicName=Object.prototype.hasOwnProperty.call(names,p.id)?names[p.id]:null;
  return publicName?{...p,name:publicName}:p;
 });
 if(!live.enabled){
  return {...catalogWithHighlights,pricingEnabled:false,products:namedProducts.map(p=>{
   const product={...p};delete product.price_usd;return product;
  })};
 }
 if(!live.indexed){
  // Sin un índice completo no inventamos montos ni filtramos precios privados.
  return {...catalogWithHighlights,pricingEnabled:catalog.pricingEnabled===true,products:namedProducts};
 }
 const prices=live.prices;
 return {...catalogWithHighlights,pricingEnabled:true,snapshotPriceWarning:false,products:namedProducts.map(p=>{
  const product={...p};
  if(Object.prototype.hasOwnProperty.call(prices,p.id))product.price_usd=prices[p.id];
  else delete product.price_usd;
  return product;
 })};
}
