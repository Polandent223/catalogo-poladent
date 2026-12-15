// Metadatos de cliente en campo privado note, compatible con reglas Spark actuales.
// No cambia el esquema de Firestore ni expone nombre/teléfono en cotizaciones públicas.
const HEADER='[CLIENTE:';
export function normalizeCustomerName(name){
 return String(name||'').replace(/[\r\n\[\]<>\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,80);
}
export function splitPrivateNote(raw){
 const text=String(raw||'').slice(0,400);
 const match=/^\[CLIENTE:([^\]\r\n]{2,80})\](?:\n|$)/.exec(text);
 return match?{name:normalizeCustomerName(match[1]),note:text.slice(match[0].length)}:{name:'',note:text};
}
export function combinePrivateNote(name,note){
 const clean=normalizeCustomerName(name);
 const prefix=clean?HEADER+clean+']\n':'';
 return prefix+String(note||'').trim().slice(0,400-prefix.length);
}
