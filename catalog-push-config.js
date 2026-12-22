// Configuración pública. No contiene claves privadas ni credenciales de envío.
// Habilitar solo tras probar Firebase Cloud Messaging, Auth anónima y reglas.
globalThis.POLADENT_PUSH = Object.freeze({
  enabled: false,
  pilot: false,
  vapidKey: 'BG8P4gMey72o72NrqnlEuuI8Qvf7XM_E96J9jZiYrirF0PGwxJbz3kC0Sb_ijSuWYjc1Ay6MtJTKf4XsgFhalAg',
  firebase: Object.freeze({
    apiKey: 'AIzaSyD0G0LjzGH-6uwUqXTETWh99TCeJuhrmhg',
    authDomain: 'catalogo-poladent.firebaseapp.com',
    projectId: 'catalogo-poladent',
    messagingSenderId: '1031541087641',
    appId: '1:1031541087641:web:c7898a966258c660f68708'
  })
});
