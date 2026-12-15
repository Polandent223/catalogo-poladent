import fs from 'node:fs';
import assert from 'node:assert/strict';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {doc,collection,getDoc,getDocs,query,where,setDoc,updateDoc,writeBatch,serverTimestamp} from 'firebase/firestore';
const env=await initializeTestEnvironment({
 projectId:'demo-poladent-spark',
 firestore:{host:'127.0.0.1',port:8091,rules:fs.readFileSync('firestore.rules','utf8')}
});
try{
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore();
  await setDoc(doc(db,'catalogAdmins','chief'),{active:true});
  await setDoc(doc(db,'sparkQuoteCodes','VEN-001'),{uid:'seller1',login_email:'ven-test@example.invalid',branch:'Valencia',active:true});
  await setDoc(doc(db,'sparkQuoteSellers','seller1'),{code:'VEN-001',name:'Prueba',branch:'Valencia',active:true});
  await setDoc(doc(db,'sparkQuoteCodes','VEN-002'),{uid:'seller2',login_email:'ven2-test@example.invalid',branch:'Maracay',active:true});
  await setDoc(doc(db,'sparkQuoteSellers','seller2'),{code:'VEN-002',name:'Prueba 2',branch:'Maracay',active:true});
 });
 const pub=env.unauthenticatedContext().firestore();
 const a=env.authenticatedContext('seller1').firestore();
 const b=env.authenticatedContext('seller2').firestore();
 const admin=env.authenticatedContext('chief').firestore();
 await assertSucceeds(getDoc(doc(pub,'sparkQuoteCodes','VEN-001')));
 await assertFails(getDocs(collection(pub,'sparkQuoteCodes')));
 await assertSucceeds(getDocs(collection(admin,'sparkQuoteCodes')));
 await assertFails(getDoc(doc(pub,'sparkQuoteSellers','seller1')));
 await assertFails(getDoc(doc(pub,'catalogAdmins','chief')));
 await assertFails(setDoc(doc(pub,'sparkQuoteCodes','VEN-003'),{uid:'attacker'}));
 await assertFails(setDoc(doc(a,'sparkQuoteSellers','seller1'),{active:true}));
 await assertSucceeds(getDoc(doc(a,'sparkQuoteSellers','seller1')));
 const id='POL-20261214-A1B2C3D4';
 const ref=doc(a,'sparkQuotes',id);
 await assertFails(getDoc(ref)); // Un documento todavía inexistente no puede leerse por privacidad.
 await assertSucceeds(setDoc(ref,{
  code:id,seller_uid:'seller1',seller_code:'VEN-001',branch:'Valencia',
  items:[{id:'sample',requested:2,confirmed:2}],status:'en_revision',
  revision:0,phone:'',note:'',created_at:serverTimestamp(),updated_at:serverTimestamp()
 }));
 await assertFails(setDoc(ref,{
  code:id,seller_uid:'seller1',seller_code:'VEN-001',branch:'Valencia',
  items:[{id:'sample',requested:2,confirmed:2}],status:'en_revision',
  revision:0,phone:'',note:'',created_at:serverTimestamp(),updated_at:serverTimestamp()
 })); // Crear de nuevo no debe sobrescribir la cotización inicial.
 await assertFails(getDoc(doc(b,'sparkQuotes',id)));
 await assertFails(getDocs(collection(pub,'sparkQuotes')));
 await assertSucceeds(getDocs(query(collection(a,'sparkQuotes'),where('seller_uid','==','seller1'),where('seller_code','==','VEN-001'))));
 await assertFails(getDoc(doc(pub,'sparkQuotes',id)));
 await assertSucceeds(getDoc(doc(admin,'sparkQuotes',id)));
 await assertSucceeds(updateDoc(ref,{
  items:[{id:'sample',requested:2,confirmed:1}],
  phone:'584121234567',note:'Disponible una unidad',status:'revisada',response_token:'a'.repeat(48),revision:1,updated_at:serverTimestamp()
 }));
 await assertSucceeds(setDoc(doc(pub,'sparkQuoteResponses',id),{
  reference:id,choice:'accept',token:'a'.repeat(48),closure:'',created_at:serverTimestamp()
 }));
 await assertSucceeds(getDoc(doc(pub,'sparkQuoteResponses',id)));
 await assertSucceeds(getDoc(doc(a,'sparkQuoteCancellationRequests',id)));
 await assertFails(getDoc(doc(b,'sparkQuoteCancellationRequests',id)));
 await assertFails(getDocs(collection(a,'sparkQuoteCancellationRequests')));
 await assertFails(setDoc(doc(b,'sparkQuoteCancellationRequests',id),{
  reference:id,seller_uid:'seller2',seller_code:'VEN-002',reason:'No hay existencias',created_at:serverTimestamp()
 }));
 await assertFails(setDoc(doc(a,'sparkQuoteCancellationRequests',id),{
  reference:id,seller_uid:'seller1',seller_code:'VEN-001',reason:'Corto',created_at:serverTimestamp()
 }));
 await assertSucceeds(setDoc(doc(a,'sparkQuoteCancellationRequests',id),{
  reference:id,seller_uid:'seller1',seller_code:'VEN-001',
  reason:'No hay disponibilidad del producto solicitado',created_at:serverTimestamp()
 }));
 await assertSucceeds(getDocs(collection(admin,'sparkQuoteCancellationRequests')));
 await assertSucceeds(getDoc(doc(a,'sparkQuotePaymentReports',id)));
 await assertFails(getDoc(doc(b,'sparkQuotePaymentReports',id)));
 await assertFails(getDocs(collection(a,'sparkQuotePaymentReports')));
 await assertFails(setDoc(doc(b,'sparkQuotePaymentReports',id),{
  reference:id,seller_uid:'seller2',seller_code:'VEN-002',payment_reference:'Transferencia 774422',created_at:serverTimestamp()
 }));
 await assertFails(setDoc(doc(a,'sparkQuotePaymentReports',id),{
  reference:id,seller_uid:'seller1',seller_code:'VEN-001',payment_reference:'bad',created_at:serverTimestamp()
 }));
 await assertSucceeds(setDoc(doc(a,'sparkQuotePaymentReports',id),{
  reference:id,seller_uid:'seller1',seller_code:'VEN-001',payment_reference:'Transferencia 774422',created_at:serverTimestamp()
 }));
 await assertSucceeds(getDocs(collection(admin,'sparkQuotePaymentReports')));
 await assertFails(updateDoc(doc(a,'sparkQuotePaymentReports',id),{payment_reference:'Falsificación posterior'}));
 await assertFails(setDoc(doc(a,'sparkQuotePaymentReports',id),{
  reference:id,seller_uid:'seller1',seller_code:'VEN-001',payment_reference:'Transferencia 888888',created_at:serverTimestamp()
 }));

 await assertFails(setDoc(doc(a,'sparkQuoteCancellationRequests',id),{
  reference:id,seller_uid:'seller1',seller_code:'VEN-001',
  reason:'Quiero sustituir el motivo anterior',created_at:serverTimestamp()
 }));
 await assertFails(updateDoc(doc(a,'sparkQuoteCancellationRequests',id),{
  reason:'Intento del vendedor de modificar el historial'
 }));
 await assertFails(updateDoc(ref,{status:'cancelada',updated_at:serverTimestamp()}));

 await assertFails(setDoc(doc(pub,'sparkQuoteResponses',id),{
  reference:id,choice:'decline',token:'a'.repeat(48),closure:'',created_at:serverTimestamp()
 }));
 await assertFails(updateDoc(ref,{
  note:'modificación posterior a aceptación',status:'revisada',response_token:'a'.repeat(48),
  revision:2,updated_at:serverTimestamp()
 }));
 await assertFails(updateDoc(doc(pub,'sparkQuoteResponses',id),{closure:'pagada'}));
 await assertSucceeds(updateDoc(doc(admin,'sparkQuoteResponses',id),{closure:'pagada'}));
 await assertFails(updateDoc(ref,{status:'pagada',revision:2,updated_at:serverTimestamp()}));
 await assertFails(updateDoc(ref,{seller_uid:'seller2',revision:2,updated_at:serverTimestamp()}));
 await assertFails(updateDoc(doc(b,'sparkQuotes',id),{status:'revisada'}));
 await assertSucceeds(updateDoc(doc(admin,'sparkQuotes',id),{status:'pagada',updated_at:serverTimestamp()}));
 await assertFails(updateDoc(ref,{status:'cancelada',revision:2,updated_at:serverTimestamp()}));
 // Pago confirmado por el vendedor: tres documentos deben cerrarse de forma atómica.
 const paidId='POL-20261215-BBCCDDEE';
 const paidQuote=doc(a,'sparkQuotes',paidId);
 const paidResponse=doc(pub,'sparkQuoteResponses',paidId);
 const paidReport=doc(a,'sparkQuotePaymentReports',paidId);
 await assertSucceeds(setDoc(paidQuote,{
  code:paidId,seller_uid:'seller1',seller_code:'VEN-001',branch:'Valencia',
  items:[{id:'sample',requested:2,confirmed:1}],status:'en_revision',
  revision:0,phone:'',note:'',created_at:serverTimestamp(),updated_at:serverTimestamp()
 }));
 await assertSucceeds(updateDoc(paidQuote,{
  phone:'584121234567',note:'Cliente pagador',status:'revisada',
  response_token:'b'.repeat(48),revision:1,updated_at:serverTimestamp()
 }));
 await assertSucceeds(setDoc(paidResponse,{
  reference:paidId,choice:'accept',token:'b'.repeat(48),closure:'',created_at:serverTimestamp()
 }));
 await assertFails(updateDoc(paidQuote,{status:'pagada',updated_at:serverTimestamp()}));
 await assertFails(updateDoc(paidResponse,{closure:'pagada'}));
 const batch=writeBatch(a);
 batch.set(paidReport,{
  reference:paidId,seller_uid:'seller1',seller_code:'VEN-001',
  payment_reference:'Transferencia 990011',created_at:serverTimestamp()
 });
 batch.update(doc(a,'sparkQuoteResponses',paidId),{closure:'pagada'});
 batch.update(paidQuote,{status:'pagada',updated_at:serverTimestamp()});
 await assertSucceeds(batch.commit());
 assert.equal((await getDoc(paidQuote)).data().status,'pagada');
 assert.equal((await getDoc(doc(a,'sparkQuoteResponses',paidId))).data().closure,'pagada');
 await assertFails(updateDoc(paidQuote,{status:'revisada',updated_at:serverTimestamp()}));
 await assertFails(updateDoc(paidQuote,{note:'Cambio posterior',updated_at:serverTimestamp()}));
 await assertFails(setDoc(doc(a,'sparkQuotePaymentReports',paidId),{
  reference:paidId,seller_uid:'seller1',seller_code:'VEN-001',
  payment_reference:'Transferencia modificada',created_at:serverTimestamp()
 }));
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore();
  await updateDoc(doc(db,'sparkQuoteCodes','VEN-001'),{uid:'replacement'});
  await setDoc(doc(db,'sparkQuoteSellers','replacement'),{code:'VEN-001',branch:'Valencia',active:true});
 });
 await assertFails(getDoc(doc(a,'sparkQuotes',id)));
 console.log('Spark: reglas de acceso, PIN rotado, aislamiento de vendedores y pago protegido.');
}finally{await env.cleanup()}