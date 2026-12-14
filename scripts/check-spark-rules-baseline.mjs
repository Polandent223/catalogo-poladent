import fs from 'node:fs';
const release=JSON.parse(fs.readFileSync('previous-firestore-release.json','utf8'));
const ruleset=JSON.parse(fs.readFileSync('previous-firestore-ruleset.json','utf8'));
const expected=fs.readFileSync('firestore.before-spark.rules','utf8').replace(/\r\n/g,'\n').trim();
const next=fs.readFileSync('firestore.rules','utf8').replace(/\r\n/g,'\n').trim();
if(!String(release.rulesetName||'').startsWith('projects/catalogo-poladent/rulesets/')){
 throw Error('El ruleset remoto no corresponde a Poladent. Se canceló sin modificar Firestore.');
}
const files=ruleset.source?.files||[];
const actualFile=files.find(f=>f.name==='firestore.rules')||files.find(f=>typeof f.content==='string'&&f.content.includes('service cloud.firestore'));
if(!actualFile)throw Error('No se pudo identificar la copia de reglas en Firebase. No publicar.');
const current=actualFile.content.replace(/\r\n/g,'\n').trim();
if(current===next){console.log('Las reglas Spark ya coinciden con las activas.');process.exit(0);}
if(current!==expected){
 console.error('Las reglas activas de Firebase son diferentes de la versión anterior conocida.');
 console.error('No se publicará una versión que pueda sobrescribir permisos existentes.');
 process.exit(2);
}
if(!next.startsWith(expected.slice(0,expected.lastIndexOf('  }\n}')).trim())){
 console.warn('Se ha insertado el módulo antes del cierre de reglas. Verifica los cambios de la PR.');
}
console.log('Copia actual coincide con base anterior. Puede publicarse la ampliación Spark con respaldo guardado.');