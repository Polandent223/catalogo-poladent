// Una única escucha pública de Firebase; los cambios se muestran sin recargar la app.
// Solo observa catalogPublic/_catalog_contacts. Nunca abre el inventario privado.
import {initializeApp} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js';
import {getFirestore,doc,onSnapshot} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js';
import {parseLivePricingData} from './catalog-live-pricing.js?v=20261211-catalogo-pwa1';

const OFFICIAL_PROJECT='catalogo-poladent';
export function startCatalogRealtime(config,onChange,onError){
 if(config?.projectId!==OFFICIAL_PROJECT||!config.apiKey||!config.appId||
    typeof onChange!=='function')throw Error('Configuración de catálogo público no válida.');
 const app=initializeApp(config,'poladent-public-catalog-listener');
 const db=getFirestore(app);
 const reference=doc(db,'catalogPublic','_catalog_contacts');
 return onSnapshot(reference,{includeMetadataChanges:false},snapshot=>{
  if(!snapshot.exists()||snapshot.metadata.fromCache)return;
  try{onChange(parseLivePricingData(snapshot.data()));}
  catch(error){onError?.(error);}
 },error=>onError?.(error));
}
