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
