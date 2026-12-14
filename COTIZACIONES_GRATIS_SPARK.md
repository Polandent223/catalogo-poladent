# POLADENT · Cotizaciones gratuitas con Firebase Spark

## Decisión
No activar Blaze ni desplegar Cloud Functions. La nueva versión usa **Firebase Authentication (correo/contraseña técnico para el PIN)** y **Firestore** dentro de las cuotas disponibles de Spark. Se debe vigilar el consumo de las cuotas gratuitas: los límites no son ilimitados.

## Páginas de prueba
- Administrador: https://catalogopoladent.com/cotizaciones-gratis-admin.html
- Vendedor: https://catalogopoladent.com/cotizaciones-gratis-vendedor.html#pedido=ID=2&ref=POL-20261214-A1B2C3D4 (el ID debe ser un producto real; se recomienda utilizar el enlace original de un pedido).
- Cliente: `cotizacion-gratis-revisada.html` con cantidades en el fragmento del enlace. Es un resumen **no firmado**, no es factura ni contiene confirmación de pago.

## Seguridad y diferencias frente a Cloud Functions
- Los PIN (mínimo 10 caracteres) se guardan como contraseñas en **Firebase Authentication**, nunca como texto ni hash accesible en Firestore.
- El administrador crea las cuentas con una app secundaria de Firebase Auth, desde la página de administración. Para cambiar un PIN se crea una credencial técnica nueva y se desautoriza la anterior mediante los documentos de autorización. La cuenta antigua de Auth podrá eliminarse manualmente tras la comprobación.
- El enlace inicial contiene solo referencia, identificadores y cantidades. Los números telefónicos quedan en `sparkQuotes`, restringidos a administrador y vendedor asignado.
- El vendedor no puede marcar un pago como verificado ni acceder a otro vendedor; el administrador puede reasignar.
- Los precios **no son vinculantes** en el enlace compartido. No se guarda un total acreditado por el servidor. La confirmación de precios, tasa BCV, existencias, pagos y facturación sigue siendo manual en WhatsApp.
- Los vendedores solo pueden iniciar sesión después de que el administrador cree o restablezca sus credenciales técnicas. La opción Email/Password debe estar habilitada en Firebase Authentication.
- El acceso está sometido a los límites gratuitos de Firebase Auth y Firestore.
- Si se cambia el PIN, las cotizaciones antiguas deben reasignarse a la nueva credencial usando el administrador.

## Antes de publicar reglas
1. Confirmar que `node spark-quote-rules-tests.mjs` pasó dentro del emulador de Firestore de GitHub Actions.
2. **No publicar reglas por push**: la operación está reservada al workflow manual `.github/workflows/spark-quote-rules-deploy.yml`, que hace copia de las reglas activas y se detiene si no coinciden con la versión anterior conocida.
3. La cuenta `poladent-gh-deployer@catalogo-poladent.iam.gserviceaccount.com` necesita el rol de despliegue de reglas; el propietario puede concederlo en Cloud Shell con:

   ```bash
   gcloud projects add-iam-policy-binding catalogo-poladent \
     --member="serviceAccount:poladent-gh-deployer@catalogo-poladent.iam.gserviceaccount.com" \
     --role="roles/firebaserules.admin"
   ```

4. En GitHub Actions ejecutar **Publicar solo reglas Spark de vendedores (manual)** con la rama `main` y el texto `REGLAS-SPARK-POLADENT`. Si se detectan diferencias respecto a las reglas activas, **no** reemplazarlas sin revisión previa.
5. Tras el éxito, crear `VEN-001` con PIN fuerte, iniciar sesión desde otro navegador y revisar un pedido de prueba; comprobar que un vendedor distinto no pueda leerlo y que solo el administrador marque `pagada`.
6. Cuando pase la prueba real, cambiar el botón «Soy vendedor» del resumen para usar la página gratuita. No enviar aún la página a clientes sin esa verificación.

**No ejecutar el workflow antiguo de cotizaciones con Cloud Functions**: necesita Blaze y no pertenece a esta solución. El catálogo público y su carrito actual se conservan.
