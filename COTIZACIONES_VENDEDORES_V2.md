# Cotizaciones revisadas por vendedores · POLADENT 02

## Estado
Código preparado en la rama de desarrollo. **No es un despliegue de producción**.
La publicación exige desplegar las funciones Cloud Functions, comprobar Auth/Firestore,
crear los PIN y ejecutar una compra de prueba con los tres vendedores. No cambiar
automáticamente el catálogo principal ni sus reglas sin estas comprobaciones.

## Flujo real previsto
1. El cliente crea su carrito actual (máximo 20 referencias) y comparte el enlace
   original por el WhatsApp único de POLADENT. No se modificó su formulario.
2. En el resumen \`solicitud.html\` el vendedor pulsa **Soy vendedor · Revisar cotización**.
   Se abre \`cotizaciones-vendedor.html#pedido=...&ref=POL-...\`.
3. El vendedor inicia sesión con \`VEN-001\` (identificador visible) y PIN privado
   de 10 o más caracteres, configurados por el administrador.
4. La primera apertura crea una cotización en Firestore, asociada a ese vendedor
   y a una sede fija (Valencia o Maracay). El resto de vendedores no puede
   editarla. Los productos se leen del catálogo público por ID: no se aceptan
   precios, nombres ni existencias aportados por el enlace.
5. Las cantidades visibles comienzan en lo solicitado si el artículo figura
   disponible y en cero si está agotado. El vendedor verifica físicamente y
   ajusta los botones **+** y **−** antes de confirmar.
6. El vendedor pega el teléfono del cliente desde el chat **una sola vez**,
   porque el enlace público actual deliberadamente no contiene teléfono.
7. **Guardar revisión** registra revisión, productos, vendedor, sede,
   tasa disponible y nota. Se emite un token aleatorio, de lectura,
   que solo se guarda en el servidor como SHA-256.
8. **Enviar al cliente** abre WhatsApp con su número y el enlace
   \`cotizacion-revisada.html\`. El vendedor toca **Enviar** en WhatsApp.
9. El cliente consulta la revisión sin PIN (solo lectura) y puede
   usar **Guardar como PDF / Imprimir**. La revisión posterior invalida
   el enlace anterior; los datos del cliente no figuran en el enlace público.
10. El vendedor marca aceptada, pago pendiente, comprobante por verificar
    o cancelada. Solo un administrador marca **Pagada** y **Entregada**
    tras verificar esos hechos. Un clic de WhatsApp jamás equivale
    a pago confirmado.

## Administración
Entrar en \`cotizaciones-admin.html\` desde \`admin.html\` con una cuenta
de administrador de Firebase autorizada en \`catalogAdmins/{uid}\`.
Configurar códigos y asignación fija:

- \`VEN-001\`, Valencia, PIN privado fuerte;
- \`VEN-002\`, Valencia, PIN privado fuerte;
- \`VEN-003\`, Maracay, PIN privado fuerte;

**Las sedes son ejemplos**: el dueño decide las asignaciones reales.
La interfaz permite modificar la sede, reemplazar el PIN y desactivar un vendedor.
Nunca colocar PIN reales en GitHub, documentos públicos o el WhatsApp compartido.

## Despliegue y protección
Las nuevas operaciones se ejecutan mediante las Cloud Functions callable
de \`functions/seller-quotes.cjs\` exportadas en \`functions/index.js\`.
No se añadieron permisos Firestore directos: las colecciones
\`quoteSellers\`, \`quoteSellerSessions\` y \`sellerQuotes\` siguen
inaccesibles al cliente bajo las reglas actuales.
Para un despliegue real se requieren los permisos, configuración y plan
de Firebase que permitan publicar estas funciones.

- Ejecutar los tests existentes y \`node seller-quotes-tests.mjs\`.
- Comprobar en una cuenta de pruebas: códigos erróneos, PIN bloqueado,
  dos vendedores intentando abrir el mismo pedido, revisión simultánea,
  prohibición de editar un pedido ajeno, subtotal en USD,
  tasa BCV ausente (mostrar pendiente, jamás inventar), monto Bs,
  mensaje de WhatsApp, PDF y estados hasta pago.
- Verificar personalmente desde teléfonos Android e iPhone.
- Antes de activar en producción, crear copias de seguridad y comprobar
  que la entrega actual de pedidos y la app PWA se mantienen sin cambios.

## Límites de la primera versión
- El identificador visible de vendedor y el PIN privado no son iguales.
  Se evita aceptar códigos cortos como una contraseña insegura.
- La respuesta por WhatsApp requiere que el usuario pulse **Enviar**.
  No se utiliza una API de WhatsApp Business para enviar automáticamente.
- El cliente no confirma automáticamente en el enlace; su aceptación
  ocurre en WhatsApp y el vendedor actualiza el estado.
- Las cotizaciones son presupuestos y **no facturas fiscales**.
- Los precios se toman del catálogo público disponible al crear la cotización.
  Si falta precio o tasa verificable, el PDF indica **por confirmar**.
- El resumen administrativo trae las últimas 200 cotizaciones.
  Una segunda fase añadirá paginación, informes detallados de ventas y
  administración de reasignaciones entre sedes.
