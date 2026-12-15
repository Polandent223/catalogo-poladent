// Fail-closed upgrade: preserve every non-Spark rule currently active in Firebase.
// Replace only the known Spark v1 section. Do not deploy on unexpected drift.
import fs from 'node:fs';
const release=JSON.parse(fs.readFileSync('previous-firestore-release.json','utf8'));
const ruleset=JSON.parse(fs.readFileSync('previous-firestore-ruleset.json','utf8'));
const committed=fs.readFileSync('firestore.rules','utf8').replace(/\r\n/g,'\n');
const baseline=fs.readFileSync('firestore.spark-v3.rules','utf8').replace(/\r\n/g,'\n');
if(!String(release.rulesetName||'').startsWith('projects/catalogo-poladent/rulesets/')||
 release.rulesetName!==ruleset.name)
 throw Error('Ruleset remoto no corresponde al proyecto Poladent.');
const files=(ruleset.source?.files||[]).filter(f=>
 typeof f.content==='string' &&
 ['firestore.rules','firestore.spark-merged.rules'].includes(f.name) &&
 f.content.includes('service cloud.firestore') &&
 f.content.includes('match /sparkQuotes/{ref}'));
if(files.length!==1)throw Error('No se pudo identificar de forma única el archivo activo de reglas (respaldo preservado).');
const file=files[0];
console.log('Archivo activo reconocido:',file.name);
const original=file.content.replace(/\r\n/g,'\n');
const marker='    // Piloto Spark: las credenciales PIN';
const closeMarker='\n  }\n}';
function parts(value){
 const start=value.indexOf(marker),end=value.lastIndexOf(closeMarker);
 if(start<0||end<=start)throw Error('No se identificaron límites de las reglas Spark. Se cancela el despliegue.');
 return {start,end,spark:value.slice(start,end).trim()};
}
const old=parts(baseline),live=parts(original),next=parts(committed);
if(live.spark!==old.spark&&live.spark!==next.spark){
 console.error('La versión Spark activa no coincide con la versión respaldada ni con la nueva.');
 console.error('Se cancela para proteger cambios concurrentes en Firestore.');
 process.exit(2);
}
for(const match of ['match /sparkQuoteCodes/{code}','match /sparkQuoteSellers/{uid}',
 'match /sparkQuotes/{ref}','match /sparkQuoteResponses/{ref}',
 'match /sparkQuoteCancellationRequests/{ref}',
 'match /sparkQuotePaymentReports/{ref}']){
 if(!next.spark.includes(match))throw Error('Falta una colección obligatoria de cotizaciones: '+match);
}
const merged=original.slice(0,live.start)+committed.slice(next.start,next.end).trimEnd()+original.slice(live.end);
fs.writeFileSync('firestore.spark-merged.rules',merged);
console.log('Respaldo validado. Se conservan todas las reglas fuera de Spark. Solo se amplían controles de respuesta y cierre de cotizaciones.');
