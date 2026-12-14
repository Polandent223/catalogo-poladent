import fs from 'node:fs';
import crypto from 'node:crypto';
const release=JSON.parse(fs.readFileSync('previous-firestore-release.json','utf8'));
const ruleset=JSON.parse(fs.readFileSync('previous-firestore-ruleset.json','utf8'));
const committed=fs.readFileSync('firestore.rules','utf8').replace(/\r\n/g,'\n');
const expectedPreviousSHA256='628c34de53ef254f7f953158031310f9ef9d7eedbecd075671aca76a7f0a8788';
if(!String(release.rulesetName||'').startsWith('projects/catalogo-poladent/rulesets/')||
 release.rulesetName!==ruleset.name)
 throw Error('El ruleset remoto no corresponde a Poladent. Cancelado.');
const file=(ruleset.source?.files||[]).find(f=>f.name==='firestore.rules');
if(!file||typeof file.content!=='string')throw Error('No se pudo obtener el contenido activo de Firestore.');
const original=file.content.replace(/\r\n/g,'\n');
const liveSHA=crypto.createHash('sha256').update(original).digest('hex');
if(liveSHA!==expectedPreviousSHA256){
 console.error('Las reglas remotas cambiaron desde el respaldo verificado. No sobrescribir.');
 console.error('SHA256 remoto:',liveSHA);
 process.exit(2);
}
const marker='    // Piloto Spark: las credenciales PIN';
const start=committed.indexOf(marker),end=committed.lastIndexOf('\n  }\n}');
if(start<0||end<start)throw Error('No existe el módulo Spark delimitado en el repositorio.');
const addition=committed.slice(start,end).trimEnd();
if(!addition.includes('match /sparkQuotes/{ref}')||
 !addition.includes('match /sparkQuoteSellers/{uid}')||
 !addition.includes('match /sparkQuoteCodes/{code}'))
 throw Error('Las reglas Spark están incompletas.');
const close=original.lastIndexOf('\n  }\n}');
if(close<0)throw Error('El cierre de reglas remotas no es el esperado.');
const merged=original.slice(0,close)+'\n\n'+addition+original.slice(close);
fs.writeFileSync('firestore.spark-merged.rules',merged);
console.log('Respaldo remoto verificado con SHA256. Se preservan todas las reglas activas y se agregan exclusivamente las del piloto Spark.');
