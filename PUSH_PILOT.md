# Piloto privado de avisos push de POLADENT

Estado de esta rama: preparado, NO activado y NO desplegado. No toca ventas, precios, cotizaciones ni los registros de inventario. El catálogo y su bandeja de Novedades siguen activos.

## Requisitos pendientes
1. COMPLETADO: verificada FCM HTTP v1 habilitada en Spark y generado certificado Web Push VAPID. Se agregó únicamente la clave pública a la configuración de prueba.
2. Habilitar Firebase Authentication anónima para identificaciones independientes de dispositivos. El cliente no pide nombre, teléfono ni correo. No registrar automáticamente ni sin permiso explícito.
3. Probar las reglas Firestore nuevas contra emulador y contra la versión de reglas actualmente desplegada. Respaldar antes y publicar únicamente las nuevas reglas de suscripción. No desplegar Functions, no cambiar facturación ni reglas de vendedores.
4. Crear/autorizar una identidad de envío dedicada con permisos estrictamente necesarios para leer anuncios, administrar registros push y enviar FCM, usando federación de GitHub existente. Guardar la referencia de cuenta en el secreto **GCP_PUSH_SA** del ambiente firebase-production. Revisar los riesgos de acceso IAM (el SDK Admin no está sujeto a reglas Firestore). No guardar JSON de cuenta de servicio ni credenciales en Git.
5. En una publicación de prueba aislada, configurar la clave VAPID pública y activar `pilot:true` y mantener `enabled:false` en catalog-push-config.js; verificar y actualizar el service worker de esa publicación. Para que la prueba represente el dominio real, usar un origen de prueba autorizado o despliegue controlado.
6. Registrar únicamente el teléfono de prueba del propietario: abrir `?catalogo=1&pushpilot=1`, tocar activar avisos y obtener el código de prueba. Las reglas impiden cualquier alta si falta configuración; solo se permite el UID autorizado durante el piloto. En Firestore crear catalogPushControl/settings (privado) con enabled=false, registration_enabled=false, test_uid (UID anónimo de ese dispositivo), test_product_id (ID de un producto publicado). Repetir el alta. No compartir tokens ni UID en repositorio ni logs.
7. Lanzar el workflow manual con mode=test y confirmación POLADENT-PUSH. Verificar recepción en Android e iPhone instalado si disponible, aplicación cerrada, y enlace que abre exactamente el producto correcto. FCM acepta el mensaje, pero solo el dispositivo puede confirmar la recepción.
8. Si las pruebas son correctas, publicar los cambios, cambiar la configuración del cliente a enabled:true y pilot:false; activar los interruptores privados enabled=true y registration_enabled=true, activated_at (fecha ISO actual de activación, excluye avisos antiguos) y la variable de repositorio POLADENT_PUSH_SCHEDULE=enabled. No se cobran envíos FCM; GitHub Actions ejecutará cada 15 minutos aproximadamente, con posibles demoras. Se mantiene Firebase Spark, sin Blaze. Vigilar cuotas de Firestore y GitHub.
9. La tarea de envío no modifica los anuncios ni los precios. Lee la bandeja, vuelve a verificar producto disponible y envía solo avisos posteriores al alta del dispositivo y activación. Límite inicial de 200 dispositivos; si se excede, el proceso rechaza envío y exige revisar cuotas/arquitectura. El historial privado registra cada intento de envío. Un intento ambiguo no se repite automáticamente para no duplicar promociones; revisar registros failed/started antes de reenviar.

## Verificación funcional
- Producto nuevo Automático: aparece en bandeja; luego se procesa por el servicio.
- Producto Manual: solo se anuncia con el botón existente.
- Producto Sin notificación: no aparece nuevo aviso.
- Desactivar avisos elimina el registro voluntario y la suscripción FCM.
- Permiso denegado o dispositivo incompatible: explicar y mantener el catálogo disponible.
- Cotizaciones, carrito, login vendedor y precios: pruebas de regresión antes de combinar con main.
- iPhone: aplicación web añadida a inicio, iOS 16.4+ y permiso explícito.
