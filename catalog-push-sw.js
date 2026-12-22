// Worker reservado a avisos FCM: no intercepta solicitudes ni el catálogo offline.
importScripts('./catalog-push-config.js','./catalog-push-shared.js');
const ROOT=new URL('./',self.location.href);
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
if((self.POLADENT_PUSH?.enabled||self.POLADENT_PUSH?.pilot)&&self.POLADENT_PUSH.vapidKey){
 self.addEventListener('notificationclick',event=>{
  const target=self.POLADENT_PUSH_SHARED.destination(event.notification.data,ROOT.href);
  if(!target)return;
  event.stopImmediatePropagation();
  event.notification.close();
  event.waitUntil((async()=>{
   const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
   for(const client of windows){
    const url=new URL(client.url);
    if(url.origin===ROOT.origin&&(url.pathname===ROOT.pathname||url.pathname===ROOT.pathname+'index.html')){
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
  const message=self.POLADENT_PUSH_SHARED.notification(payload.data,ROOT.href);
  if(message)return self.registration.showNotification(message.title,message.options);
 });
}
