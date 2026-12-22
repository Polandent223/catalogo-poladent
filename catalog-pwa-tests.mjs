import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inflateSync} from 'node:zlib';
const read=path=>readFileSync(new URL('./'+path,import.meta.url),'utf8');
const manifest=JSON.parse(read('manifest.webmanifest'));
assert.equal(manifest.display,'standalone');
assert.ok(manifest.name.includes('POLADENT'));
assert.equal(manifest.start_url,'./?catalogo=1');
assert.equal(manifest.scope,'./');
assert.ok(manifest.icons.some(icon=>icon.sizes==='192x192'));
assert.ok(manifest.icons.some(icon=>icon.sizes==='512x512'));
assert.ok(manifest.icons.some(icon=>icon.src.includes('icon-maskable-512.png')&&icon.purpose==='maskable'));
for(const n of [192,512,180]){
 const png=readFileSync(new URL('./icons/icon-'+n+'.png',import.meta.url));
 assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
 assert.equal(png.readUInt32BE(16),n);
 assert.equal(png.readUInt32BE(20),n);
}
const maskable=readFileSync(new URL('./icons/icon-maskable-512.png',import.meta.url));
assert.equal(maskable.readUInt32BE(16),512);
assert.equal(maskable.readUInt32BE(20),512);
// Android SplashScreen aplica recorte circular: el diente debe permanecer en
// la zona central de seguridad del ícono maskable (no llenar todo el lienzo).
assert.equal(maskable[25],2,'El ícono usa PNG RGB de 8 bits.');
let at=8, parts=[];
while(at<maskable.length){
 const len=maskable.readUInt32BE(at);
 const kind=maskable.toString('ascii',at+4,at+8);
 if(kind==='IDAT')parts.push(maskable.subarray(at+8,at+8+len));
 at+=len+12;
 if(kind==='IEND')break;
}
const pixels=inflateSync(Buffer.concat(parts));
const stride=1+512*3;
let minX=512,minY=512,maxX=0,maxY=0,seen=0;
for(let y=0;y<512;y++){
 assert.equal(pixels[y*stride],0,'Canal PNG sin filtros de línea.');
 for(let x=0;x<512;x++){
  const i=y*stride+1+x*3;
  if(pixels[i]<238||pixels[i+1]<238||pixels[i+2]<238){
   minX=Math.min(minX,x);maxX=Math.max(maxX,x);
   minY=Math.min(minY,y);maxY=Math.max(maxY,y);seen++;
  }
 }
}
assert.ok(seen>1000,'Debe aparecer el diente original.');
assert.ok(minX>=125&&maxX<=387&&minY>=125&&maxY<=387,
 'El diente debe quedar completo dentro de la zona de seguridad Android.');
const page=read('index.html');
assert.ok(page.includes('rel="manifest" href="manifest.webmanifest?v=logo-centrado-20261211-v2"'));
assert.ok(page.includes('rel="apple-touch-icon"'));
assert.ok(page.includes('catalog-install.js?v=20261214-iphone-guide1'));
assert.ok(page.includes('welcome.js?v=20261211-pwa1'));
assert.ok(page.includes('id="catalog-pwa-guide"'));
assert.ok(page.includes('id="catalog-ios-install-guide"'));
assert.ok(page.includes('id="catalog-ios-open-safari"'));
assert.ok(page.includes('id="catalog-ios-copy"'));
assert.ok(page.includes('Añadir a pantalla de inicio'));
assert.ok(page.includes('Editar acciones'));
assert.ok(page.includes('Abrir como app web'));
assert.ok(page.includes('Diente original de POLADENT'));
assert.ok(page.includes('id="catalog-offline-alert"'));
assert.ok(page.includes('id="cart-whatsapp"'),'Conservar consulta original por WhatsApp');
assert.ok(page.includes('id="premium-brand-logo"'),'No sustituir el logotipo comercial');
const installer=read('catalog-install.js');
assert.ok(installer.includes('beforeinstallprompt'));
assert.ok(installer.includes('appinstalled'));
assert.ok(page.includes('Añadir a pantalla de inicio'));
assert.ok(page.includes('Activa «Abrir como app web»'));
assert.ok(page.includes('Editar acciones'));
assert.ok(installer.includes('iosGuide.hidden=!ios'));
assert.ok(installer.includes('appinstalled'));
assert.ok(installer.includes('WhatsApp'));
assert.ok(installer.includes('safariOnIphone'));
assert.ok(installer.includes('iosGuide.hidden=!ios'));
assert.ok(installer.includes('navigator.clipboard.writeText'));
assert.ok(installer.includes('No se instaló porque cancelaste'));
assert.ok(installer.includes('ícono del diente original'));
assert.ok(installer.includes("serviceWorker.register('./catalog-sw.js'"));
const sw=read('catalog-sw.js');
assert.ok(sw.includes("request.mode!=='navigate'"),'No almacenar productos, imágenes, Firebase ni API');
assert.ok(sw.includes("cache:'no-store'"),'La app siempre carga HTML nuevo');
assert.ok(sw.includes('app-offline.html'));
assert.ok(!sw.includes('catalog-public-snapshot.json'),'No guardar un inventario obsoleto offline');
assert.ok(!sw.includes('catalogProducts'),'Nunca acceder a documentos privados');
assert.ok(read('app-offline.html').includes('No hay conexión a Internet'));
const app=read('public-catalog.js');
assert.ok(app.includes('startRealtimeUpdates(cfg)'));
assert.ok(app.includes("import('./catalog-realtime.js?v=20261211-pwa1')"));
assert.ok(app.includes('!catalogRealtimeReady'));
assert.ok(app.includes('cartLines=restoreCart()'));
assert.ok(app.includes('renderProducts();renderCart();'));
assert.ok(read('catalog-realtime.js').includes("doc(db,'catalogPublic','_catalog_contacts')"));
assert.ok(read('catalog-realtime.js').includes('onSnapshot('));
assert.ok(!read('catalog-realtime.js').includes('catalogProducts'));
assert.ok(read('welcome.js').includes('public-catalog.js?v=20261211-pwa1'));
console.log('POLADENT PWA: instalación Android/iPhone, sin caché de inventario y cambios en vivo comprobados.');

await import('./catalog-share-tests.mjs');
