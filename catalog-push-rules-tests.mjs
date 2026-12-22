import fs from 'node:fs';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {doc,collection,getDoc,getDocs,setDoc,updateDoc,deleteDoc,serverTimestamp} from 'firebase/firestore';
const env=await initializeTestEnvironment({
 projectId:'demo-poladent-spark',
 firestore:{host:'127.0.0.1',port:8091,rules:fs.readFileSync('firestore.rules','utf8')}
});
try{
 const anon=id=>env.authenticatedContext(id,{firebase:{sign_in_provider:'anonymous'}}).firestore();
 const first=anon('push-first'),second=anon('push-second'),publicDb=env.unauthenticatedContext().firestore();
 const admin=env.authenticatedContext('chief',{firebase:{sign_in_provider:'password'}}).firestore();
 const payload=()=>({token:'test-token-'.repeat(8),subscribed_at:serverTimestamp(),updated_at:serverTimestamp()});
 const own=doc(first,'catalogPushSubscribers','push-first');
 await assertFails(setDoc(doc(publicDb,'catalogPushSubscribers','push-first'),payload()));
 await assertFails(setDoc(doc(second,'catalogPushSubscribers','push-first'),payload()));
 await assertFails(setDoc(doc(admin,'catalogPushSubscribers','chief'),payload()));
 await assertFails(setDoc(own,payload())); // Falta configuración: cerrado.
 await env.withSecurityRulesDisabled(async ctx=>{
  await setDoc(doc(ctx.firestore(),'catalogPushControl','settings'),{enabled:false,test_uid:'push-first'});
 });
 await assertFails(setDoc(doc(second,'catalogPushSubscribers','push-second'),payload()));
 await assertFails(setDoc(own,{...payload(),phone:'1234'}));
 await assertFails(setDoc(own,{...payload(),token:'short'}));
 await assertSucceeds(setDoc(own,payload()));
 await assertSucceeds(getDoc(own));
 await assertFails(getDoc(doc(second,'catalogPushSubscribers','push-first')));
 await assertFails(getDoc(doc(publicDb,'catalogPushSubscribers','push-first')));
 await assertFails(getDocs(collection(first,'catalogPushSubscribers')));
 await assertFails(getDocs(collection(admin,'catalogPushSubscribers')));
 await assertFails(updateDoc(own,{subscribed_at:serverTimestamp(),updated_at:serverTimestamp()}));
 await assertSucceeds(updateDoc(own,{token:'new-token-'.repeat(8),updated_at:serverTimestamp()}));
 await assertFails(deleteDoc(doc(second,'catalogPushSubscribers','push-first')));
 await env.withSecurityRulesDisabled(async ctx=>{
  await setDoc(doc(ctx.firestore(),'catalogPushControl','settings'),{enabled:true,registration_enabled:false});
 });
 await assertFails(updateDoc(own,{token:'paused-token-'.repeat(8),updated_at:serverTimestamp()}));
 await assertSucceeds(deleteDoc(own)); // La baja se mantiene disponible tras cerrar registros.
 await assertFails(setDoc(doc(second,'catalogPushSubscribers','push-second'),payload()));
 await env.withSecurityRulesDisabled(async ctx=>{
  await setDoc(doc(ctx.firestore(),'catalogPushControl','settings'),{enabled:true,registration_enabled:true});
 });
 await assertSucceeds(setDoc(doc(second,'catalogPushSubscribers','push-second'),payload()));
 await assertSucceeds(deleteDoc(doc(second,'catalogPushSubscribers','push-second')));
 await assertFails(setDoc(doc(first,'catalogPushControl','settings'),{enabled:true}));
 await assertFails(getDoc(doc(admin,'catalogPushControl','settings')));
 console.log('Aislamiento de registros de avisos, validación y baja voluntaria: OK.');
}finally{await env.cleanup();}
