// Instalar el catálogo comercial como aplicación (sin copiar inventario ni precios).
(()=>{
 'use strict';
 const buttons=[...document.querySelectorAll('[data-install-catalog]')];
 const banner=document.getElementById('catalog-pwa-banner');
 const guide=document.getElementById('catalog-pwa-guide');
 const instructions=document.getElementById('catalog-pwa-instructions');
 const close=document.getElementById('catalog-pwa-close');
 const offline=document.getElementById('catalog-offline-alert');
 let pendingInstall=null;
 const installed=()=>window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
 function hideGuide(){guide.hidden=true}
 function showGuide(message){instructions.textContent=message;guide.hidden=false;guide.scrollIntoView({behavior:'smooth',block:'nearest'})}
 function updateDisplay(){const appInstalled=installed();if(banner)banner.hidden=appInstalled;for(const b of buttons)b.hidden=appInstalled}
 function updateConnectivity(){if(offline)offline.hidden=navigator.onLine!==false}
 async function installCatalog(){
  if(installed())return;
  if(pendingInstall){
   const prompt=pendingInstall;pendingInstall=null;
   try{
    await prompt.prompt();
    const response=await prompt.userChoice;
    if(response?.outcome==='accepted'){hideGuide();updateDisplay();return}
   }catch(error){console.warn('El navegador no mostró la instalación:',error?.message);}
  }
  if(/iPad|iPhone|iPod/.test(navigator.userAgent)){
   showGuide('iPhone: abre catalogopoladent.com en Safari, toca Compartir (cuadro con flecha) y elige «Añadir a pantalla de inicio»; después toca «Añadir».');
  }else if(/Android/i.test(navigator.userAgent)){
   showGuide('Android: abre catalogopoladent.com en Chrome. Toca el menú ⋮ y selecciona «Instalar aplicación» o «Añadir a pantalla de inicio».');
  }else{
   showGuide('En Chrome o Microsoft Edge, abre el menú del navegador y selecciona «Instalar POLADENT» o usa el símbolo de instalación de la barra de direcciones.');
  }
 }
 for(const button of buttons)button.addEventListener('click',installCatalog);
 close?.addEventListener('click',hideGuide);
 window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();pendingInstall=event;});
 window.addEventListener('appinstalled',()=>{pendingInstall=null;hideGuide();updateDisplay()});
 window.addEventListener('online',updateConnectivity);
 window.addEventListener('offline',updateConnectivity);
 window.addEventListener('pageshow',()=>{updateDisplay();updateConnectivity()});
 updateDisplay();updateConnectivity();
 // El service worker solo sirve una página de error cuando no existe conexión.
 // Nunca cachea productos, precios ni el administrador.
 if('serviceWorker' in navigator&&window.isSecureContext){
  window.addEventListener('load',()=>{
   navigator.serviceWorker.register('./catalog-sw.js',{scope:'./'})
    .then(reg=>reg.update().catch(()=>{}))
    .catch(error=>console.warn('Instalación sin conexión no disponible:',error?.message));
  });
 }
})();
