// Composición local: el recorte transparente conserva los píxeles del producto.
// Ninguna imagen se publica desde este módulo.
export const DEFAULT_LAYOUT={scale:.76,anchor:.92};
const MAX_BYTES=20*1024*1024;
export async function imageBitmapFor(source,{signal}={}){
 let blob=source;
 if(typeof source==='string'){
  const url=new URL(source,location.href);
  if(url.protocol!=='https:'&&url.origin!==location.origin)throw Error('Se requiere un enlace HTTPS.');
  const result=await fetch(url.href,{credentials:'omit',mode:'cors',signal});
  if(!result.ok)throw Error('No se pudo abrir la imagen. Comprueba el enlace.');
  blob=await result.blob();
 }
 if(!blob||blob.size>MAX_BYTES||!['image/png','image/webp','image/jpeg','image/avif','image/heic','image/heif'].includes(blob.type))throw Error('Formato o tamaño no compatible (PNG, WebP, JPEG o AVIF, hasta 20 MB).');
 let bitmap;try{bitmap=await createImageBitmap(blob);}catch{throw Error('No se pudo abrir la imagen. En iPhone, usa una foto JPEG o un formato compatible.');}
 if(bitmap.width<20||bitmap.height<20||bitmap.width*bitmap.height>40000000){bitmap.close();throw Error('Dimensiones de imagen inválidas.');}
 return bitmap;
}
function canvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
async function sourceSurface(source){
 const bitmap=await imageBitmapFor(source);
 const scale=Math.min(1,1800/Math.max(bitmap.width,bitmap.height));
 const w=Math.round(bitmap.width*scale),h=Math.round(bitmap.height*scale);
 const surface=canvas(w,h),ctx=surface.getContext('2d',{willReadFrequently:true});
 ctx.drawImage(bitmap,0,0,w,h);bitmap.close();return {surface,ctx,w,h};
}
function trimTransparent(surface){
 const w=surface.width,h=surface.height,ctx=surface.getContext('2d',{willReadFrequently:true});
 const data=ctx.getImageData(0,0,w,h).data;
 let left=w,top=h,right=-1,bottom=-1,transparent=0;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const a=data[(y*w+x)*4+3];if(a<8)transparent++;
  if(a>8){left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=Math.max(bottom,y);}
 }
 if(transparent<w*h*.01||right<0||bottom<0)throw Error('La imagen no tiene un recorte transparente utilizable. Prepara primero el recorte del producto.');
 const cut=canvas(right-left+1,bottom-top+1);cut.getContext('2d').drawImage(surface,left,top,cut.width,cut.height,0,0,cut.width,cut.height);
 return cut;
}
export async function prepareTransparent(source){
 const {surface}=await sourceSurface(source);return trimTransparent(surface);
}
// Recorte asistido y conservador: únicamente elimina blancos neutros
// contiguos al perímetro. No genera, repinta ni modifica los colores del objeto.
export function removeLightBorder(data,w,h){
 if(!w||!h||data.length!==w*h*4)throw Error('Dimensiones inválidas.');
 const white=i=>{const j=i*4,r=data[j],g=data[j+1],b=data[j+2];return data[j+3]<8||(Math.min(r,g,b)>=245&&Math.max(r,g,b)-Math.min(r,g,b)<=10);};
 let border=0,whiteBorder=0;
 const seen=new Uint8Array(w*h),queue=new Uint32Array(w*h);let head=0,tail=0;
 const enqueue=i=>{if(!seen[i]&&white(i)){seen[i]=1;queue[tail++]=i;}};
 const edge=i=>{border++;if(white(i)){whiteBorder++;enqueue(i);}};
 for(let x=0;x<w;x++){edge(x);if(h>1)edge((h-1)*w+x);}
 for(let y=1;y<h-1;y++){edge(y*w);if(w>1)edge(y*w+w-1);}
 if(whiteBorder/border<.90)throw Error('El perímetro no es suficientemente blanco y uniforme. Usa un recorte manual.');
 while(head<tail){const i=queue[head++],x=i%w,y=Math.floor(i/w);
  if(x)enqueue(i-1);if(x<w-1)enqueue(i+1);if(y)enqueue(i-w);if(y<h-1)enqueue(i+w);
 }
 if(tail<w*h*.08||tail>w*h*.985)throw Error('No se pudo separar el fondo con seguridad. Usa un recorte manual.');
 for(let k=0;k<tail;k++)data[queue[k]*4+3]=0;
 return tail;
}
export async function prepareLightBackground(source){
 const {surface,ctx,w,h}=await sourceSurface(source),im=ctx.getImageData(0,0,w,h);
 removeLightBorder(im.data,w,h);ctx.putImageData(im,0,0);return trimTransparent(surface);
}
// Recorte de fotografías recién tomadas: se prueba únicamente con un perímetro
// liso que contraste con el objeto. No se extrapolan píxeles ni se modifica RGB.
export function removeUniformBorder(data,w,h){
 if(w<20||h<20||data.length!==w*h*4)throw Error('La fotografía es demasiado pequeña.');
 const edge=[];
 for(let x=0;x<w;x++){edge.push(x,(h-1)*w+x);}
 for(let y=1;y<h-1;y++)edge.push(y*w,y*w+w-1);
 const channels=[[],[],[]];
 for(const i of edge){const j=i*4;for(let k=0;k<3;k++)channels[k].push(data[j+k]);}
 const bg=channels.map(values=>{values.sort((a,b)=>a-b);return values[Math.floor(values.length/2)];});
 const distance=i=>{const j=i*4;return Math.max(Math.abs(bg[0]-data[j]),Math.abs(bg[1]-data[j+1]),Math.abs(bg[2]-data[j+2]));};
 const near=i=>data[i*4+3]<8||distance(i)<=15;
 if(edge.filter(near).length/edge.length<.96)throw Error('El fondo no es lo bastante uniforme. Toma otra foto sobre una superficie lisa y de color contrastante.');
 const seen=new Uint8Array(w*h),queue=new Uint32Array(w*h);let head=0,tail=0;
 const add=i=>{if(!seen[i]&&near(i)){seen[i]=1;queue[tail++]=i;}};
 for(const i of edge)add(i);
 while(head<tail){const i=queue[head++],x=i%w,y=Math.floor(i/w);
  if(x)add(i-1);if(x<w-1)add(i+1);if(y)add(i-w);if(y<h-1)add(i+w);
 }
 if(tail<w*h*.12||tail>w*h*.975)throw Error('No se distingue suficientemente el producto del fondo. Usa más contraste y deja espacio alrededor.');
 // No recortar una foto que ya presenta un producto cortado por el encuadre.
 let l=w,r=-1,t=h,b=-1,highContrast=0,remaining=0;
 for(let i=0;i<w*h;i++){if(seen[i]||data[i*4+3]<8)continue;const x=i%w,y=Math.floor(i/w);l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);remaining++;if(distance(i)>35)highContrast++;}
 if(l<Math.max(1,w*.005)||r>=w-1-Math.max(1,w*.005)||t<Math.max(1,h*.005)||b>=h-1-Math.max(1,h*.005)||remaining<1||highContrast/remaining<.35)throw Error('No puedo confirmar un contorno completo. Centra el producto, aléjate un poco y usa un fondo contrastante.');
 for(let k=0;k<tail;k++)data[queue[k]*4+3]=0;
 return tail;
}
export async function prepareOriginalPhoto(source){return (await sourceSurface(source)).surface;}
export async function prepareAutomaticPhoto(source){
 const {surface,ctx,w,h}=await sourceSurface(source);
 const original=canvas(w,h);original.getContext('2d').drawImage(surface,0,0);
 const im=ctx.getImageData(0,0,w,h);
 let transparent=0;for(let i=3;i<im.data.length;i+=4)if(im.data[i]<8)transparent++;
 let method='transparencia';
 if(transparent<w*h*.01){removeUniformBorder(im.data,w,h);ctx.putImageData(im,0,0);method='fondo uniforme';}
 const cutout=trimTransparent(surface);
 const ratio=cutout.width/cutout.height;
 // Los objetos horizontales se centran un poco más; los altos se apoyan
 // sobre la plataforma. Siempre se usa una única escala para ambos ejes.
 const layout={scale:.82,anchor:ratio>1.35?.80:.90};
 return {original,cutout,layout,method};
}
export async function prepareBackground(source){
 const bitmap=await imageBitmapFor(source);
 if(Math.abs(bitmap.width/bitmap.height-1)>.015){bitmap.close();throw Error('Selecciona un fondo cuadrado (1:1).');}
 return bitmap;
}
export function composePhoto(target,background,foreground,layout=DEFAULT_LAYOUT){
 const w=target.width,h=target.height,ctx=target.getContext('2d');
 if(!background||!foreground)throw Error('Faltan el fondo o el recorte.');
 ctx.clearRect(0,0,w,h);ctx.drawImage(background,0,0,w,h);
 const scale=Math.min(w*layout.scale/foreground.width,h*layout.scale/foreground.height);
 const fw=foreground.width*scale,fh=foreground.height*scale,x=(w-fw)/2,y=h*layout.anchor-fh;
 // Sombra discreta sobre la plataforma; nunca por encima del producto.
 ctx.save();ctx.translate(w/2,h*layout.anchor-2);ctx.scale(1,.13);
 const radius=Math.max(12,fw*.5),gradient=ctx.createRadialGradient(0,0,0,0,0,radius);
 gradient.addColorStop(0,'rgba(24,49,70,.19)');gradient.addColorStop(1,'rgba(24,49,70,0)');
 ctx.fillStyle=gradient;ctx.fillRect(-radius,-radius,radius*2,radius*2);ctx.restore();
 ctx.drawImage(foreground,x,y,fw,fh);
}
export async function imageFile(surface,name){
 const blob=await new Promise(resolve=>surface.toBlob(resolve,'image/webp',.94));if(!blob)throw Error('No se pudo preparar la fotografía.');
 return new File([blob],name+(blob.type==='image/webp'?'.webp':'.png'),{type:blob.type||'image/png'});
}
