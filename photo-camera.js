// Captura local, sin IA generativa ni publicación. El resultado mantiene las
// proporciones y los colores de la fotografía; exige una revisión visual.
import {prepareAutomaticPhoto,prepareBackground,composePhoto,imageFile} from './photo-studio-render.js?v=20270102-camera1';
export async function prepareCameraDraft(file,template){
 const result=await prepareAutomaticPhoto(file);
 const background=await prepareBackground(template.url);
 try{
  const canvas=document.createElement('canvas');canvas.width=canvas.height=1254;
  composePhoto(canvas,background,result.cutout,result.layout);
  return {...result,template,preview:canvas};
 }finally{background.close();}
}
export async function uploadCameraDraft(draft,uploadImage){
 const original=await uploadImage(await imageFile(draft.original,'foto-original'));
 const cutout=await uploadImage(await imageFile(draft.cutout,'recorte'));
 const composite=await uploadImage(await imageFile(draft.preview,'poladent'));
 return {original,cutout,composite,revision:draft.template.revision,layout:draft.layout};
}
