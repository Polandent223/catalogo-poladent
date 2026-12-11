// Catálogo POLADENT: instalación nativa cuando el sistema lo permite.
// No podemos fijar íconos automáticamente ni prometer que se instaló sin confirmación del navegador.
(()=>{
 'use strict';
 const buttons=[...document.querySelectorAll('[data-install-catalog]')];
 const banner=document.getElementById('catalog-pwa-banner');
 const guide=document.getElementById('catalog-pwa-guide');
 const instructions=document.getElementById('catalog-pwa-instructions');
 const close=document.getElementById('catalog-pwa-close');
 const offline=document.getElementById('catalog-offline-alert');
 let pendingInstall=null,installConfirmed=false;
 const ua=navigator.userAgent||'';
 const ios=/iPhone|iPad|iPod/i.test(ua);
 const android=/Android/i.test(ua);
 const inApp=/WhatsApp|Instagram|FBAN|FBAV|Messenger|TikTok|; wv\)|\bwv\b/i.test(ua);
 const installed=()=>installConfirmed||window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
 function hideGuide(){guide.hidden=true}
 function showGuide(message){
  instructions.textContent=message;
  guide.hidden=false;
  guide.scrollIntoView?.({behavior:'smooth',block:'nearest'});
 }
 function updateDisplay(){
  const appInstalled=installed();
  if(banner)banner.hidden=appInstalled;
  for(const button of buttons)button.hidden=appInstalled;
 }
 function updateConnectivity(){if(offline)offline.hidden=navigator.onLine!==false}
 function instructionsForBrowser(){
  if(ios)return 'iPhone: abre catalogopoladent.com en Safari. Pulsa Compartir → Añadir a pantalla de inicio. Activa «Abrir como app» cuando aparezca y pulsa Añadir. Busca POLADENT en la pantalla de inicio o en la Biblioteca de apps. Aquí no se puede instalar automáticamente con un botón.';
  if(inApp)return 'Abre este enlace fuera de WhatsApp, Instagram o Facebook: menú ⋮ → «Abrir en Chrome» (Android) o «Abrir en Safari» (iPhone). Después abre el menú del navegador y elige «Instalar aplicación». No basta con abrir el enlace dentro de otra aplicación.';
  if(android)return 'Android: abre catalogopoladent.com directamente en Google Chrome. Toca ⋮ → «Instalar aplicación» y confirma «Instalar». Luego busca POLADENT en el cajón de aplicaciones o en la pantalla de inicio. Si solo aparece «Crear acceso directo», es una función del navegador, no una instalación completa.';
  return 'Computadora: abre el catálogo en Chrome o Microsoft Edge y elige «Instalar POLADENT» en el menú del navegador o en la barra de direcciones.';
 }
 async function installCatalog(){
  if(installed())return;
  if(inApp){
   showGuide(instructionsForBrowser());
   return;
  }
  if(pendingInstall){
   const prompt=pendingInstall;
   pendingInstall=null;
   try{
    await prompt.prompt();
    const choice=await prompt.userChoice;
    if(choice?.outcome==='accepted'){
     showGuide('Instalación solicitada. Confirma el cuadro de tu navegador; después busca POLADENT con el ícono del diente original. Si ya tenías la versión con letras PD, desinstálala y vuelve a instalarla para obtener el nuevo ícono.');
     return;
    }
    if(choice?.outcome==='dismissed'){
     showGuide('No se instaló porque cancelaste la confirmación. '+instructionsForBrowser());
     return;
    }
   }catch(error){console.warn('No se pudo abrir la confirmación de instalación:',error?.message);}
  }
  // Solo un gesto de la persona puede instalarla; no abrir otro sitio ni crear un falso APK.
  showGuide(instructionsForBrowser());
 }
 for(const button of buttons)button.addEventListener('click',installCatalog);
 close?.addEventListener('click',hideGuide);
 window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault();
  pendingInstall=event;
  for(const button of buttons)button.dataset.installReady='true';
 });
 window.addEventListener('appinstalled',()=>{
  installConfirmed=true;
  pendingInstall=null;
  hideGuide();
  updateDisplay();
 });
 window.addEventListener('online',updateConnectivity);
 window.addEventListener('offline',updateConnectivity);
 window.addEventListener('pageshow',()=>{updateDisplay();updateConnectivity()});
 updateDisplay();updateConnectivity();
 // El service worker sirve solo el aviso offline. Nunca almacena productos,
 // nombres, fotografías, precios, datos personales ni el administrador.
 if('serviceWorker' in navigator&&window.isSecureContext){
  window.addEventListener('load',()=>{
   navigator.serviceWorker.register('./catalog-sw.js',{scope:'./'})
    .then(reg=>reg.update().catch(()=>{}))
    .catch(error=>console.warn('Instalación sin conexión no disponible:',error?.message));
  });
 }
})();
