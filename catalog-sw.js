// POLADENT catálogo: siempre usar la red para datos, HTML y JS comerciales.
const CACHE='poladent-catalogo-offline-v1';
const BASE=new URL(self.registration.scope);
const OFFLINE_URL=new URL('app-offline.html',BASE).href;
self.addEventListener('install',event=>{
 event.waitUntil(caches.open(CACHE).then(cache=>cache.add(new Request(OFFLINE_URL,{cache:'reload'}))).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
 event.waitUntil(Promise.all([
  caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('poladent-catalogo-offline-')&&key!==CACHE).map(key=>caches.delete(key)))),
  self.clients.claim()
 ]));
});
self.addEventListener('fetch',event=>{
 const request=event.request;
 if(request.method!=='GET'||request.mode!=='navigate')return;
 const url=new URL(request.url);
 if(url.origin!==BASE.origin)return;
 // Nunca intervenir en administración, cotizaciones, cuenta ni páginas ajenas.
 if(url.pathname!==BASE.pathname&&url.pathname!==BASE.pathname+'index.html')return;
 event.respondWith(fetch(request,{cache:'no-store'}).catch(async()=>{
  const cache=await caches.open(CACHE);
  return (await cache.match(OFFLINE_URL))||Response.error();
 }));
});

// Mensajería opcional: conserva intacto el comportamiento offline existente.
// Registrar notificationclick ANTES de cargar el SDK de Messaging.
importScripts('./catalog-push-config.js','./catalog-push-shared.js');
if((self.POLADENT_PUSH?.enabled || self.POLADENT_PUSH?.pilot) && self.POLADENT_PUSH.vapidKey){
 self.addEventListener('notificationclick',event=>{
  const target=self.POLADENT_PUSH_SHARED.destination(event.notification.data,self.registration.scope);
  if(!target)return;
  event.stopImmediatePropagation();
  event.notification.close();
  event.waitUntil((async()=>{
   const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
   for(const client of windows){
    const url=new URL(client.url);
    if(url.origin===BASE.origin&&(url.pathname===BASE.pathname||url.pathname===BASE.pathname+'index.html')){
     try{const opened=await client.navigate(target);if(opened){await opened.focus();return;}}catch{}
    }
   }
   await self.clients.openWindow(target);
  })());
 });
 importScripts('https://www.gstatic.com/firebasejs/12.19.0/firebase-app-compat.js',
               'https://www.gstatic.com/firebasejs/12.19.0/firebase-messaging-compat.js');
 firebase.initializeApp(self.POLADENT_PUSH.firebase);
 firebase.messaging().onBackgroundMessage(payload=>{
  const message=self.POLADENT_PUSH_SHARED.notification(payload.data,self.registration.scope);
  if(message)return self.registration.showNotification(message.title,message.options);
 });
}
