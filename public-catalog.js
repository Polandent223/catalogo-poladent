import {loadPublicCatalog} from './catalog-public-data.js';
import {readLivePricing,applyLivePricing,LIVE_PRICING_POLL_MS} from './catalog-live-pricing.js?v=20261201-productos-rapidos1';
import {normalizeInstagramProfiles} from './instagram-links.js';
import {loadPublicSnapshot,restoreLocallyVerifiedCatalog,saveLocallyVerifiedCatalog} from './catalog-public-snapshot.js';
import {loadEmergencyCatalog} from './catalog-emergency.js';
import {cloudinaryImage,setCardImage} from './catalog-images.js';
import {whatsappInquiryURL} from './contact-links.js';
import {normalizeStorefront,STORE_THEMES,visibleBrandNames,selectFeaturedProducts} from './storefront-settings.js?v=20261126-destacados-pc1';
import {QUICK_AREAS,quickAreaCounts,quickAreasForProduct} from './catalog-quick-search.js';
import {bannerImageForViewport} from './banner-slides.js';
import {fetchBcvRate,cleanUSD,formatUSD,formatVES,formatBcvRate,convertVES} from './catalog-pricing.js';
import {CART_LIMIT,CART_STORAGE_KEY,cartQuantity,normalizeCartLines,addCartLine,updateCartLine,removeCartLine,cartTotals,cartFinancials,cartSummaryURL,cartWhatsAppURL} from './quote-cart.js';

// El catálogo público lee únicamente catalogPublic, sin los SDK de Auth y Storage.
const $=selector=>document.querySelector(selector);
const grid=$('#products'), status=$('#catalog-status'),search=$('#product-search'),
  brand=$('#brand-filter'),available=$('#available'),more=$('#more'),dialog=$('#detail'),
  shortcuts=$('#brand-shortcuts'),brandsToggle=$('#brands-show-more'),copyBrand=$('#copy-brand'),hero=$('#brand-hero'),
  back=$('#brand-back-cover');
const labels={available:'Disponible',sold_out:'Agotado'};
let products=[],profiles=[],contacts=[],instagramProfiles=[],shareIds=new Set(),searchIndex=new Map();
let pricingEnabled=false,bcvRate=null,emergencyFallback=false;
let snapshotPriceWarning=false,snapshotCapturedAt='';
let lastLivePricingCheck=0,livePricingInFlight=false;
let customerPortalEnabled=false,customerAPI=null;
let alreadyQuotedIds=new Set();
let brandsExpanded=false;
const previewStorefront=new URLSearchParams(location.search).get('vista')==='1';
const requestedPreviewTheme=previewStorefront ? new URLSearchParams(location.search).get('tema') : null;
let storefrontSettings=null,storefrontDraft=null;
let selected=null,filtered=[],limit=12,searchTimer=0,activeQuickArea='';
let currentQuickAreas=QUICK_AREAS,currentQuickAuto=true;
let cartLines=[],catalogLoaded=false;
const normalize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function legacy(){
  if(typeof paginas==='undefined')return [];
  return paginas.filter(p=>![1,16,30].includes(p.pagina))
    .map(p=>({id:'adalta-'+p.pagina,name:p.nombre,brand:'ADALTA',
      image_url:p.archivo,status:'available',description:'',sort_order:p.pagina}));
}
function element(tag,value,className){
  const item=document.createElement(tag);
  if(value!==undefined&&value!==null)item.textContent=value;
  if(className)item.className=className;
  return item;
}
function imageUrl(value){
  try{const u=new URL(value,location.href);return ['https:','http:'].includes(u.protocol)?u.href:'';}
  catch{return '';}
}
function brandUrl(name) {
  const url=new URL(location.href);
  url.searchParams.delete('marca');
  if(name)url.searchParams.set('marca',name);
  url.hash='';
  return url.href;
}
function productUrl(p) {
  const url=new URL('./',location.href);
  url.searchParams.set('marca',p.brand);
  url.hash='producto='+encodeURIComponent(p.id);
  return url.href;
}
function shareProductUrl(p) {
  return shareIds.has(String(p.id))
    ? new URL('share/'+encodeURIComponent(p.id)+'/',import.meta.url).href
    : productUrl(p);
}
async function loadShareManifest() {
  try {
    const response=await fetch(new URL('share/manifest.json',import.meta.url),{
      cache:'no-cache',signal:AbortSignal.timeout(7500)});
    if(!response.ok)return new Set();
    const data=await response.json();
    return new Set(Array.isArray(data.ids)?data.ids.filter(id=>typeof id==='string'):[]);
  }catch{return new Set();}
}
function drawBrands(){
  const counts=new Map();
  for(const product of products)counts.set(product.brand,(counts.get(product.brand)||0)+1);
  const names=[...new Set([...counts.keys(),...profiles.map(p=>p.name)])].sort();
  // Solo se enseñan al inicio las marcas marcadas en Diseño del catálogo.
  // La selección activa sigue a la vista incluso si no está destacada.
  const settings=normalizeStorefront(storefrontDraft||storefrontSettings);
  const featured=new Set(settings.featured_brands);
  const visible=visibleBrandNames(names,settings.featured_brands,brand.value,brandsExpanded);
  const fragment=document.createDocumentFragment();
  for(const name of visible){
    const button=element('button',null,'brand-shortcut');
    button.type='button';
    const label=element('span',null,'brand-shortcut-label');
    label.append(element('strong',name),element('small',(counts.get(name)||0)+' productos'));
    button.append(label);
    button.setAttribute('aria-label','Ver productos de '+name);
    button.setAttribute('aria-pressed',String(brand.value===name));
    const p=profiles.find(x=>x.name===name);
    if(p?.logo_url) {
      const img=element('img');img.src=cloudinaryImage(imageUrl(p.logo_url),120);
      img.alt='';img.width=26;img.height=26;img.loading='lazy';img.decoding='async';
      button.prepend(img);
    }
    button.addEventListener('click',()=>selectBrand(name));
    if(brand.value===name)button.classList.add('active');
    fragment.append(button);
  }
  shortcuts.replaceChildren(fragment);
  shortcuts.classList.toggle('expanded',brandsExpanded);
  brandsToggle.hidden=names.length===0;
  brandsToggle.disabled=names.length<=names.filter(name=>featured.has(name)).length;
  brandsToggle.querySelector('.brands-show-more-text').textContent=brandsExpanded
    ?'Mostrar solo marcas destacadas'
    :brandsToggle.dataset.collapseLabel||'Explora todas nuestras marcas';
  brandsToggle.setAttribute('aria-expanded',String(brandsExpanded));
  copyBrand.hidden=!brand.value;
}
function renderBrandHero(){
  // El botón comparte la ficha de la marca: jamás ocupa otra fila arriba.
  if(hero.contains(copyBrand))$('.brands-heading').append(copyBrand);
  hero.replaceChildren();
  back.replaceChildren();
  hero.hidden=!brand.value;
  back.hidden=true;
  if(!brand.value)return;
  const name=brand.value,profile=profiles.find(p=>p.name===name);
  const main=element('div',null,'brand-hero-content');
  main.classList.toggle('brand-hero-with-logo',Boolean(profile?.logo_url));
  if(profile?.cover_url) {
    const cover=element('img',null,'brand-hero-cover');
    cover.src=cloudinaryImage(imageUrl(profile.cover_url),1440);
    cover.alt='Portada de '+name;cover.loading='eager';cover.decoding='async';
    hero.append(cover);
  }
  if(profile?.logo_url){
    const logo=element('img',null,'brand-hero-logo');
    logo.src=cloudinaryImage(imageUrl(profile.logo_url),420);
    logo.alt='Logotipo original de '+name;
    main.append(logo);
  }
  main.append(element('p','CATÁLOGO POR MARCA','eyebrow'),element('h2',name));
  if(profile?.tagline)main.append(element('p',profile.tagline,'brand-hero-tagline'));
  main.append(element('p',profile?.description||'Odontología y laboratorio dental.','brand-hero-description'));
  const meta=element('div',null,'brand-hero-meta');
  const total=products.filter(p=>p.brand===name).length;
  meta.append(element('span',total+' producto'+(total===1?'':'s')));
  const reset=element('button','Ver todas las marcas','brand-hero-reset');
  reset.type='button';reset.addEventListener('click',()=>selectBrand(''));
  copyBrand.textContent='Copiar enlace';
  copyBrand.title='Copiar enlace de la marca '+name;
  meta.append(reset,copyBrand);main.append(meta);hero.append(main);
  if(profile?.back_cover_url){
    const finish=element('div',null,'brand-back-message');
    finish.append(element('p','CATÁLOGO DE '+name,'eyebrow'),
      element('h2','Gracias por explorar '+name));
    finish.append(element('p',contacts.length
      ? '¿Te interesa algún producto? Abre su ficha y consulta directamente con nuestro equipo por WhatsApp.'
      : 'Explora nuestros productos y descubre las opciones de odontología y laboratorio dental.'));
    const img=element('img');
    img.src=cloudinaryImage(imageUrl(profile.back_cover_url),900);
    img.alt='Contraportada de '+name;img.loading='lazy';img.decoding='async';
    back.append(finish,img);
  }
}


function renderPremiumSections(values,active){
  const premium=active&&['premium-confianza','premium-compacta'].includes(values.theme);
  renderInstagramProfiles(premium);
  const about=$('#premium-about'),steps=$('#premium-steps'),closing=$('#premium-closing');
  about.hidden=!(premium&&values.about_enabled);
  steps.hidden=!(premium&&values.steps_enabled);
  closing.hidden=!premium;
  if(!premium)return;
  if(values.about_enabled){
    $('#premium-about-title').textContent=values.about_title;
    $('#premium-about-text').textContent=values.about_text;
    const benefits=$('#premium-benefits');benefits.replaceChildren();
    const symbols=['⌂','🛒','▣','◉'];
    values.benefit_items.forEach((item,index)=>{
      const card=element('article',null,'premium-benefit');
      const icon=element('span',symbols[index],'premium-benefit-icon');
      icon.setAttribute('aria-hidden','true');
      card.append(icon,element('h3',item.title),element('p',item.text));benefits.append(card);
    });
  }
  if(values.steps_enabled){
    $('#premium-steps-title').textContent=values.steps_title;
    const grid=$('#premium-steps-grid');grid.replaceChildren();
    values.steps.forEach((item,index)=>{
      const card=element('article',null,'premium-step');
      card.append(element('span',String(index+1),'premium-step-number'),
        element('h3',item.title),element('p',item.text));
      grid.append(card);
    });
  }
  $('#premium-closing-title').textContent=values.closing_title;
  $('#premium-closing-text').textContent=values.closing_text;
  const link=$('#premium-closing-whatsapp');
  const phone=values.locations.find(x=>x.phone)?.phone||contacts[0]?.phone||'';
  link.hidden=!phone;
  if(phone)link.href='https://wa.me/'+phone;
  else link.removeAttribute('href');
}
// Galería pública: solo URLs HTTPS ya aprobadas por normalizeStorefront.
const locationViewer=$('#location-photo-dialog');
let locationViewerPhotos=[],locationViewerIndex=0,locationViewerName='';
function showLocationViewerPhoto(index){
  if(!locationViewerPhotos.length)return;
  locationViewerIndex=(index+locationViewerPhotos.length)%locationViewerPhotos.length;
  const item=locationViewerPhotos[locationViewerIndex];
  const full=$('#location-photo-full');
  full.src=item.url;full.alt=item.alt;
  $('#location-photo-count').textContent='Fotografía '+(locationViewerIndex+1)+' de '+locationViewerPhotos.length;
  const thumbs=$('#location-photo-thumbs');
  for(const [i,button] of [...thumbs.children].entries()){
    button.setAttribute('aria-pressed',String(i===locationViewerIndex));
    if(i===locationViewerIndex)button.setAttribute('aria-current','true');
    else button.removeAttribute('aria-current');
  }
}
function openLocationViewer(location,photos,index=0){
  if(!photos.length)return;
  if(locationViewer.open)locationViewer.close();
  locationViewerName=location.name;
  locationViewerPhotos=photos;
  $('#location-photo-title').textContent=locationViewerName;
  const thumbs=$('#location-photo-thumbs');thumbs.replaceChildren();
  for(const [i,item] of photos.entries()){
    const button=element('button',null,'location-photo-thumb');
    button.type='button';button.setAttribute('aria-label','Ver fotografía '+(i+1)+' de '+locationViewerName);
    const image=element('img');image.src=item.url;image.alt='';
    image.loading='lazy';image.decoding='async';
    button.append(image);button.addEventListener('click',()=>showLocationViewerPhoto(i));
    thumbs.append(button);
  }
  $('#location-photo-prev').hidden=photos.length===1;
  $('#location-photo-next').hidden=photos.length===1;
  thumbs.hidden=photos.length===1;
  showLocationViewerPhoto(index);
  locationViewer.showModal();
  $('#location-photo-close').focus();
}
$('#location-photo-close').addEventListener('click',()=>locationViewer.close());
$('#location-photo-prev').addEventListener('click',()=>showLocationViewerPhoto(locationViewerIndex-1));
$('#location-photo-next').addEventListener('click',()=>showLocationViewerPhoto(locationViewerIndex+1));
locationViewer.addEventListener('keydown',event=>{
  if(event.key==='ArrowLeft'||event.key==='ArrowRight'){
    event.preventDefault();
    showLocationViewerPhoto(locationViewerIndex+(event.key==='ArrowRight'?1:-1));
  }
});
let viewerTouchStart=null;
$('#location-photo-full').addEventListener('touchstart',event=>{
  viewerTouchStart=event.touches.length===1?event.touches[0].clientX:null;
},{passive:true});
$('#location-photo-full').addEventListener('touchend',event=>{
  if(viewerTouchStart===null||event.changedTouches.length!==1)return;
  const movement=event.changedTouches[0].clientX-viewerTouchStart;
  viewerTouchStart=null;
  if(Math.abs(movement)>45)showLocationViewerPhoto(locationViewerIndex+(movement<0?1:-1));
},{passive:true});
locationViewer.addEventListener('close',()=>{
  locationViewerPhotos=[];locationViewerIndex=0;
  $('#location-photo-full').removeAttribute('src');
});

function renderOfficialLocations(values,active){
  const section=$('#official-locations'),grid=$('#official-locations-grid');
  const visible=active&&values.locations_enabled&&values.locations?.length>0;
  if(locationViewer.open)locationViewer.close();
  section.hidden=!visible;
  if(!visible)return;
  $('#official-locations-title').textContent=values.locations_title;
  $('#official-locations-intro').textContent=values.locations_intro;
  grid.replaceChildren();
  for(const location of values.locations){
    const card=element('article',null,'official-location-card');
    const photos=[
      {url:location.photo_url,alt:'Fotografía principal de '+location.name},
      {url:location.interior_url,alt:'Interior de '+location.name},
      ...(location.gallery_urls||[]).map((url,i)=>({
        url,alt:'Fotografía adicional '+(i+1)+' de '+location.name
      }))
    ].filter(item=>item.url);
    card.classList.toggle('without-photo',photos.length===0);
    if(photos.length){
      const gallery=element('div',null,'official-location-photos');
      gallery.classList.toggle('has-two',photos.length>=2);
      for(const [i,entry] of photos.slice(0,2).entries()){
        const trigger=element('button',null,'official-photo-trigger');
        trigger.type='button';
        trigger.setAttribute('aria-label','Ver fotografía '+(i+1)+' de '+location.name+' ampliada');
        const image=element('img',null,'official-location-image');
        image.src=entry.url;image.alt=entry.alt;
        image.loading='lazy';image.decoding='async';
        trigger.append(image);
        trigger.addEventListener('click',()=>openLocationViewer(location,photos,i));
        gallery.append(trigger);
      }
      if(photos.length>2){
        const count=element('span','+'+(photos.length-2)+' fotos','official-photo-count');
        gallery.append(count);
      }
      card.append(gallery);
    }
    const content=element('div',null,'official-location-copy');
    content.append(element('h3',location.name));
    for(const line of [location.city,location.address,location.hours?'Horario: '+location.hours:'',location.rif?'RIF: '+location.rif:'']){
      if(line)content.append(element('p',line));
    }
    content.append(element('p','Compra directa y retiro en tienda'));
    const actions=element('div',null,'official-location-actions');
    if(photos.length){
      const view=element('button','Ver fotos ('+photos.length+')','official-view-photos');
      view.type='button';view.addEventListener('click',()=>openLocationViewer(location,photos));
      actions.append(view);
    }
    if(location.address){
      const directions=element('a','Cómo llegar');
      directions.href='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(location.address+', '+location.city+', Venezuela');
      directions.target='_blank';directions.rel='noopener noreferrer';
      actions.append(directions);
    }
    if(location.phone){
      const contact=element('a','WhatsApp');
      contact.href='https://wa.me/'+location.phone;
      contact.target='_blank';contact.rel='noopener noreferrer';
      actions.append(contact);
    }
    content.append(actions);card.append(content);grid.append(card);
  }
}


// Compacta: reordenación puramente visual con flex order. Nunca se mueven
// los nodos del catálogo ni se reconstruyen productos, eventos o el carrito.
const COMPACT_LAYOUT_NODES={
  hero:['#storefront-hero'],
  trust:['.storefront-trust'],
  catalogo:['#product-highlights','.brands-area','#brand-hero','#quick-areas','.filters','.cart-toolbar','#cart-feedback',
    '#catalog-status','#products','#more','#brand-back-cover'],
  about:['#premium-about'],
  locations:['#official-locations'],
  steps:['#premium-steps'],
  closing:['#premium-closing']
};
function applyCompactLayout(values,active){
  const compact=active&&values.theme==='premium-compacta';
  const all=[...new Set(Object.values(COMPACT_LAYOUT_NODES).flat())];
  for(const selector of all){
    const node=$(selector);
    if(!node)continue;
    node.style.removeProperty('--compact-desktop-order');
    node.style.removeProperty('--compact-mobile-order');
    delete node.dataset.compactHideDesktop;
    delete node.dataset.compactHideMobile;
  }
  const main=$('main');
  main.style.removeProperty('--compact-mobile-hero-height');
  main.style.removeProperty('--compact-desktop-hero-height');
  const locationsLink=$('#storefront-locations-link');
  delete locationsLink.dataset.compactHideMobile;
  delete locationsLink.dataset.compactHideDesktop;
  if(compact){
    if(values.compact_hidden_mobile.includes('locations'))locationsLink.dataset.compactHideMobile='1';
    if(values.compact_hidden_desktop.includes('locations'))locationsLink.dataset.compactHideDesktop='1';
  }
  $('#compact-mobile-title').hidden=!compact;
  $('#compact-mobile-summary').hidden=!compact;
  if(!compact)return;
  $('#compact-mobile-title').textContent=values.compact_mobile_title;
  $('#compact-mobile-summary').textContent=values.compact_mobile_summary;
  main.style.setProperty('--compact-mobile-hero-height',values.compact_mobile_hero_height+'px');
  main.style.setProperty('--compact-desktop-hero-height',values.compact_desktop_hero_height+'px');
  for(const [key,selectors] of Object.entries(COMPACT_LAYOUT_NODES)){
    for(const selector of selectors){
      const node=$(selector);
      if(!node)continue;
      node.style.setProperty('--compact-mobile-order',String(values.compact_order_mobile.indexOf(key)+1));
      node.style.setProperty('--compact-desktop-order',String(values.compact_order_desktop.indexOf(key)+1));
      if(key!=='catalogo'){
        if(values.compact_hidden_mobile.includes(key))node.dataset.compactHideMobile='1';
        if(values.compact_hidden_desktop.includes(key))node.dataset.compactHideDesktop='1';
      }
    }
  }
}

let slideTimer=null,bannerSlides=[],bannerSlideIndex=0,bannerSlideKey='';
const bannerMobileViewport=window.matchMedia('(max-width:700px) and (orientation:portrait)');
let bannerAutoPlay=true,bannerIntervalMs=3000,bannerUserPaused=false;
const bannerReducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)');
function stopBannerTimer(){
  if(slideTimer!==null)window.clearTimeout(slideTimer);
  slideTimer=null;
}
function paintBannerSlide(){
  if(!bannerSlides.length)return;
  const slide=bannerSlides[bannerSlideIndex];
  const img=$('#storefront-banner'),source=$('#storefront-mobile-source');
  // Actualizar el IMG real evita que algunos navegadores Android mantengan
  // la primera foto al cambiar dinámicamente source.srcset de un picture.
  source.removeAttribute('srcset');
  const url=bannerImageForViewport(slide,bannerMobileViewport.matches);
  if(url && img.getAttribute('src')!==url) img.src=url;
  for(const [i,dot] of [...$('#storefront-slide-dots').children].entries()){
    dot.setAttribute('aria-pressed',String(i===bannerSlideIndex));
    dot.setAttribute('aria-label','Ver banner '+(i+1)+' de '+bannerSlides.length);
  }
}
function startBannerTimer(){
  stopBannerTimer();
  // La preferencia de menos animaciones elimina transiciones, pero no impide
  // la rotación solicitada por el propietario. Siempre puede pausarse.
  if(!bannerAutoPlay||bannerUserPaused||bannerSlides.length<2||document.hidden)return;
  slideTimer=window.setTimeout(()=>{
    slideTimer=null;
    if(!document.hidden){bannerSlideIndex=(bannerSlideIndex+1)%bannerSlides.length;paintBannerSlide();}
    startBannerTimer();
  },bannerIntervalMs);
}
function chooseBannerSlide(index){
  if(!bannerSlides.length)return;
  bannerSlideIndex=(index+bannerSlides.length)%bannerSlides.length;
  paintBannerSlide();startBannerTimer();
}
const bannerStage=$('#storefront-picture');
let bannerTouchStart=null;
bannerStage.addEventListener('touchstart',event=>{
  if(event.touches.length!==1)return;
  bannerTouchStart={x:event.touches[0].clientX,y:event.touches[0].clientY};
},{passive:true});
bannerStage.addEventListener('touchend',event=>{
  if(!bannerTouchStart||!event.changedTouches.length)return;
  const dx=event.changedTouches[0].clientX-bannerTouchStart.x;
  const dy=event.changedTouches[0].clientY-bannerTouchStart.y;
  bannerTouchStart=null;
  if(Math.abs(dx)<40||Math.abs(dx)<Math.abs(dy)*1.15)return;
  chooseBannerSlide(bannerSlideIndex+(dx<0?1:-1));
},{passive:true});
bannerStage.addEventListener('touchcancel',()=>{bannerTouchStart=null;},{passive:true});
const bannerPlayButton=document.createElement('button');
bannerPlayButton.type='button';
bannerPlayButton.className='storefront-slide-toggle';
function renderBannerPlayButton(){
  const running=bannerAutoPlay&&!bannerUserPaused;
  bannerPlayButton.textContent=running?'Ⅱ':'▶';
  bannerPlayButton.setAttribute('aria-label',running?'Pausar cambio automático':'Reproducir banners cada 3 segundos');
  bannerPlayButton.setAttribute('aria-pressed',String(!running));
}
bannerPlayButton.addEventListener('click',()=>{
  bannerUserPaused=!bannerUserPaused;
  renderBannerPlayButton();
  startBannerTimer();
});
$('#storefront-slider-controls').append(bannerPlayButton);
$('#storefront-slide-prev').addEventListener('click',()=>chooseBannerSlide(bannerSlideIndex-1));
$('#storefront-slide-next').addEventListener('click',()=>chooseBannerSlide(bannerSlideIndex+1));
document.addEventListener('visibilitychange',startBannerTimer);
window.addEventListener('pageshow',startBannerTimer);
if(bannerMobileViewport.addEventListener)
  bannerMobileViewport.addEventListener('change',paintBannerSlide);
// Cuando Android cambia preferencias de movimiento no se bloquea el carrusel.
if(bannerReducedMotion.addEventListener)
  bannerReducedMotion.addEventListener('change',startBannerTimer);
function setupBannerSlides(slides,autoPlay,intervalSeconds=3){
  const key=JSON.stringify(slides)+'|'+autoPlay+'|'+intervalSeconds;
  if(key===bannerSlideKey)return;
  bannerSlideKey=key;
  bannerSlides=slides;
  bannerSlideIndex=0;
  bannerAutoPlay=autoPlay;
  bannerIntervalMs=Math.max(3000,Math.min(15000,Number(intervalSeconds||3)*1000));
  bannerUserPaused=false;
  renderBannerPlayButton();
  bannerPlayButton.hidden=!autoPlay;
  const controls=$('#storefront-slider-controls');
  controls.hidden=slides.length<2;
  const dots=$('#storefront-slide-dots');dots.replaceChildren();
  for(let index=0;index<slides.length;index++){
    const dot=element('button',null,'storefront-slide-dot');
    dot.type='button';
    dot.addEventListener('click',()=>chooseBannerSlide(index));
    dots.append(dot);
  }
  paintBannerSlide();startBannerTimer();
}

function renderInstagramProfiles(activeHero){
 const active=normalizeInstagramProfiles(instagramProfiles).filter(p=>p.enabled);
 const section=$('#instagram-social'),list=$('#instagram-social-list');
 const footer=$('#footer-instagram'),heroLink=$('#storefront-instagram');
 section.hidden=!(activeHero&&active.length);
 footer.hidden=!active.length;
 heroLink.hidden=!(activeHero&&active.length);
 list.replaceChildren();footer.replaceChildren();
 for(const profile of active){
  const link=element('a','Instagram · '+profile.label,'instagram-profile-link');
  link.href=profile.url;link.target='_blank';link.rel='noopener noreferrer';list.append(link);
  const bottom=element('a',profile.label,'footer-instagram-link');
  bottom.href=profile.url;bottom.target='_blank';bottom.rel='noopener noreferrer';footer.append(bottom);
 }
 if(activeHero&&active.length===1){
  heroLink.href=active[0].url;heroLink.target='_blank';heroLink.rel='noopener noreferrer';
 }else if(activeHero&&active.length>1){
  heroLink.href='#instagram-social';heroLink.removeAttribute('target');heroLink.removeAttribute('rel');
 }else{
  heroLink.removeAttribute('href');heroLink.removeAttribute('target');heroLink.removeAttribute('rel');
 }
}
function renderStorefront(){
  const current=storefrontDraft||storefrontSettings;
  const input=previewStorefront&&!storefrontDraft&&['premium-confianza','premium-compacta'].includes(requestedPreviewTheme)
    ?{...(current||{}),theme:requestedPreviewTheme,locations_enabled:true}:current;
  const values=normalizeStorefront(input,previewStorefront);
  currentQuickAreas=values.quick_areas;
  currentQuickAuto=values.quick_auto_match;
  renderQuickAreas();
  if(activeQuickArea&&!currentQuickAreas.some(area=>area.id===activeQuickArea&&area.enabled!==false))activeQuickArea='';
  const design=previewStorefront||values.enabled;
  const active=design&&!brand.value;
  const stage=$('#storefront-home');
  stage.hidden=!active;
  renderOfficialLocations(values,active);
  renderPremiumSections(values,active);
  renderProductHighlights(values);
  applyCompactLayout(values,active);
  $('#storefront-locations-link').hidden=!(active&&values.locations_enabled&&values.locations.length>0);
  $('#footer-locations').hidden=!(active&&values.locations_enabled&&values.locations.length>0);
  const footerWhatsapp=$('#footer-whatsapp');
  const footerPhone=values.locations.find(x=>x.phone)?.phone||contacts[0]?.phone||'584226710634';
  footerWhatsapp.href='https://wa.me/'+footerPhone;
  const premium=active&&['premium-confianza','premium-compacta'].includes(values.theme);
  const logo=$('#premium-brand-logo');
  logo.hidden=!(premium&&values.brand_logo_url);
  if(!logo.hidden)logo.src=values.brand_logo_url;
  else logo.removeAttribute('src');
  const directWhatsApp=$('#storefront-whatsapp');
  const directPhone=values.locations.find(item=>item.phone)?.phone||contacts[0]?.phone||'';
  directWhatsApp.hidden=!(premium&&directPhone);
  if(!directWhatsApp.hidden)directWhatsApp.href='https://wa.me/'+directPhone;
  else directWhatsApp.removeAttribute('href');
  $('.intro').hidden=design;
  document.body.classList.toggle('storefront-active',design);
  for(const name of STORE_THEMES)document.body.classList.remove('storefront-theme-'+name);
  if(design)document.body.classList.add('storefront-theme-'+values.theme);
  brandsToggle.dataset.collapseLabel=design?values.brands_title:'Explora todas nuestras marcas';
  drawBrands(); // Actualiza la selección también en la vista previa del administrador.
  if(!active){setupBannerSlides([],false);return;}
  const field={eyebrow:values.eyebrow,title:values.title,subtitle:values.subtitle,
    primary:values.primary_label,secondary:values.secondary_label,
    'featured-title':values.featured_title};
  if(values.theme==='premium-compacta' && field.primary==='Explorar marcas')field.primary='Ver productos';
  for(const [key,value]of Object.entries(field))$('#storefront-'+key).textContent=value;
  $('#storefront-primary').href=values.theme==='premium-compacta'?'#product-search':'#brand-shortcuts';
  values.trust_items.forEach((t,i)=>$('#storefront-trust-'+(i+1)).textContent=t);
  const picture=$('#storefront-picture'),banner=$('#storefront-banner'),source=$('#storefront-mobile-source'),
    art=$('#storefront-products-art'),heroStage=$('#storefront-hero');
  const slides=[{
    desktop_url:values.banner_desktop_url,mobile_url:values.banner_mobile_url
  },...values.banner_extra_slides].filter(slide=>slide.desktop_url||slide.mobile_url);
  const hasBanner=slides.length>0;
  const premiumHero=$('#premium-hero-photo');
  const photo=['premium-confianza','premium-compacta'].includes(values.theme) && active && !hasBanner
    ?values.locations.find(location=>location.photo_url)?.photo_url||'':'';
  premiumHero.hidden=!photo;
  if(photo)premiumHero.src=photo;
  else premiumHero.removeAttribute('src');
  picture.hidden=!hasBanner;
  art.hidden=hasBanner||Boolean(photo);
  heroStage.classList.toggle('storefront-has-banner',hasBanner);
  setupBannerSlides(slides,values.banner_autoplay,values.banner_interval_seconds);
  if(!hasBanner){
    banner.removeAttribute('src');
    source.removeAttribute('srcset');
    if(!art.childElementCount){
      const samples=products.filter(p=>p.status==='available'&&p.image_url)
        .filter((p,i,a)=>a.findIndex(x=>x.brand===p.brand)===i).slice(0,2);
      for(const p of samples){
        const img=element('img');img.src=cloudinaryImage(imageUrl(p.image_url),400);
        img.alt='';img.loading='lazy';art.append(img);
      }
    }
  }
  const counts=new Map();
  for(const p of products)counts.set(p.brand,(counts.get(p.brand)||0)+1);
  const selectedBrands=values.featured_brands.filter(n=>counts.has(n)).slice(0,4);
  // Sin marcas elegidas en el administrador, no publicar marcas de forma automática.
  const block=$('#storefront-featured');
  block.hidden=selectedBrands.length===0;
  const grid=$('#storefront-featured-grid');
  grid.replaceChildren();
  for(const name of selectedBrands){
    const item=element('button',null,'storefront-brand-card');item.type='button';
    const profile=profiles.find(p=>p.name===name);
    const img=element('img');const thumb=profile?.logo_url||products.find(p=>p.brand===name)?.image_url||'';
    img.src=cloudinaryImage(imageUrl(thumb),240);img.alt='';img.loading='lazy';img.decoding='async';
    const info=element('div',null,'storefront-brand-info');
    info.append(element('strong',name),element('span',(counts.get(name)||0)+' productos disponibles o agotados'));
    item.append(img,info,element('span','Ver →','storefront-brand-arrow'));
    item.addEventListener('click',()=>{
      selectBrand(name);
      $('.brands-area').scrollIntoView({behavior:'smooth',block:'start'});
    });
    grid.append(item);
  }
}
if(previewStorefront){
  // Sólo mensajes desde la página administradora del mismo dominio.
  window.addEventListener('message',event=>{
    if(event.origin!==location.origin||event.source!==window.parent ||
       event.data?.type!=='poladent:storefront-draft')return;
    storefrontDraft=normalizeStorefront(event.data.settings,true);
    renderStorefront();
  });
}
$('#storefront-primary').addEventListener('click',()=>setTimeout(()=>{
  $('#brand-shortcuts')?.scrollIntoView({behavior:'smooth',block:'start'});
},0));
$('#storefront-secondary').addEventListener('click',()=>setTimeout(()=>{
  $('#product-search')?.focus({preventScroll:true});
},0));

function createPriceBlock(p){
 if(!pricingEnabled)return null;
 try{if(cleanUSD(p.price_usd)===null)return null;}
 catch{return null;}
 const box=element('div',null,'catalog-product-price');
 box.append(element('strong',formatUSD(p.price_usd),'catalog-price-usd'));
 if(bcvRate){
   const ves=convertVES(p.price_usd,bcvRate.usd_ves);
   if(ves!==null){
     const row=element('div',null,'catalog-price-converted');
     row.append(element('span',formatVES(ves),'catalog-price-ves'),
       element('small','a tasa BCV','catalog-price-bcv-label'));
     box.append(row);
   }
 }else box.append(element('span','Bs. pendiente de tasa BCV','catalog-price-pending'));
 box.append(element('small','USDT y otras divisas: consultar con un asesor.','catalog-price-disclaimer'));
 return box;
}
function drawDetailPrice(p){
 const panel=$('#detail-price');panel.replaceChildren();
 const block=createPriceBlock(p);
 panel.hidden=!block;
 if(block)panel.append(...block.childNodes);
}
function updateBcvBanner(){
 const banner=$('#bcv-rate-banner');banner.hidden=!pricingEnabled;
 if(!pricingEnabled)return;
 const warning=snapshotPriceWarning
   ?'Precios USD referenciales de la última publicación ('+
     new Date(snapshotCapturedAt).toLocaleString('es-VE',{timeZone:'America/Caracas',dateStyle:'short',timeStyle:'short'})+
     '). Confirma el monto y la existencia por WhatsApp. · '
   :'';
 banner.textContent=warning+(bcvRate
   ?'Tasa referencial BCV: 1 USD = Bs. '+formatBcvRate(bcvRate.usd_ves)+
     ' · Vigente desde '+bcvRate.effective_date+
     ' · Datos a través de proveedor independiente, verificar en BCV.'
   :'Tasa BCV temporalmente no disponible: mostramos USD, sin calcular bolívares.');
}
// Estado USD desde un único documento público, sin descargar fichas ni imágenes.
// UI de productos compartida entre REST de respaldo y Firestore en vivo.
let catalogRealtimeReady=false;
function applyLivePricingUpdate(live){
 if(!catalogLoaded)return;
 lastLivePricingCheck=Date.now();
  // Mantener el diseño completo durante la actualización ligera: no reemplazarlo por un bloque parcial.
  const next=applyLivePricing({products,pricingEnabled,snapshotPriceWarning,snapshotCapturedAt,storefront:storefrontSettings},live);
  const shown=normalizeStorefront(storefrontSettings||{});
  const incoming=normalizeStorefront(next.storefront||{});
  const highlightsChanged=shown.featured_products_enabled!==incoming.featured_products_enabled||
    shown.featured_products_title!==incoming.featured_products_title||
    shown.featured_products_include_sold_out!==incoming.featured_products_include_sold_out||
    JSON.stringify(shown.featured_product_ids)!==JSON.stringify(incoming.featured_product_ids);
  // Detectar nuevas fichas, bajas y cambios de estado además de precios.
  const structureChanged=products.length!==next.products.length||products.some((p,i)=>{
    const incoming=next.products[i];
    return !incoming||p.id!==incoming.id||p.status!==incoming.status||
      p.brand!==incoming.brand||p.image_url!==incoming.image_url||
      p.description!==incoming.description||p.area_id!==incoming.area_id;
  });
  const changed=structureChanged||highlightsChanged||next.pricingEnabled!==pricingEnabled||
    products.some((p,i)=>p.price_usd!==next.products[i]?.price_usd||
      p.name!==next.products[i]?.name);
  if(!changed)return;
  const wasEnabled=pricingEnabled;
  products=next.products;pricingEnabled=next.pricingEnabled;
  storefrontSettings=next.storefront||storefrontSettings;
  // Al cambiar un nombre, buscar y filtrar con el texto nuevo, sin recargar
  // 255 fichas desde Firestore.
  searchIndex=new Map(products.map(p=>[p.id,normalize(p.name+' '+p.brand+' '+(p.description||''))]));
  if(structureChanged){
    const oldBrand=brand.value;
    const first=element('option','Todas las marcas');first.value='';
    brand.replaceChildren(first);
    const brandNames=[...new Set([...products.map(p=>p.brand),...profiles.map(p=>p.name)])].sort();
    const extra=document.createDocumentFragment();
    for(const name of brandNames){const option=element('option',name);option.value=name;extra.append(option);}
    brand.append(extra);
    brand.value=brandNames.includes(oldBrand)?oldBrand:'';
    if(!brand.value)activeQuickArea='';
    cartLines=restoreCart();
    renderQuickAreas();drawBrands();renderBrandHero();renderStorefront();
  }
  snapshotPriceWarning=next.snapshotPriceWarning===true;
  if(!pricingEnabled)bcvRate=null;
  $('#catalog-cart-intro').textContent=pricingEnabled
    ?'¿Necesitas varios productos? Consulta los montos por ficha y confirma el total por WhatsApp.'
    :'El catálogo funciona en modo consulta. Precios y existencia sujetos a confirmación por WhatsApp.';
  updateBcvBanner();
  renderProducts();renderCart();
  renderProductHighlights();
  if(selected){
   const updated=products.find(p=>String(p.id)===String(selected.id));
   if(!updated){selected=null;if(dialog.open)dialog.close();}
   else{
    selected=updated;
    $('#detail-name').textContent=selected.name;
    $('#detail-image').alt=selected.name;
    $('#detail-image').src=imageUrl(selected.image_url);
    $('#detail-status').textContent=selected.emergency_fallback?'Disponibilidad por confirmar':labels[selected.status];
    drawDetailPrice(selected);
    refreshQuickInquiry();
   }
  }
  if(pricingEnabled&&!wasEnabled)void refreshBcvRate();
}
async function refreshLivePricing(){
 if(!catalogLoaded||livePricingInFlight)return;
 const cfg=window.CATALOGO_FIREBASE||{};
 if(!cfg.apiKey||!cfg.projectId)return;
 livePricingInFlight=true;
 try{applyLivePricingUpdate(await readLivePricing(cfg));}
 catch(error){console.warn('Se conserva la última publicación de precios:',error.message);}
 finally{livePricingInFlight=false;}
}
function startRealtimeUpdates(cfg){
 // Un listener público para altas, nombres, bajas, fotografías, stock y precios.
 void import('./catalog-realtime.js?v=20261211-pwa1').then(({startCatalogRealtime})=>{
  startCatalogRealtime(cfg,live=>{
   catalogRealtimeReady=true;
   applyLivePricingUpdate(live);
  },error=>{
   catalogRealtimeReady=false;
   console.warn('Listener en vivo temporalmente no disponible:',error?.message||error);
  });
 }).catch(error=>{
  catalogRealtimeReady=false;
  console.warn('Se usarán revisiones periódicas de respaldo:',error?.message||error);
 });
}
async function refreshBcvRate(){
 if(!pricingEnabled)return;
 try{bcvRate=await fetchBcvRate();}
 catch(error){bcvRate=null;console.warn('Tasa BCV no validada:',error.message);}
 updateBcvBanner();renderProducts();renderCart();renderProductHighlights();if(selected)drawDetailPrice(selected);
}
function buildCard(p,index){
  const card=element('article',null,'product-card'),button=element('button',null,'image-button');
  button.type='button';button.setAttribute('aria-label','Ver '+p.name);
  const img=element('img');img.alt=p.name;
  setCardImage(img,imageUrl(p.image_url),index);
  button.append(img);button.addEventListener('click',()=>open(p));
  card.append(button,element('p',p.brand,'eyebrow'),element('h2',p.name),
    element('span',p.emergency_fallback?'Consultar disponibilidad':labels[p.status]||'Disponible',
       'badge '+(p.emergency_fallback?'status-unverified':p.status)));
   const prices=createPriceBlock(p);if(prices)card.append(prices);
  if(customerPortalEnabled&&alreadyQuotedIds.has(String(p.id)))
    card.append(element('span','Ya lo cotizaste · vuelve a solicitarlo si lo necesitas','customer-quoted-label'));
  const view=element('button','Ver producto');view.type='button';
  view.addEventListener('click',()=>open(p));
  const add=element('button','+ Agregar a cotización','card-cart-add');
  add.type='button';add.dataset.cartAdd=String(p.id);
  add.addEventListener('click',()=>addToCart(p));
  card.append(view,add);return card;
}
function renderProductHighlights(values=normalizeStorefront(storefrontDraft||storefrontSettings||{})){
  const section=$('#product-highlights');
  const list=$('#product-highlights-grid');
  // Sólo productos públicos reales, sin duplicar información ni precios.
  const items=selectFeaturedProducts(products,values);
  section.hidden=values.featured_products_enabled!==true||items.length===0||Boolean(brand.value);
  list.replaceChildren();
  if(section.hidden)return;
  $('#product-highlights-title').textContent=values.featured_products_title;
  for(const [index,product] of items.entries()){
    const card=buildCard(product,index);
    card.prepend(element('span','Selección POLADENT','highlight-ribbon'));
    list.append(card);
  }
  refreshCartButtons();
}
function appendCards(rows,start){
  const fragment=document.createDocumentFragment();
  rows.forEach((p,i)=>fragment.append(buildCard(p,start+i)));
  grid.append(fragment);
}
function updatePagination(){
  more.hidden=filtered.length<=limit;
  const hasBackCover=back.childElementCount>0;
  back.hidden=!hasBackCover||!brand.value||!more.hidden||Boolean(search.value.trim())||available.checked;
}
function renderQuickAreas(){
  const section=$('#quick-areas'),container=$('#quick-area-buttons');
  const counts=quickAreaCounts(products,currentQuickAreas,currentQuickAuto);
  const options=currentQuickAreas.filter(area=>area.enabled!==false&&counts[area.id]>0);
  section.hidden=options.length===0;
  if(section.hidden){activeQuickArea='';return;}
  container.replaceChildren();
  const addButton=(id,label,count)=>{
    const button=element('button',label+(count===null?'':' · '+count),'quick-area-button');
    button.type='button';button.dataset.area=id;
    button.setAttribute('aria-pressed',String(activeQuickArea===id));
    button.addEventListener('click',()=>{
      activeQuickArea=id;limit=12;renderQuickAreas();renderProducts();
    });
    container.append(button);
  };
  addButton('','Todos',products.length);
  for(const area of options)addButton(area.id,area.label,counts[area.id]);
}

function renderProducts(){
  const q=normalize(search.value);
  filtered=products.filter(p=>(!brand.value||p.brand===brand.value)
    &&(!available.checked||p.status==='available')
    &&(!q||searchIndex.get(p.id)?.includes(q))
    &&(!activeQuickArea||quickAreasForProduct(p,currentQuickAreas,currentQuickAuto).includes(activeQuickArea)));
  grid.replaceChildren();
  appendCards(filtered.slice(0,limit),0);
  status.textContent=filtered.length?filtered.length+' productos'+(emergencyFallback?(pricingEnabled?' · precios referenciales · disponibilidad por confirmar':' · consulta temporal'):status.dataset.snapshot?' · '+status.dataset.snapshot:''):'No encontramos productos con estos filtros.';
  updatePagination();
  refreshCartButtons();
}
function selectBrand(name){
  brand.value=name;
  limit=12;
  drawBrands();
  renderBrandHero();
  renderProducts();
  renderProductHighlights();
  history.replaceState(null,'',brandUrl(name));
  renderStorefront();
}
const cartDialog=$('#cart-dialog'),cartForm=$('#cart-form'),cartOpen=$('#cart-open'),
  cartWhatsApp=$('#cart-whatsapp'),cartItems=$('#cart-items'),cartMessage=$('#cart-message');
const mobileQuoteBar=$('#mobile-quote-bar'),mobileQuoteCount=$('#mobile-quote-count'),
  mobileQuoteNotice=$('#mobile-quote-notice'),mobileQuoteOpen=$('#mobile-quote-open');
let mobileQuoteResetTimer=0;
function updateMobileQuoteBar(){
  const count=cartTotals(cartLines).products;
  mobileQuoteBar.hidden=!catalogLoaded||count===0;
  document.body.classList.toggle('mobile-quote-active',!mobileQuoteBar.hidden);
  mobileQuoteCount.textContent=String(count);
  if(!mobileQuoteResetTimer){
    mobileQuoteNotice.textContent=count===1?'1 producto listo para cotizar':
      count+' productos listos para cotizar';
  }
}
function announceMobileQuoteAdded(product){
  if(!product||mobileQuoteBar.hidden)return;
  clearTimeout(mobileQuoteResetTimer);
  mobileQuoteNotice.textContent='✓ '+product.name+' agregado';
  mobileQuoteResetTimer=setTimeout(()=>{
    mobileQuoteResetTimer=0;
    updateMobileQuoteBar();
  },3000);
}
mobileQuoteOpen.addEventListener('click',()=>{if(!cartOpen.disabled)cartOpen.click();});
function restoreCart(){
  try{
    const stored=JSON.parse(sessionStorage.getItem(CART_STORAGE_KEY)||'[]');
    const result=normalizeCartLines(stored,products);
    // Productos eliminados/ocultos se purgan; solo guardamos IDs y cantidades.
    cartLines=result;
    persistCart();
    return result;
  }catch{return [];}
}
function persistCart(){
  try{sessionStorage.setItem(CART_STORAGE_KEY,JSON.stringify(cartLines));}
  catch{/* El carrito también funciona en memoria si el navegador bloquea almacenamiento. */}
}
function refreshCartButtons(){
  const amounts=new Map(cartLines.map(x=>[x.id,x.quantity]));
  for(const btn of document.querySelectorAll('[data-cart-add]')){
    const q=amounts.get(btn.dataset.cartAdd)||0;
    btn.textContent=q?'✓ Agregado · '+q+' (+1)':'+ Agregar a cotización';
  }
  const detailAdd=$('#detail-cart-add');
  if(selected){
    const q=amounts.get(String(selected.id))||0;
    detailAdd.textContent=q?'✓ Agregado · '+q+' (añadir 1 más)':'+ Agregar a mi cotización';
  }
}
function showCartMessage(value,error=false){
  cartMessage.textContent=value;
  cartMessage.classList.toggle('error',error);
}
function cartContactOptions(){
  const chooser=$('#cart-contact'),previous=chooser.value;
  chooser.replaceChildren();
  for(const c of contacts){
    const option=element('option',c.label);option.value=c.phone;chooser.append(option);
  }
  if(contacts.some(c=>c.phone===previous))chooser.value=previous;
}
const CART_REFERENCE_KEY='poladent.cart.reference.v1';
function getCartReference(){
 if(!cartLines.length)return null;
 const fingerprint=cartLines.map(l=>l.id+':'+l.quantity).join('|');
 try{
   const previous=JSON.parse(sessionStorage.getItem(CART_REFERENCE_KEY)||'null');
   if(previous?.fingerprint===fingerprint&&
      /^POL-[0-9]{8}-[A-F0-9]{8}$/.test(previous.code))return previous;
 }catch{}
 const now=new Date();
 const next={fingerprint,
   code:'POL-'+now.toISOString().slice(0,10).replaceAll('-','')+'-'+crypto.randomUUID().slice(0,8).toUpperCase(),
   createdAt:now.toISOString()};
 try{sessionStorage.setItem(CART_REFERENCE_KEY,JSON.stringify(next))}catch{}
 return next;
}
// Las cuentas son optativas; el catálogo y WhatsApp no dependen de Firebase Auth.
async function startOptionalCustomerPortal(){
 if(!customerPortalEnabled)return;
 const link=$('#customer-account-link'),note=$('#customer-account-note'),save=$('#customer-save-quote');
 try{
   customerAPI=await import('./customer-client.js');
   // Segunda barrera: el servicio privado valida respaldo y autorización del
   // lanzamiento. No mostramos cuentas si Functions no está disponible.
   const health=await customerAPI.customerFeatureStatus();
   if(health?.enabled!==true)return;
   link.hidden=false;note.hidden=false;
   customerAPI.observeCustomerSession(async user=>{
     save.hidden=true;
     alreadyQuotedIds=new Set();
     link.textContent=user?.emailVerified?'Mis cotizaciones':'Mi cuenta · Registro opcional';
     if(!user?.emailVerified){renderProducts();return}
     try{
       const result=await customerAPI.getCustomerQuotes();
       for(const quote of result.quotes||[])
         for(const item of quote.items||[])alreadyQuotedIds.add(String(item.product_id));
       save.hidden=false;
     }catch{save.hidden=true;}
     renderProducts();
   });
 }catch(error){console.warn('Portal privado no disponible. Catálogo anónimo intacto.',error.message)}
 save.addEventListener('click',async()=>{
   if(!customerAPI||!cartLines.length)return;
   const fingerprint=cartLines.map(l=>l.id+':'+l.quantity).join('|');
   let key;
   try{key=JSON.parse(sessionStorage.getItem('poladent.customer.quote-key')||'null')}catch{}
   if(!key||key.fingerprint!==fingerprint){
     key={fingerprint,nonce:crypto.randomUUID()};
     try{sessionStorage.setItem('poladent.customer.quote-key',JSON.stringify(key))}catch{}
   }
   save.disabled=true;save.textContent='Guardando en mi cuenta…';
   try{
     const result=await customerAPI.saveCustomerQuote(cartLines.map(l=>({id:l.id,quantity:l.quantity})),key.nonce);
     // La referencia WhatsApp debe coincidir con la cotización privada guardada,
     // evitando códigos diferentes para el mismo carrito.
     if(/^POL-[0-9]{8}-[A-F0-9]{8}$/.test(result.code)){
       const preserved={fingerprint,code:result.code,createdAt:new Date().toISOString()};
       try{sessionStorage.setItem(CART_REFERENCE_KEY,JSON.stringify(preserved))}catch{}
       updateCartLink();
     }
     showCartMessage('Cotización '+result.code+' guardada en tu cuenta. Al enviarla por WhatsApp usarás esa misma referencia.');
     save.textContent='Cotización guardada ✓';
     const data=await customerAPI.getCustomerQuotes();
     alreadyQuotedIds=new Set((data.quotes||[]).flatMap(q=>(q.items||[]).map(p=>String(p.product_id))));
     renderProducts();
   }catch(error){
     save.textContent='Guardar esta cotización en mi cuenta';
     showCartMessage('No pudimos guardar el historial: '+error.message+'. Puedes cotizar por WhatsApp sin registro.',true);
   }finally{save.disabled=false;}
 });
}
function updateCartLink(){
  if(!catalogLoaded)return;
  const details={city:$('#cart-city').value,
    name:$('#cart-name').value,phone:$('#cart-phone').value};
  const summaryURL=cartSummaryURL(cartLines,products,location.href,getCartReference());
  const finance=cartFinancials(cartLines,products,pricingEnabled,bcvRate?.usd_ves??null);
  const url=cartWhatsAppURL($('#cart-contact').value,cartLines,products,details,summaryURL,finance);
  if(url){
    cartWhatsApp.href=url;
    cartWhatsApp.setAttribute('aria-disabled','false');
    cartWhatsApp.textContent='Enviar resumen por WhatsApp ↗';
    if(cartMessage.classList.contains('error'))showCartMessage('WhatsApp abrirá el mensaje preparado; debes pulsar Enviar allí.');
  }else{
    cartWhatsApp.removeAttribute('href');
    cartWhatsApp.setAttribute('aria-disabled','true');
    cartWhatsApp.textContent='Completa los datos para cotizar ↗';
    if(cartLines.length && contacts.length && cartForm.checkValidity()){
      showCartMessage('No pudimos preparar el enlace único del resumen. Revisa los productos del carrito.',true);
    }
  }
}
function renderCart(){
  const amounts=cartTotals(cartLines);
  const finance=cartFinancials(cartLines,products,pricingEnabled,bcvRate?.usd_ves??null);
  const financialRows=new Map(finance.rows.map(row=>[row.id,row]));
  $('#cart-count').textContent=String(amounts.products);
  cartOpen.setAttribute('aria-label','Mi cotización, '+amounts.products+' producto'+(amounts.products===1?'':'s'));
  if(!amounts.products && $('#cart-feedback').textContent.includes('agregado')) $('#cart-feedback').textContent='';
  cartOpen.disabled=!catalogLoaded;
  $('#cart-empty').hidden=amounts.products>0;
  cartForm.hidden=amounts.products===0;
  cartItems.replaceChildren();
  for(const line of cartLines){
    const p=products.find(p=>String(p.id)===line.id);
    if(!p)continue;
    const item=element('article',null,'cart-item');
    const img=element('img');img.src=cloudinaryImage(imageUrl(p.image_url),240);
    img.alt='';img.loading='lazy';img.width=100;img.height=100;
    const detail=element('div',null,'cart-item-details');
    detail.append(element('strong',p.name),element('span',p.brand));
    if(p.emergency_fallback)detail.append(element('span','Precio y disponibilidad por confirmar','cart-sold-out'));
    else if(p.status==='sold_out')detail.append(element('span','Agotado · consultar disponibilidad','cart-sold-out'));
    if(pricingEnabled){
      const priced=financialRows.get(line.id);
      if(priced?.subtotalUSD!==null&&priced?.subtotalUSD!==undefined){
        detail.append(element('span','Unitario: '+formatUSD(priced.unitUSD),'cart-unit-price'));
        detail.append(element('strong','Subtotal: '+formatUSD(priced.subtotalUSD),'cart-line-subtotal'));
        if(priced.subtotalVES!==null)
          detail.append(element('span',formatVES(priced.subtotalVES)+' · tasa BCV','cart-line-ves'));
      }else detail.append(element('span','Precio pendiente de consultar','cart-no-price'));
    }
    const controls=element('div',null,'cart-item-controls');
    const countLabel=element('label','Cantidad');
    const quantity=element('input');
    quantity.type='number';quantity.min='1';quantity.max='9999';quantity.step='1';
    quantity.inputMode='numeric';quantity.value=String(line.quantity);
    quantity.setAttribute('aria-label','Cantidad para '+p.name);
    countLabel.append(quantity);
    quantity.addEventListener('change',()=>{
      const n=cartQuantity(quantity.value);
      if(n===null){
        quantity.value=String(line.quantity);
        showCartMessage('Indica entre 1 y 9.999 unidades.',true);
        return;
      }
      cartLines=updateCartLine(cartLines,line.id,n,products);
      persistCart();renderCart();
    });
    const remove=element('button','Quitar');remove.type='button';
    remove.setAttribute('aria-label','Quitar '+p.name+' de la cotización');
    remove.addEventListener('click',()=>{
      cartLines=removeCartLine(cartLines,line.id,products);
      persistCart();renderCart();showCartMessage('Producto retirado de la cotización.');
    });
    controls.append(countLabel,remove);
    item.append(img,detail,controls);cartItems.append(item);
  }
  const totalsBox=$('#cart-totals');totalsBox.replaceChildren();
  totalsBox.append(element('span',amounts.products+' producto'+(amounts.products===1?' diferente':'s diferentes')+
    ' · '+amounts.units+' unidad'+(amounts.units===1?'':'es'),'cart-count-summary'));
  if(pricingEnabled){
    if(finance.complete){
      totalsBox.append(element('strong','Total estimado: '+formatUSD(finance.totalUSD),'cart-total-usd'));
      totalsBox.append(element('span',finance.totalVES!==null
        ?formatVES(finance.totalVES)+' · tasa BCV vigente'
        :'Total Bs pendiente de tasa BCV','cart-total-ves'));
    }else totalsBox.append(element('span','Total por confirmar: '+(amounts.products-finance.pricedCount)+
      ' producto(s) sin precio publicado.','cart-total-unpriced'));
    totalsBox.append(element('small','El equivalente en Bs puede cambiar con la tasa BCV. '+
      'USDT y otras divisas: consultar al asesor. No constituye factura fiscal.','cart-total-disclaimer'));
  }else totalsBox.append(element('span','Precios a consultar por WhatsApp.','cart-total-unpriced'));
  cartContactOptions();
  if(!contacts.length&&cartLines.length)showCartMessage('Los contactos de WhatsApp no están configurados. Intenta de nuevo más tarde.',true);
  updateCartLink();
  refreshCartButtons();
  updateMobileQuoteBar();
}
function addToCart(p){
  try{
    cartLines=addCartLine(cartLines,String(p.id),products);
    persistCart();
    renderCart();
    announceMobileQuoteAdded(p);
    $('#cart-feedback').textContent=p.name+' agregado. Tienes '+cartLines.length+
      ' de '+CART_LIMIT+' productos posibles en tu cotización.';
  }catch(error){
    $('#cart-feedback').textContent=error.message;
  }
}
$('#detail-cart-add').addEventListener('click',()=>{if(selected)addToCart(selected);});
cartOpen.addEventListener('click',()=>{
  if(!catalogLoaded)return;
  renderCart();
  if(dialog.open)dialog.close();
  cartDialog.showModal();
});
$('#cart-close').addEventListener('click',()=>cartDialog.close());
window.addEventListener('pageshow',()=>{
 if(catalogLoaded){cartLines=restoreCart();renderCart();}
});
cartForm.addEventListener('input',updateCartLink);
cartForm.addEventListener('change',updateCartLink);
cartForm.addEventListener('submit',event=>{
  event.preventDefault();
  updateCartLink();
  if(cartForm.reportValidity())cartWhatsApp.focus();
});
cartWhatsApp.addEventListener('click',event=>{
  updateCartLink();
  if(!cartWhatsApp.hasAttribute('href')||!cartForm.reportValidity()){
    event.preventDefault();
    showCartMessage('Completa los datos de la cotización antes de abrir WhatsApp.',true);
  }
});
cartWhatsApp.addEventListener('keydown',event=>{
  if(cartWhatsApp.getAttribute('aria-disabled')==='true'&&['Enter',' '].includes(event.key)){
    event.preventDefault();
    cartForm.reportValidity();
  }
});

const quoteForm=$('#quote-form'),quoteLink=$('#inquiry-whatsapp');
function updateQuoteLink(){
  if(!selected||!contacts.length)return;
  const details={
    quantity:$('#quote-quantity').value,
    city:$('#quote-city').value
  };
  const url=whatsappInquiryURL($('#inquiry-contact').value,selected,shareProductUrl(selected),details);
  if(url){
    quoteLink.href=url;
    quoteLink.setAttribute('aria-disabled','false');
    quoteLink.textContent=selected.status==='sold_out'
      ?'Solicitar cotización y disponibilidad por WhatsApp ↗'
      :'Solicitar cotización por WhatsApp ↗';
  }else{
    quoteLink.removeAttribute('href');
    quoteLink.setAttribute('aria-disabled','true');
    quoteLink.textContent='Completa los datos para solicitar cotización ↗';
  }
}
function renderInquiry(){
  const block=$('#product-inquiry'),chooser=$('#inquiry-contact'),
    label=$('#inquiry-contact-label');
  const previous=chooser.value;
  block.hidden=!selected||contacts.length===0;
  chooser.replaceChildren();
  if(block.hidden)return;
  for(const contact of contacts){
    const option=element('option',contact.label);option.value=contact.phone;chooser.append(option);
  }
  if(contacts.some(c=>c.phone===previous))chooser.value=previous;
  label.hidden=contacts.length===1;
  $('#quote-title').textContent=selected.emergency_fallback||selected.status==='sold_out'
    ?'Consulta disponibilidad y solicita cotización':'Solicita una cotización';
  refreshQuickInquiry();
  updateQuoteLink();
}
function refreshQuickInquiry(){
  const chooser=$('#inquiry-contact');
  const quick=$('#inquiry-quick');
  const phone=chooser.value||contacts[0]?.phone||'';
  const shortMessage=selected
    ?'Hola, POLADENT Casa Dental. Quisiera consultar precio y disponibilidad de '+selected.name+
      ' ('+selected.brand+'). Producto: '+shareProductUrl(selected)
    :'';
  const quickUrl=/^[1-9][0-9]{7,14}$/.test(phone)&&shortMessage
    ?'https://wa.me/'+phone+'?text='+encodeURIComponent(shortMessage):'';
  quick.hidden=!quickUrl;
  if(quickUrl)quick.href=quickUrl;
  else quick.removeAttribute('href');
  $('#inquiry-quick').nextElementSibling.hidden=!quickUrl;
}

$('#inquiry-contact').addEventListener('change',refreshQuickInquiry);
quoteForm.addEventListener('input',updateQuoteLink);
quoteForm.addEventListener('change',updateQuoteLink);
quoteForm.addEventListener('submit',event=>{
  // El formulario no debe recargar la página; al completarlo el usuario
  // activa el enlace real de WhatsApp con Enter o tocándolo.
  event.preventDefault();
  updateQuoteLink();
  if(quoteForm.reportValidity())quoteLink.focus();
});
quoteLink.addEventListener('click',event=>{
  updateQuoteLink();
  if(!quoteLink.hasAttribute('href')||!quoteForm.reportValidity())event.preventDefault();
});
quoteLink.addEventListener('keydown',event=>{
  if(quoteLink.getAttribute('aria-disabled')==='true'&&['Enter',' '].includes(event.key)){
    event.preventDefault();
    quoteForm.reportValidity();
  }
});
function open(p){
  selected=p;
  quoteForm.reset();
  const image=$('#detail-image');
  image.src=imageUrl(p.image_url);image.alt=p.name;
  for(const [id,value] of [
    ['detail-name',p.name],['detail-brand',p.brand],
     ['detail-status',p.emergency_fallback?'Precio y disponibilidad por confirmar':labels[p.status]],
    ['detail-description',p.description||''],['share-status','']]){
    document.getElementById(id).textContent=value||'';
  }
  history.replaceState(null,'',productUrl(p));
  drawDetailPrice(p);
  renderInquiry();
  if(!dialog.open)dialog.showModal();
  document.dispatchEvent(new CustomEvent('catalog:product-open',{detail:{id:String(p.id),brand:String(p.brand)}}));
}
$('#close-detail').onclick=()=>dialog.close();
dialog.onclose=()=>{selected=null;history.replaceState(null,'',brandUrl(brand.value));};
$('#share-product').onclick=async()=>{
  if(!selected)return;
  try{
    await navigator.clipboard.writeText(shareProductUrl(selected));
    $('#share-status').textContent='Enlace del producto copiado.';
  }catch{$('#share-status').textContent='Copia el enlace de la barra del navegador.';}
};
search.addEventListener('input',()=>{
  limit=12;clearTimeout(searchTimer);
  searchTimer=setTimeout(renderProducts,130);
});
brandsToggle.addEventListener('click',()=>{
  brandsExpanded=!brandsExpanded;
  drawBrands();
});
brand.addEventListener('change',()=>selectBrand(brand.value));
available.addEventListener('change',()=>{limit=12;renderProducts();});
copyBrand.onclick=async()=>{
  if(!brand.value)return;
  const url=brandUrl(brand.value);
  try{
    await navigator.clipboard.writeText(url);
    copyBrand.textContent='Enlace copiado ✓';
  }catch{
    // Evitar pintar una URL extensa en el botón y desordenar la ficha móvil.
    window.prompt('Copia el enlace de esta marca:',url);
    copyBrand.textContent='Copiar enlace';
  }
};
more.onclick=()=>{
  const previous=limit;
  limit+=12;
  appendCards(filtered.slice(previous,limit),previous);
  updatePagination();
  refreshCartButtons();
};
async function load(){
  // No bloquear el catálogo esperando a las vistas previas de WhatsApp.
  loadShareManifest().then(ids=>{shareIds=ids;if(selected)renderInquiry();updateCartLink();});
  try{
    const cfg=window.CATALOGO_FIREBASE||{};
    if(cfg.apiKey&&cfg.projectId&&cfg.appId){
      let data;
      try{
        // Una sola copia estática sirve a miles de visitas sin consumir Firestore.
        data=await loadPublicSnapshot();
      }catch(snapshotError){
        try{
          data=await loadPublicCatalog(cfg);
          saveLocallyVerifiedCatalog(data);
        }catch(firebaseError){
          console.warn('Firestore no disponible, se conserva la última presentación verificada:',
            firebaseError.message);
          data=restoreLocallyVerifiedCatalog()||await loadEmergencyCatalog();
        }
      }
      // La última decisión del administrador prevalece sobre el JSON de GitHub.
      try{
        const live=await readLivePricing(cfg);
        data=applyLivePricing(data,live);
        lastLivePricingCheck=Date.now();
      }catch(error){
        console.warn('Estado público de precios en vivo no disponible:',error.message);
      }
      if(data.publicSnapshot&&data.snapshotCapturedAt&&!data.emergencyFallback){
        const timestamp=new Date(data.snapshotCapturedAt);
        if(Number.isFinite(timestamp.getTime()))
          status.dataset.snapshot='Sincronizado '+timestamp.toLocaleString('es-VE',
            {timeZone:'America/Caracas',dateStyle:'short',timeStyle:'short'});
      }
      emergencyFallback=data.emergencyFallback===true;
      snapshotPriceWarning=data.snapshotPriceWarning===true;
      snapshotCapturedAt=data.snapshotCapturedAt||'';
      products=data.hasCatalogState||data.products.length?data.products:legacy();
      profiles=data.profiles;
      contacts=data.contacts;
      instagramProfiles=data.instagramProfiles||[];
      storefrontSettings=data.storefront;
      pricingEnabled=data.pricingEnabled===true;
      customerPortalEnabled=data.customerPortalEnabled===true;
     }else{
       try{
         const data=await loadPublicSnapshot();
         emergencyFallback=data.emergencyFallback===true;
         snapshotPriceWarning=data.snapshotPriceWarning===true;
         snapshotCapturedAt=data.snapshotCapturedAt||'';products=data.products;
         profiles=data.profiles;contacts=data.contacts;
         instagramProfiles=data.instagramProfiles||[];
         storefrontSettings=data.storefront;pricingEnabled=data.pricingEnabled===true;
         customerPortalEnabled=false;
       }catch{
         try{
           const data=restoreLocallyVerifiedCatalog()||await loadEmergencyCatalog();
           emergencyFallback=true;products=data.products;
           profiles=data.profiles;contacts=data.contacts;
           instagramProfiles=data.instagramProfiles||[];
           storefrontSettings=data.storefront||null;pricingEnabled=false;customerPortalEnabled=false;
         }catch{products=legacy();}
       }
     }
     const recoveryNotice=$('#catalog-emergency-alert');
     recoveryNotice.hidden=!emergencyFallback;
     if(emergencyFallback){
       // «Solo disponibles» no puede prometer existencias con datos históricos.
       available.checked=false;
       available.disabled=true;
       available.title='Disponibilidad sin verificar: consulta por WhatsApp.';
       $('#catalog-cart-intro').textContent='El catálogo funciona en modo consulta. Precios y existencia sujetos a confirmación por WhatsApp.';
     }
    if(pricingEnabled){
      $('#catalog-cart-intro').textContent='¿Necesitas varios productos? Consulta los montos por ficha y confirma el total por WhatsApp.';
      updateBcvBanner();
      refreshBcvRate();
    }
    setInterval(refreshBcvRate,30*60*1000);
    cartLines=restoreCart();
    catalogLoaded=true;
    renderCart();
    searchIndex=new Map(products.map(p=>[p.id,normalize(p.name+' '+p.brand+' '+(p.description||''))]));
    renderQuickAreas();
    const names=[...new Set([...products.map(p=>p.brand),...profiles.map(p=>p.name)])].sort();
    const fragment=document.createDocumentFragment();
    for(const name of names){
      const option=element('option',name);option.value=name;fragment.append(option);
    }
    brand.append(fragment);
    const fromLink=new URLSearchParams(location.search).get('marca');
    if(fromLink&&names.includes(fromLink))brand.value=fromLink;
    drawBrands();
    renderBrandHero();
    renderProducts();
    renderStorefront();
    // Listener en vivo. Respaldo REST moderado si hay errores de conexión.
    if(cfg.apiKey&&cfg.projectId){
      startRealtimeUpdates(cfg);
      setInterval(()=>{
        if(document.visibilityState==='visible'&&!catalogRealtimeReady)void refreshLivePricing();
      },LIVE_PRICING_POLL_MS);
      document.addEventListener('visibilitychange',()=>{
        if(document.visibilityState==='visible'&&Date.now()-lastLivePricingCheck>15000)
          void refreshLivePricing();
      });
      window.addEventListener('focus',()=>{
        if(Date.now()-lastLivePricingCheck>15000)void refreshLivePricing();
      });
      window.addEventListener('online',()=>void refreshLivePricing());
    }
    void startOptionalCustomerPortal();
    if(previewStorefront && window.parent!==window)
      window.parent.postMessage({type:'poladent:storefront-ready'},location.origin);
    const productId=new URLSearchParams(location.hash.slice(1)).get('producto');
    if(productId){
      const product=products.find(p=>String(p.id)===productId);
      if(product)open(product);
    }
  }catch(error){
    status.textContent='No pudimos cargar el catálogo. Intenta recargar la página.';
    console.error('Error de carga pública:',error);
  }
}
load();
