// Poladent / Axiloop. Solo se abren las tablas necesarias, en memoria del navegador.
// No se extraen archivos al disco ni se transmiten datos de clientes o contabilidad.
const ALLOWED = new Set(['manifest.json','tables/products_inventory.json','tables/brands.json','tables/categories.json','tables/company_files.json']);
const MAX_FILE = 45 * 1024 * 1024, MAX_ENTRY = 16 * 1024 * 1024;
const decoder = new TextDecoder('utf-8',{fatal:true});
const text = v => String(v ?? '').trim();
const normalize = v => text(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ');
const pair = (brand,name) => normalize(brand)+'\u0000'+normalize(name);
const isCode = s => /^[0-9A-Za-z._-]{1,64}$/.test(s);
const money = v => typeof v==='number' && Number.isFinite(v) && v>0 && v<=1e8 && Math.round(v*100)>0 ? Math.round(v*100)/100 : null;
const image = v => {
  if(!v)return '';
  try { const u=new URL(v); return u.protocol==='https:'&&!u.username&&!u.password ? u.href : ''; }catch{return '';}
};
function photoURL(v){
  const url=image(v);
  if(!url)return '';
  const u=new URL(url);
  return /^[a-z0-9]+\.supabase\.co$/.test(u.hostname)&&u.pathname.startsWith('/storage/v1/object/public/product-images/')&&!u.search&&!u.hash ? url : '';
}
const crcTable=Uint32Array.from({length:256},(_,i)=>{let n=i;for(let j=0;j<8;j++)n=(n&1)?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
function crc32(bytes){let a=0xffffffff;for(const b of bytes)a=(a>>>8)^crcTable[(a^b)&255];return (a^0xffffffff)>>>0;}
export async function readAxiloopZip(file){
  if(!file||file.size<22||file.size>MAX_FILE)throw Error('Selecciona un respaldo ZIP de Axiloop de hasta 45 MB.');
  const bytes=new Uint8Array(await file.arrayBuffer()),v=new DataView(bytes.buffer),u16=i=>v.getUint16(i,true),u32=i=>v.getUint32(i,true);
  let eocd=-1;
  for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(u32(i)===0x06054b50&&i+22+u16(i+20)===bytes.length){eocd=i;break;}
  if(eocd<0||u16(eocd+4)||u16(eocd+6)||u16(eocd+8)!==u16(eocd+10))throw Error('ZIP inválido o multidisco.');
  const entries=u16(eocd+10),size=u32(eocd+12),offset=u32(eocd+16);
  if(entries>500||offset+size>eocd)throw Error('Directorio ZIP inválido.');
  const parts={};let pos=offset;
  for(let n=0;n<entries;n++){
    if(pos+46>offset+size||u32(pos)!==0x02014b50)throw Error('Directorio ZIP dañado.');
    const flags=u16(pos+8),method=u16(pos+10),crc=u32(pos+16),compressed=u32(pos+20),original=u32(pos+24),nl=u16(pos+28),ex=u16(pos+30),comment=u16(pos+32),local=u32(pos+42);
    if(pos+46+nl+ex+comment>offset+size)throw Error('Entrada ZIP incompleta.');
    const name=decoder.decode(bytes.subarray(pos+46,pos+46+nl));pos+=46+nl+ex+comment;
    if(!ALLOWED.has(name))continue;
    if(Object.hasOwn(parts,name)||flags&1||original>MAX_ENTRY||compressed>MAX_ENTRY||local+30>offset||u32(local)!==0x04034b50)throw Error('Entrada no válida: '+name);
    const start=local+30+u16(local+26)+u16(local+28);
    if(start+compressed>offset||u16(local+8)!==method||decoder.decode(bytes.subarray(local+30,local+30+u16(local+26)))!==name)throw Error('Datos ZIP dañados.');
    const packed=bytes.subarray(start,start+compressed);let data;
    if(method===0)data=packed;
    else if(method===8){
      let reader;try{reader=new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();}catch{throw Error('Tu navegador no permite abrir ZIP. Utiliza Chrome o Edge actualizado.');}
      const chunks=[];let total=0;
      try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>original||total>MAX_ENTRY)throw Error('Tamaño ZIP excedido.');chunks.push(value);}}
      finally{await reader.cancel().catch(()=>{});}
      data=new Uint8Array(total);let p=0;for(const chunk of chunks){data.set(chunk,p);p+=chunk.length;}
    }else throw Error('Compresión ZIP no compatible.');
    if(data.length!==original||crc32(data)!==crc)throw Error('Archivo dañado: '+name);
    parts[name]=JSON.parse(decoder.decode(data));
  }
  if(!parts['manifest.json']||!Array.isArray(parts['tables/products_inventory.json']))throw Error('No encontramos el inventario de Axiloop.');
  return extractAxiloop(parts);
}
export function extractAxiloop(parts){
  const manifest=parts['manifest.json'];
  if(manifest?.type!=='company'||!manifest.axiloop_version||!/^poladent\b/i.test(text(manifest.company_name)))throw Error('El respaldo no corresponde a Poladent en Axiloop.');
  const list=k=>{const x=parts['tables/'+k+'.json'];if(x===undefined)return [];if(!Array.isArray(x)||x.length>20000)throw Error('Tabla inválida: '+k);return x;};
  const lookup=k=>new Map(list(k).filter(x=>x.company_id===manifest.company_id).map(x=>[x.id,text(x.name)]));
  const brands=lookup('brands'),categories=lookup('categories'),photos=new Map();
  for(const f of list('company_files')){
    if(f.company_id!==manifest.company_id||f.context!=='product'||!text(f.mime_type).startsWith('image/'))continue;
    const url=photoURL(f.public_url);if(!url)continue;
    const previous=photos.get(f.context_id);
    if(!previous||text(f.created_at)>previous.date)photos.set(f.context_id,{url,date:text(f.created_at)});
  }
  const products=list('products_inventory');
  if(!products.length||products.some(p=>p.company_id!==manifest.company_id))throw Error('El inventario no pertenece a una sola empresa del respaldo.');
  return {company:text(manifest.company_name),date:text(manifest.created_at),rows:products.map(p=>{
    // No conservamos costes, precios mayoristas, clientes, movimientos ni identificadores internos.
    const barcode=text(p.barcode)||text(p.sku);
    const stock=typeof p.stock_quantity==='number'&&Number.isFinite(p.stock_quantity)&&p.stock_quantity>=0 ? p.stock_quantity : null;
    return {barcode,name:text(p.name).slice(0,180),brand:(brands.get(p.brand_id)||'Sin marca').slice(0,80),
      description:text(p.description).slice(0,1000),category:categories.get(p.category_id)||'',
      active:p.is_active===true,sale:p.catalog_kind==='resale'&&p.is_internal!==true,
      currency:text(p.currency).toUpperCase(),price:money(p.selling_price),stock,
      image_url:photos.get(p.id)?.url||''};
  })};
}
function index(items,key){const m=new Map();for(const item of items){const k=key(item);if(!k)continue;if(!m.has(k))m.set(k,[]);m.get(k).push(item);}return m;}
export function productFingerprint(p){
  return JSON.stringify([p.id||'',p.axiloop_barcode||'',p.source_key||'',p.name||'',p.brand||'',p.description||'',p.image_url||'',p.image_path||null,p.area_id||'',p.status||'',p.price_usd??null,p.sort_order??0,p.notification_mode||'none',p.updated_at||'']);
}
export function planInventory(rows,existing,{publish=false,stock=false,hideInactive=false,mappings={}}={}){
  const codes=index(rows,r=>r.barcode),names=index(rows,r=>pair(r.brand,r.name));
  const links=index(existing,p=>text(p.axiloop_barcode)||(/^axiloop-/.test(p.source_key||'')?p.source_key.slice(8):''));
  const currentNames=index(existing,p=>pair(p.brand,p.name));
  const byId=new Map(existing.map(p=>[p.id,p]));
  const result=rows.map(r=>{
    const out={...r,action:'skip',reason:'',before:null,target:null,payload:null,match:'',missingPhoto:!r.image_url};
    const block=reason=>({...out,reason});
    if(!isCode(r.barcode)||!r.name)return block('Código o nombre inválido');
    if(codes.get(r.barcode).length>1)return block('Código duplicado en respaldo');
    if(!r.sale)return block('No es un producto de venta');
    const exact=links.get(r.barcode)||[];
    if(exact.length>1)return block('Código vinculado a varios productos');
    let target=exact[0];let match=target?'Código vinculado':'';
    if(!target&&Object.hasOwn(mappings,r.barcode)){
      const chosen=byId.get(mappings[r.barcode]);
      if(!chosen||chosen.axiloop_barcode||/^axiloop-/.test(chosen.source_key||''))return block('Vínculo manual no disponible');
      target=chosen;match='Vínculo manual · confirmar ficha';
    }
    if(!target){
      const same=currentNames.get(pair(r.brand,r.name))||[];
      if(same.length){
        if(same.length!==1||names.get(pair(r.brand,r.name)).length!==1||same[0].axiloop_barcode||/^axiloop-/.test(same[0].source_key||''))return block('Coincidencias de nombre/marca ambiguas');
        target=same[0];match='Nombre y marca exactos · confirmar vínculo';
      }
    }
    if(!r.active&&(!target||!hideInactive||match!=='Código vinculado'))return block('Inactivo en Axiloop');
    if(r.active&&(r.currency!=='USD'||r.price===null))return block(r.currency!=='USD'?'Moneda distinta de USD':'Precio de venta inválido o cero');
    const targetImage=image(target?.image_url)?target.image_url:'',picture=targetImage||r.image_url;
    // Si no hay coincidencia previa, por defecto las fichas nuevas quedan ocultas.
    // NaN y la ausencia de stock jamás se convierten en agotado.
    let status=target?.status||'hidden';
    const publicationRequested=publish&&picture&&(!target||(status==='hidden'&&target.id==='axiloop-'+r.barcode&&target.axiloop_barcode===r.barcode));
    if(!r.active)status='hidden';
    else if(stock&&r.stock!==null&&(status!=='hidden'||publicationRequested))
      status=r.stock>0?'available':'sold_out';
    else if(publicationRequested)status='available';
    if(!picture)status='hidden';
    const payload={
      name:target?.name||r.name,brand:target?.brand||r.brand,
      description:target?text(target.description):r.description,
      image_url:picture,image_path:targetImage?target?.image_path||null:null,
      source_key:target?(target.source_key||null):'axiloop-'+r.barcode,axiloop_barcode:r.barcode,
      area_id:target?.area_id||'',sort_order:target?.sort_order||0,
      notification_mode:target?.notification_mode||'none',status,
      price_usd:r.active?r.price:target?.price_usd??null
    };
    const changed=!target||target.axiloop_barcode!==r.barcode||target.price_usd!==payload.price_usd||target.status!==status||target.image_url!==picture;
    const action=target?(changed?'update':'same'):'new';
    return {...out,action,target:target?.id||'axiloop-'+r.barcode,before:target?productFingerprint(target):null,match,payload,missingPhoto:!picture,reason:target?match:'Nuevo producto'};
  });
  const conflicts=index(result.filter(r=>r.payload),r=>r.target);
  return result.map(r=>r.payload&&conflicts.get(r.target).length>1?{...r,action:'skip',payload:null,reason:'Varios códigos apuntan a la misma ficha'}:r);
}
