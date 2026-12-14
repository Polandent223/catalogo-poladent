// POLADENT: compartir el catálogo completo desde Android, iPhone y computadora.
// No usa seguimiento personal ni toca el inventario, el carrito o WhatsApp.
(()=>{
 'use strict';
 const button=document.getElementById('catalog-share-button');
 const feedback=document.getElementById('catalog-share-feedback');
 if(!button||!feedback)return;
 const catalogUrl='https://catalogopoladent.com/?catalogo=1';
 const shareData={
  title:'POLADENT Casa Dental · Catálogo',
  text:'Productos para tu consultorio y laboratorio dental. Explora el catálogo y solicita tu cotización por WhatsApp.',
  url:catalogUrl
 };
 let busy=false;
 async function copyCatalogLink(){
  try{
   if(typeof navigator.clipboard?.writeText!=='function')throw Error('Portapapeles no disponible');
   await navigator.clipboard.writeText(catalogUrl);
   feedback.textContent='✓ Enlace copiado. Puedes enviarlo a otro odontólogo.';
  }catch{
   if(typeof window.prompt==='function'){
    window.prompt('Copia el enlace del catálogo POLADENT:',catalogUrl);
    feedback.textContent='Enlace disponible para copiar y compartir.';
   }else feedback.textContent='Comparte este enlace: '+catalogUrl;
  }
 }
 button.addEventListener('click',async()=>{
  if(busy)return;
  busy=true;button.disabled=true;
  try{
   if(typeof navigator.share==='function'){
    try{
     await navigator.share(shareData);
     feedback.textContent='Menú de compartir finalizado.';
    }catch(error){
     if(error?.name==='AbortError')feedback.textContent='';
     else await copyCatalogLink();
    }
   }else await copyCatalogLink();
  }finally{busy=false;button.disabled=false;}
 });
})();
