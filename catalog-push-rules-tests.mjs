import fs from 'node:fs';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {doc,collection,getDoc,getDocs,setDoc,updateDoc,deleteDoc,serverTimestamp,query,limit} from 'firebase/firestore';
const env=await initializeTestEnvironment({
 projectId:'demo-poladent-spark',
 firestore:{host:'127.0.0.1',port:8091,rules:fs.readFileSync('firestore.rules','utf8')}
});
try{
 const anon=id=>env.authenticatedContext(id,{firebase:{sign_in_provider:'anonymous'}}).firestore();
 const first=anon('push-first'),second=anon('push-second'),publicDb=env.unauthenticatedContext().firestore();
 const admin=env.authenticatedContext('chief',{firebase:{sign_in_provider:'password'}}).firestore();
 const dispatcher=env.authenticatedContext('push-dispatcher',{firebase:{sign_in_provider:'password'}}).firestore();
 const forged=anon('push-dispatcher');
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
 await assertFails(getDoc(doc(dispatcher,'catalogPushControl','settings'))); // No UID técnico autorizado.
 await env.withSecurityRulesDisabled(async ctx=>{
  const d=ctx.firestore();
  await updateDoc(doc(d,'catalogPushControl','settings'),{dispatcher_uid:'push-dispatcher'});
  await setDoc(doc(d,'catalogPushSubscribers','other-device'),payload());
  await setDoc(doc(d,'catalogProducts','private-product'),{name:'private',status:'hidden'});
  await setDoc(doc(d,'sparkQuotes','private-quote'),{phone:'excluded'});
 });
 await assertSucceeds(getDoc(doc(dispatcher,'catalogPushControl','settings')));
 await assertSucceeds(getDoc(doc(dispatcher,'catalogPushSubscribers','push-first')));
 await assertFails(getDoc(doc(dispatcher,'catalogPushSubscribers','other-device')));
 await assertFails(getDocs(query(collection(dispatcher,'catalogPushSubscribers'),limit(201))));
 await assertFails(getDoc(doc(forged,'catalogPushControl','settings')));
 await assertFails(getDoc(doc(dispatcher,'catalogProducts','private-product')));
 await assertFails(getDoc(doc(dispatcher,'sparkQuotes','private-quote')));
 await assertFails(setDoc(doc(dispatcher,'catalogPushControl','settings'),{enabled:true}));
 await assertFails(setDoc(doc(dispatcher,'catalogProducts','new'),{name:'No'}));
 await assertFails(setDoc(doc(dispatcher,'catalogPushSubscribers','test'),payload()));
 const event=doc(dispatcher,'catalogPushControl','event_'+'a'.repeat(40));
 const eventData=()=>({state:'started',started_at:serverTimestamp(),notice_kind:'general',general_id:'notice1'});
 await assertFails(setDoc(event,eventData()));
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
  await setDoc(doc(ctx.firestore(),'catalogPushControl','settings'),{enabled:true,registration_enabled:true,dispatcher_uid:'push-dispatcher'});
 });
 await assertSucceeds(setDoc(doc(second,'catalogPushSubscribers','push-second'),payload()));
 await assertSucceeds(getDocs(query(collection(dispatcher,'catalogPushSubscribers'),limit(201))));
 await assertFails(getDocs(collection(dispatcher,'catalogPushSubscribers')));
 await assertFails(getDocs(query(collection(dispatcher,'catalogPushSubscribers'),limit(202))));
 await assertSucceeds(getDoc(event));
 await assertFails(setDoc(event,{...eventData(),other:'private'}));
 await assertSucceeds(setDoc(event,eventData()));
 await assertFails(updateDoc(event,{state:'completed',finished_at:serverTimestamp(),sent:201,failed:0}));
 await assertSucceeds(updateDoc(event,{state:'completed',finished_at:serverTimestamp(),sent:1,failed:0}));
 await assertFails(updateDoc(event,{state:'failed',finished_at:serverTimestamp(),error_code:'retry'}));
 await assertFails(deleteDoc(event));
 await assertFails(setDoc(doc(dispatcher,'catalogPushControl','other'),eventData()));
 await assertSucceeds(deleteDoc(doc(second,'catalogPushSubscribers','push-second')));
 await assertFails(setDoc(doc(first,'catalogPushControl','settings'),{enabled:true}));
 await assertFails(getDoc(doc(admin,'catalogPushControl','settings')));
 console.log('Aislamiento de registros de avisos, validación y baja voluntaria: OK.');
}finally{await env.cleanup();}
