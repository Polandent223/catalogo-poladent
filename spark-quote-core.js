// POLADENT · Cotizaciones en Firebase Spark (sin Cloud Functions)
export const codePattern=/^VEN-[A-Z0-9]{3,12}$/;
export const referencePattern=/^POL-[0-9]{8}-[A-F0-9]{8}$/;
export const privateCode=code=>String(code||'').trim().toUpperCase();
export function safeString(value,max=300){return String(value??'').replace(/[\u0000-\u001f\u007f<>]/g,' ').trim().slice(0,max)}
export function validLines(lines){
 if(!Array.isArray(lines)||!lines.length||lines.length>20)throw Error('El pedido necesita de 1 a 20 productos.');
 const seen=new Set();
 return lines.map(x=>{
  const id=String(x?.id||'');
  const requested=Number(x?.requested??x?.quantity),confirmed=Number(x?.confirmed??requested);
  if(!/^[A-Za-z0-9_-]{1,140}$/.test(id)||!Number.isSafeInteger(requested)||requested<1||requested>9999||
   !Number.isSafeInteger(confirmed)||confirmed<0||confirmed>requested||seen.has(id))
   throw Error('Pedido inválido: revisa las cantidades.');
  seen.add(id);return {id,requested,confirmed};
 });
}
export function normalizeVenezuelanPhone(input){
 let phone=String(input||'').replace(/[\s()+.-]/g,'');
 if(/^0(412|414|416|424|426)\d{7}$/.test(phone))phone='58'+phone.slice(1);
 else if(/^(412|414|416|424|426)\d{7}$/.test(phone))phone='58'+phone;
 return /^[1-9]\d{7,14}$/.test(phone)?phone:null;
}
export function newQuoteReference(){
 const date=new Date().toISOString().slice(0,10).replace(/-/g,'');
 const bytes=new Uint8Array(4);crypto.getRandomValues(bytes);
 return 'POL-'+date+'-'+[...bytes].map(x=>x.toString(16).padStart(2,'0')).join('').toUpperCase();
}
export function sellerLoginEmail(code){
 // El usuario técnico no es una dirección de recuperación de correo.
 const random=new Uint8Array(12);crypto.getRandomValues(random);
 return privateCode(code).toLowerCase()+'-'+[...random].map(x=>x.toString(16).padStart(2,'0')).join('')+'@cuentas.catalogopoladent.com';
}
export function reviewedURL(code,items,note,branch='',responseToken='',customerName='',customerPhone=''){
 const lines=validLines(items);
 const url=new URL('cotizacion-gratis-revisada.html',location.href);
 const params=new URLSearchParams();
 params.set('ref',code);
 params.set('pedido',lines.map(p=>p.id+'='+p.confirmed).join(','));
 if(note)params.set('nota',safeString(note,200));
 if(['Valencia','Maracay'].includes(branch))params.set('sede',branch);
 if(/^[a-f0-9]{48}$/.test(responseToken))params.set('respuesta',responseToken);
 // Enlace personalizado enviado al cliente: sus datos quedan en el fragmento
 // (no en la ruta ni en Firestore público). No incluirlos en links genéricos.
 const name=safeString(customerName,80);
 const phone=normalizeVenezuelanPhone(customerPhone);
 if(name.length>=2)params.set('cliente',name);
 if(phone)params.set('telefono',phone);
 url.hash=params.toString();
 return url.href;
}
export function whatsappURL(phone,link,code){
 const num=normalizeVenezuelanPhone(phone);
 if(!num)throw Error('Escribe el WhatsApp del cliente con código de país.');
 const message=['Hola. Te escribe POLADENT Casa Dental sobre tu cotización.',
  'Referencia: '+code,
  'Ya revisamos la disponibilidad y las cantidades.',
  '¿Deseas continuar con estos productos?',
  'Abre este enlace para ver el precio y responder SÍ o NO:',
  link,
  'Tu respuesta quedará registrada. Este resumen no es factura fiscal.'].join('\n');
 return 'https://wa.me/'+num+'?text='+encodeURIComponent(message);
}

export function newResponseToken(){
 const random=new Uint8Array(24);crypto.getRandomValues(random);
 return [...random].map(v=>v.toString(16).padStart(2,'0')).join('');
}
