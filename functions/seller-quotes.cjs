'use strict';
// Cotizaciones desde enlaces de WhatsApp. Toda autorización se valida en servidor.
// Firestore client rules NEVER expose seller records, sessions or quotes.
const crypto=require('node:crypto');
const {onCall,HttpsError}=require('firebase-functions/v2/https');
const H=crypto.createHash;
const safeText=(v,max=180)=>String(v||'').replace(/[\u0000-\u001f\u007f<>]/g,' ').trim().slice(0,max);
const digest=s=>H('sha256').update(s).digest('hex');
const money=n=>Number.isFinite(Number(n))?Math.round(Number(n)*100)/100:null;
const codeRE=/^VEN-[A-Z0-9]{3,12}$/;
const refRE=/^POL-[0-9]{8}-[A-F0-9]{8}$/;
const itemRE=/^[A-Za-z0-9_-]{1,140}$/;
const phoneRE=/^[1-9][0-9]{7,14}$/;
function normalizePhone(input){
 let value=String(input||'').replace(/[\s()+-]/g,'');
 if(/^0(412|414|416|424|426)\d{7}$/.test(value))value='58'+value.slice(1);
 if(/^(412|414|416|424|426)\d{7}$/.test(value))value='58'+value;
 return phoneRE.test(value)?value:'';
}
const branches=['Valencia','Maracay'];
const now=()=>Date.now();
const err=(code,msg)=>new HttpsError(code,msg);
const outError=e=>{if(e instanceof HttpsError)return e;console.error('Seller quotes:',e);return err('internal','No se pudo completar la operación.')};
const secret=()=>crypto.randomBytes(32).toString('base64url');
const stamp=()=>new Date().toISOString();
function validLines(raw){
 if(!Array.isArray(raw)||raw.length<1||raw.length>20)throw err('invalid-argument','Pedido inválido.');
 const used=new Set();
 return raw.map(l=>{
  const id=String(l?.id||''),quantity=Number(l?.quantity);
  if(!itemRE.test(id)||!Number.isSafeInteger(quantity)||quantity<1||quantity>9999||used.has(id))
    throw err('invalid-argument','Productos o cantidades inválidos.');
  used.add(id);return {id,quantity};
 });
}
function makeQuoteId(ref){
 // The reference is an identifier, not a credential. Public access requires a separate secret token.
 return ref;
}
function publicPayload(quote){
 return {code:quote.code,revision:quote.revision,branch:quote.branch,
  seller_code:quote.seller_code,status:quote.status,created_at:quote.created_at,
  updated_at:quote.updated_at,items:quote.items.map(p=>({
   id:p.id,name:p.name,brand:p.brand,requested:p.requested,confirmed:p.confirmed,
   unit_usd:p.unit_usd,subtotal_usd:p.subtotal_usd,subtotal_ves:p.subtotal_ves,
   availability:p.confirmed===0?'agotado':p.confirmed<p.requested?'parcial':'disponible'
  })),total_usd:quote.total_usd,total_ves:quote.total_ves,
  rate:quote.rate,rate_date:quote.rate_date,note:quote.note||''};
}
module.exports=({admin,store,requireAdmin})=>{
 const sellerRef=id=>store.doc('quoteSellers/'+id);
 const sessionRef=token=>store.doc('quoteSellerSessions/'+digest(token));
 const quoteRef=code=>store.doc('sellerQuotes/'+code);
 async function checkSession(token){
  if(!/^[\w-]{40,100}$/.test(String(token||'')))throw err('unauthenticated','Introduce tu código y PIN.');
  const snap=await sessionRef(token).get();
  const data=snap.data();
  if(!data||!data.expires_at||data.expires_at.toMillis()<now())
    throw err('unauthenticated','Tu sesión venció. Ingresa nuevamente.');
  const seller=await sellerRef(data.seller_id).get();
  if(!seller.exists||seller.data()?.active!==true||data.version!==seller.data()?.session_version)throw err('permission-denied','Acceso vencido o vendedor desactivado. Inicia sesión nuevamente.');
  return {id:data.seller_id,branch:seller.data().branch,token};
 }
 async function getQuoteOwned(code,seller){
  if(!refRE.test(code))throw err('invalid-argument','Referencia inválida.');
  const snap=await quoteRef(code).get();
  if(!snap.exists)throw err('not-found','Cotización no encontrada.');
  if(snap.data().seller_code!==seller.id)throw err('permission-denied','Esta cotización está asignada a otro vendedor.');
  return snap;
 }
 async function currentRate(){
  // Fail closed: never invent or reuse a stale BCV conversion.
  try{
   const res=await fetch('https://bcv.today/api/v1/rate.json',{headers:{Accept:'application/json'},signal:AbortSignal.timeout(5000)});
   if(!res.ok)return {rate:null,date:''};
   const raw=await res.json(),rate=Number(raw?.usd_ves),date=String(raw?.effective_date||'');
   if(!Number.isFinite(rate)||rate<=0||rate>100000||!/^20\d\d-\d\d-\d\d$/.test(date))return {rate:null,date:''};
   return {rate,date};
  }catch{return {rate:null,date:''}}
 }
 function totals(items,rate){
  const complete=items.filter(p=>p.confirmed>0).every(p=>p.unit_usd!==null);
  if(!complete)return {total_usd:null,total_ves:null};
  const cents=items.reduce((sum,p)=>sum+Math.round(p.unit_usd*100)*p.confirmed,0);
  return {total_usd:cents/100,total_ves:rate?Math.round(cents*rate)/100:null};
 }
 const opts={region:'us-central1',maxInstances:10};
 const sellerSetup=onCall({...opts,maxInstances:4},async req=>{
  try{
   await requireAdmin(req);
   const code=String(req.data?.code||'').trim().toUpperCase();
   const branch=String(req.data?.branch||'');
   const pin=String(req.data?.pin||'');
   const active=req.data?.active!==false;
   const name=safeText(req.data?.name,70);
   if(!name||name.length<2)throw err('invalid-argument','Indica el nombre del vendedor.');
   if(!codeRE.test(code)||!branches.includes(branch))throw err('invalid-argument','Código o sede inválidos.');
   if(pin && (pin.length<10||pin.length>64||!/^[\x21-\x7e]+$/.test(pin)))
    throw err('invalid-argument','El PIN debe tener entre 10 y 64 caracteres sin espacios.');
   const existing=await sellerRef(code).get();
   if(!pin&&!existing.exists)throw err('invalid-argument','Debes definir un PIN seguro para el nuevo vendedor.');
   const patch={branch,active,name,updated_at:stamp(),
    session_version:pin||existing.data()?.active!==active||existing.data()?.branch!==branch
     ?crypto.randomBytes(16).toString('hex'):(existing.data()?.session_version||crypto.randomBytes(16).toString('hex'))};
   if(pin){
    const salt=crypto.randomBytes(16).toString('hex');
    patch.salt=salt;
    patch.pin_hash=crypto.pbkdf2Sync(pin,salt,210000,32,'sha256').toString('hex');
    patch.failed=0;patch.lock_until=0;
   }
   await sellerRef(code).set(patch,{merge:true});
   return {code,branch,name,active};
  }catch(e){throw outError(e)}
 });
 const adminSellers=onCall({...opts,maxInstances:4},async req=>{
  try{
   await requireAdmin(req);
   const docs=await store.collection('quoteSellers').limit(100).get();
   return {sellers:docs.docs.map(d=>({code:d.id,name:d.data().name||d.id,
    branch:d.data().branch,active:d.data().active===true,
    updated_at:d.data().updated_at||''})).sort((a,b)=>a.code.localeCompare(b.code))};
  }catch(e){throw outError(e)}
 });
 const sellerLogin=onCall(opts,async req=>{
  try{
   const code=String(req.data?.code||'').trim().toUpperCase();
   const pin=String(req.data?.pin||'');
   if(!codeRE.test(code)||!pin||pin.length>64)throw err('unauthenticated','Credenciales incorrectas.');
   const sref=sellerRef(code),snap=await sref.get(),data=snap.data();
   if(!data||data.active!==true)throw err('unauthenticated','Credenciales incorrectas.');
   if((data.lock_until||0)>now())throw err('resource-exhausted','Acceso temporalmente bloqueado.');
   const expected=Buffer.from(data.pin_hash||'','hex');
   const actual=crypto.pbkdf2Sync(pin,data.salt,210000,32,'sha256');
   const good=expected.length===32&&crypto.timingSafeEqual(expected,actual);
   if(!good){
    await store.runTransaction(async tx=>{
     const latest=await tx.get(sref),record=latest.data()||{};
     const count=Math.min(10,(record.failed||0)+1);
     tx.update(sref,{failed:count,lock_until:count>=5?now()+30*60*1000:0});
    });
    throw err('unauthenticated','Credenciales incorrectas.');
   }
   await sref.update({failed:0,lock_until:0});
   const token=secret(),expires=now()+8*60*60*1000;
   await sessionRef(token).create({seller_id:code,created_at:admin.firestore.Timestamp.now(),
    expires_at:admin.firestore.Timestamp.fromMillis(expires),version:data.session_version});
   return {token,code,name:data.name||code,branch:data.branch,expires_at:new Date(expires).toISOString()};
  }catch(e){throw outError(e)}
 });
 const sellerOpen=onCall(opts,async req=>{
  try{
   const seller=await checkSession(req.data?.token);
   const code=String(req.data?.code||'');
   if(!refRE.test(code))throw err('invalid-argument','Referencia no válida.');
   const requested=validLines(req.data?.items);
   const ref=quoteRef(makeQuoteId(code));
   const existing=await ref.get();
   if(existing.exists){
    const q=existing.data();
    if(q.seller_code!==seller.id)throw err('permission-denied','Otro vendedor ya tiene esta cotización.');
    return {quote:publicPayload(q),phone:q.phone||''};
   }
   const catalog=await Promise.all(requested.map(x=>store.doc('catalogPublic/'+x.id).get()));
   const items=requested.map((x,i)=>{
    const data=catalog[i].data();
    if(!data||!['available','sold_out'].includes(data.status)||!data.name)
      throw err('failed-precondition','Un producto ya no está disponible en el catálogo.');
    const raw=Number(data.price_usd);
    const unit=data.price_usd!==null&&data.price_usd!==undefined&&data.price_usd!==''&&Number.isFinite(raw)&&raw>0?money(raw):null;
    return {id:x.id,name:safeText(data.name,120),brand:safeText(data.brand,80),
      requested:x.quantity,confirmed:data.status==='available'?x.quantity:0,unit_usd:unit,subtotal_usd:unit===null?null:money(unit*(data.status==='available'?x.quantity:0)),subtotal_ves:null};
   });
   const date=stamp();
   const initial=totals(items,null);
   const q={code,seller_code:seller.id,branch:seller.branch,phone:'',status:'en_revision',
    revision:0,items,rate:null,rate_date:'',total_usd:initial.total_usd,total_ves:null,
    note:'',created_at:date,updated_at:date,history:[],share_hash:null};
   try{await ref.create(q)}catch(e){
    if(e.code===6||String(e.message).includes('ALREADY_EXISTS'))throw err('aborted','El pedido fue abierto simultáneamente. Vuelve a abrir el enlace.');
    throw e;
   }
   return {quote:publicPayload(q),phone:''};
  }catch(e){throw outError(e)}
 });
 const sellerSave=onCall(opts,async req=>{
  try{
   const seller=await checkSession(req.data?.token),code=String(req.data?.code||'');
   const snap=await getQuoteOwned(code,seller),previous=snap.data();
   if(['pagada','entregada','cancelada'].includes(previous.status))throw err('failed-precondition','Esta operación está cerrada; solicita autorización al administrador.');
   const expected=Number(req.data?.revision);
   if(!Number.isInteger(expected)||expected!==previous.revision)throw err('aborted','La cotización cambió. Actualiza antes de editar.');
   const changes=req.data?.items;
   if(!Array.isArray(changes)||changes.length!==previous.items.length)
     throw err('invalid-argument','Lista de productos inválida.');
   const items=previous.items.map((p,i)=>{
    const change=changes[i],confirmed=Number(change?.confirmed);
    if(change?.id!==p.id||!Number.isSafeInteger(confirmed)||confirmed<0||confirmed>p.requested)
      throw err('invalid-argument','Cantidad confirmada inválida.');
    return {...p,confirmed,subtotal_usd:p.unit_usd===null?null:money(p.unit_usd*confirmed)};
   });
   const phone=normalizePhone(req.data?.phone);
   if(!phone)throw err('invalid-argument','Escribe el teléfono del cliente con código de país.');
   const note=safeText(req.data?.note,400);
   const {rate,date}=await currentRate();
   const {total_usd,total_ves}=totals(items,rate);
   const priced=items.map(p=>({...p,subtotal_ves:p.subtotal_usd!==null&&rate?money(p.subtotal_usd*rate):null}));
   const token=secret(),next=expected+1,updated=stamp();
   const history=[...(previous.history||[]),{
     revision:next,at:updated,seller_code:seller.id,status:'revisada',
     items:priced,total_usd,total_ves,rate,rate_date:date,note
   }].slice(-50);
   const patch={items:priced,total_usd,total_ves,rate,rate_date:date,note,phone,
    share_hash:digest(token),revision:next,history,status:'revisada',updated_at:updated};
   await store.runTransaction(async tx=>{
    const fresh=await tx.get(quoteRef(code));
    if(fresh.data()?.revision!==expected||fresh.data()?.seller_code!==seller.id)
      throw err('aborted','Otro cambio ocurrió; vuelve a abrir el pedido.');
    tx.update(quoteRef(code),patch);
   });
   return {quote:publicPayload({...previous,...patch}),share_token:token,phone};
  }catch(e){throw outError(e)}
 });
 const publicView=onCall(opts,async req=>{
  try{
   const code=String(req.data?.code||''),token=String(req.data?.share_token||'');
   if(!refRE.test(code)||!/^[\w-]{40,100}$/.test(token))throw err('not-found','Enlace no válido.');
   const snap=await quoteRef(code).get();
   if(!snap.exists||snap.data()?.share_hash!==digest(token))throw err('not-found','Este enlace ya no está vigente.');
   return {quote:publicPayload(snap.data())};
  }catch(e){throw outError(e)}
 });
 const sellerStatus=onCall(opts,async req=>{
  try{
   const seller=await checkSession(req.data?.token),code=String(req.data?.code||'');
   if(!refRE.test(code))throw err('invalid-argument','Referencia inválida.');
   const status=String(req.data?.status||'');
   if(!['aceptada','pago_pendiente','pago_por_verificar','cancelada'].includes(status))
    throw err('invalid-argument','Estado no autorizado para vendedor.');
   await store.runTransaction(async tx=>{
    const ref=quoteRef(code),snap=await tx.get(ref),old=snap.data();
    if(!old||old.seller_code!==seller.id)throw err('permission-denied','Esta cotización pertenece a otro vendedor.');
    if(old.revision<1)throw err('failed-precondition','Revisa la cotización antes de cambiar el estado.');
    if(['pagada','entregada','cancelada'].includes(old.status))
      throw err('failed-precondition','La venta ya está cerrada.');
    const updated=stamp();
    tx.update(ref,{status,updated_at:updated,
     status_history:admin.firestore.FieldValue.arrayUnion({
      status,at:updated,actor:seller.id,role:'seller'
     })});
   });
   return {status};
  }catch(e){throw outError(e)}
 });
 const adminStatus=onCall(opts,async req=>{
  try{
   const code=String(req.data?.code||''),status=String(req.data?.status||'');
   if(!refRE.test(code)||!['pagada','entregada','cancelada'].includes(status))
    throw err('invalid-argument','Datos inválidos.');
   await requireAdmin(req);
   await store.runTransaction(async tx=>{
    const ref=quoteRef(code),snap=await tx.get(ref),old=snap.data();
    if(!old||old.revision<1)throw err('not-found','Cotización no encontrada.');
    if(old.status==='entregada'||old.status==='cancelada')
      throw err('failed-precondition','Operación finalizada; no puede modificarse.');
    if(status==='entregada'&&old.status!=='pagada')
      throw err('failed-precondition','Verifica el pago antes de confirmar la entrega.');
    if(status==='pagada'&&old.status==='pagada')return;
    if(status==='cancelada'&&old.status==='pagada')
      throw err('failed-precondition','Una venta pagada necesita una devolución formal.');
    const updated=stamp();
    tx.update(ref,{status,updated_at:updated,
     status_history:admin.firestore.FieldValue.arrayUnion({
      status,at:updated,actor:req.auth.uid,role:'admin'
     })});
   });
   return {status};
  }catch(e){throw outError(e)}
 });
 const adminReassign=onCall({...opts,maxInstances:4},async req=>{
  try{
   await requireAdmin(req);
   const code=String(req.data?.code||''),newSeller=String(req.data?.seller_code||'').toUpperCase();
   if(!refRE.test(code)||!codeRE.test(newSeller))throw err('invalid-argument','Referencia o vendedor inválido.');
   const ref=quoteRef(code),target=sellerRef(newSeller);
   const outcome=await store.runTransaction(async tx=>{
    const [qSnap,sSnap]=await Promise.all([tx.get(ref),tx.get(target)]);
    const quote=qSnap.data(),seller=sSnap.data();
    if(!quote)throw err('not-found','Cotización no encontrada.');
    if(!seller||seller.active!==true||!branches.includes(seller.branch))
      throw err('failed-precondition','El vendedor de destino no está activo.');
    if(['pagada','entregada','cancelada'].includes(quote.status))
      throw err('failed-precondition','No se puede reasignar una venta cerrada.');
    if(quote.seller_code===newSeller)return {changed:false,code,branch:quote.branch,seller_code:newSeller};
    const updated=stamp();
    tx.update(ref,{
      seller_code:newSeller,branch:seller.branch,updated_at:updated,
      assignment_history:admin.firestore.FieldValue.arrayUnion({
       at:updated,from_seller:quote.seller_code,to_seller:newSeller,
       from_branch:quote.branch,to_branch:seller.branch,actor:req.auth.uid
      })
    });
    return {changed:true,code,branch:seller.branch,seller_code:newSeller};
   });
   return outcome;
  }catch(e){throw outError(e)}
 });
 const adminOverview=onCall(opts,async req=>{
  try{
   await requireAdmin(req);
   const snaps=await store.collection('sellerQuotes').orderBy('updated_at','desc').limit(200).get();
   return {quotes:snaps.docs.map(doc=>{const d=doc.data();return {
    code:d.code,branch:d.branch,seller_code:d.seller_code,revision:d.revision,
    status:d.status,total_usd:d.total_usd,total_ves:d.total_ves,updated_at:d.updated_at
   }})};
  }catch(e){throw outError(e)}
 });
 return {sellerSetup,adminSellers,sellerLogin,sellerOpen,sellerSave,publicView,sellerStatus,adminStatus,adminReassign,adminOverview};
};
