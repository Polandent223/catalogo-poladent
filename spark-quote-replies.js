// Respuestas del cliente: sólo WhatsApp hacia números públicos configurados por POLADENT.
// No se registra un pago ni se escribe en Firestore desde la página pública.
export function quoteReplyContacts(contacts){
 if(!Array.isArray(contacts))return [];
 const seen=new Set();
 return contacts.filter(entry=>{
  const phone=String(entry?.phone||'').replace(/[^0-9]/g,'');
  if(!/^[1-9][0-9]{7,14}$/.test(phone)||seen.has(phone))return false;
  seen.add(phone);return true;
 }).slice(0,5).map(entry=>({label:String(entry.label||'POLADENT').slice(0,55),phone:String(entry.phone).replace(/[^0-9]/g,'')}));
}
export function customerReplyURL(phone,reference,choice){
 const number=String(phone||'').replace(/[^0-9]/g,'');
 if(!/^[1-9][0-9]{7,14}$/.test(number))return '';
 if(!/^POL-[0-9]{8}-[A-F0-9]{8}$/.test(String(reference||'')))return '';
 if(!['accept','decline','change'].includes(choice))return '';
 const message=choice==='accept'
  ?'Hola, POLADENT Casa Dental. SÍ, ACEPTO continuar con la cotización comercial '+reference+'. Por favor confirmen la disponibilidad y el importe final antes de pagar.'
  :choice==='decline'
  ?'Hola, POLADENT Casa Dental. NO, GRACIAS. No deseo continuar con los productos de la cotización '+reference+'.'
  :'Hola, POLADENT Casa Dental. Quiero SOLICITAR CAMBIOS en la cotización '+reference+'. Por favor contáctenme para revisar cantidades o productos alternativos.';
 return 'https://wa.me/'+number+'?text='+encodeURIComponent(message);
}
