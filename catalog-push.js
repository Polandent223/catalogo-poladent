// Registro voluntario en una app Firebase aislada de las cuentas de administración.

const settings=globalThis.POLADENT_PUSH;
const button=document.getElementById('catalog-push-toggle');
const status=document.getElementById('catalog-push-status');
const group=document.getElementById('catalog-push-controls');
const intent='poladent-push-opt-in-v1', synced='poladent-push-synced-v1';
const on=()=>localStorage.getItem(intent)==='yes';
function explain(message){status.textContent=message;}
function render(){
 button.textContent=on()?'Desactivar avisos en el teléfono':'Activar avisos en el teléfono';
}
async function setup(){
 const pilot=settings?.pilot===true&&!settings.enabled;
 const pilotAccess=pilot&&(new URL(location.href).searchParams.get('pushpilot')==='1'||on());
 if((!settings?.enabled&&!pilotAccess) || !settings.vapidKey || !group)return;
 group.hidden=false;
 const note=document.querySelector('.catalog-news-footnote');
 if(note)note.textContent='El envío al teléfono requiere activar los avisos de este dispositivo.';
 if(!('Notification' in window)||!('serviceWorker' in navigator)){
  const ios=/iPhone|iPad|iPod/i.test(navigator.userAgent);
  explain(ios?'En iPhone, añade POLADENT a la pantalla de inicio y abre la aplicación instalada (iOS 16.4 o posterior).':'Este navegador no admite avisos mientras la aplicación está cerrada.');
  button.hidden=true;
  return;
 }
 const [{initializeApp},{getAuth,signInAnonymously},{getFirestore,doc,getDoc,setDoc,deleteDoc,serverTimestamp},{getMessaging,getToken,deleteToken,onMessage,isSupported}]=await Promise.all([
  import('https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js'),
  import('https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js'),
  import('https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js'),
  import('https://www.gstatic.com/firebasejs/12.19.0/firebase-messaging.js')
 ]);
 if(!await isSupported()){explain('Tu navegador no admite notificaciones push.');button.hidden=true;return;}
 const app=initializeApp(settings.firebase,'poladent-push-registration');
 const auth=getAuth(app),db=getFirestore(app),messaging=getMessaging(app);
 let workerRegistration;
 const root=new URL('./',location.href).href;
 const registration=async()=>{
  if(workerRegistration?.active)return workerRegistration;
  const reg=await navigator.serviceWorker.register('./catalog-push-sw.js',{scope:'./__poladent_push__/',updateViaCache:'none'});
  if(!reg.active){
   await new Promise((resolve,reject)=>{
    const worker=reg.installing||reg.waiting;
    if(!worker){reject(Error('No se pudo instalar el receptor de avisos.'));return;}
    const timeout=setTimeout(()=>{cleanup();reject(Error('El receptor de avisos tardó demasiado.'));},15000);
    function cleanup(){clearTimeout(timeout);worker.removeEventListener('statechange',check);}
    function check(){
     if(worker.state==='activated'){cleanup();resolve();}
     else if(worker.state==='redundant'){cleanup();reject(Error('No se pudo instalar el receptor de avisos.'));}
    }
    worker.addEventListener('statechange',check);
    check();
   });
  }
  if(!reg.active)throw Error('Receptor de avisos no activo.');
  workerRegistration=reg;
  return reg;
 };
 const identity=async()=>{
  await auth.authStateReady();
  if(auth.currentUser&&!auth.currentUser.isAnonymous)throw Error('Sesión de avisos inesperada.');
  return auth.currentUser||(await signInAnonymously(auth)).user;
 };
 async function enable(){
  const reg=await registration();
  const user=await identity();
  const token=await getToken(messaging,{vapidKey:settings.vapidKey,serviceWorkerRegistration:reg});
  if(!token)throw Error('No se pudo obtener el registro del teléfono.');
  const ref=doc(db,'catalogPushSubscribers',user.uid);
  const existing=await getDoc(ref);
  const fields={token,updated_at:serverTimestamp()};
  if(!existing.exists())fields.subscribed_at=serverTimestamp();
  try{await setDoc(ref,fields,{merge:true});}catch(error){
   if(pilot&&error?.code==='permission-denied'){
    explain('Dispositivo de prueba preparado. Copia este código para autorizarlo: '+user.uid);
    return;
   }
   throw error;
  }
  localStorage.setItem(intent,'yes');
  localStorage.setItem(synced,String(Date.now()));
  explain('Avisos activados en este dispositivo.');
 }
 async function disable(){
  await auth.authStateReady();
  if(auth.currentUser?.isAnonymous){
   await deleteDoc(doc(db,'catalogPushSubscribers',auth.currentUser.uid));
  }
  localStorage.removeItem(intent);
  localStorage.removeItem(synced);
  // La baja del registro ya evita envíos del servicio incluso si FCM necesita reintentar la limpieza.
  await deleteToken(messaging).catch(()=>{});
  explain('Avisos desactivados en este dispositivo.');
 }
 async function refresh(){
  if(!on())return;
  if(Notification.permission!=='granted'){
   // No presentar una autorización revocada como una suscripción activa.
   await disable();
   explain('El permiso de avisos del dispositivo está desactivado.');
  }else if(Date.now()-Number(localStorage.getItem(synced)||0)>=86400000){
   await enable();
  }else explain('Avisos activados en este dispositivo.');
 }
 render();
 button.disabled=false;
 explain(on()?'Comprobando el registro del dispositivo…':pilot?'Prueba privada de avisos de POLADENT. No se enviarán promociones masivas.':'Recibe novedades de productos aun cuando la app esté cerrada.');
 button.onclick=async()=>{
  button.disabled=true;
  try{
   if(on())await disable();
   else{
    // Solicitar permiso directamente en respuesta al gesto del usuario.
    const permission=Notification.permission==='granted'?'granted':await Notification.requestPermission();
    if(permission==='granted')await enable();
    else explain('No se concedió el permiso. Puedes revisar los ajustes de notificaciones de tu navegador.');
   }
  }catch(error){
   console.warn('No se completó la configuración de avisos:',error?.code||'unknown');
   explain('No se pudo completar la operación. Comprueba la conexión e inténtalo de nuevo.');
  }finally{render();button.disabled=false;}
 };
 onMessage(messaging,async payload=>{
  if(!on()||Notification.permission!=='granted')return;
  const reg=await registration();
  const message=globalThis.POLADENT_PUSH_SHARED.notification(payload.data,root);
  if(message)await reg.showNotification(message.title,message.options);
 });
 try{await refresh();}catch{explain('No se pudo verificar el registro de avisos. Vuelve a abrir la app con conexión.');}
 render();
}
setup().catch(()=>{if(group&&!group.hidden){explain('Avisos de teléfono no disponibles por ahora.');button.disabled=true;}});
