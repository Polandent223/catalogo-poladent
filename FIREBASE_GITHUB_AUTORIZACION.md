# POLADENT — autorizar GitHub para desplegar cotizaciones en Firebase

**Proyecto:** `catalogo-poladent`  
**Repositorio:** `Polandent223/catalogo-poladent`  
**Workflow:** `.github/workflows/seller-quotes-deploy.yml`  
**Entorno:** `firebase-production`

## Por qué se detuvo

La ejecución [49348118943](https://github.com/Polandent223/catalogo-poladent/actions/runs/49348118943) pasó las pruebas, pero detuvo el despliegue porque faltan los secretos `GCP_WORKLOAD_IDENTITY_PROVIDER` y `GCP_FIREBASE_DEPLOYER_SA`. No modificó Firebase.

## Configuración una sola vez desde Google Cloud Shell

Abre https://console.cloud.google.com/?project=catalogo-poladent con un administrador de IAM y activa Cloud Shell. Este bloque prepara **solo** la identidad federada y una cuenta de servicio; no publica funciones ni concede permisos de despliegue al proyecto.

```bash
set -euo pipefail
PROJECT="catalogo-poladent"
REPO="Polandent223/catalogo-poladent"
POOL="poladent-github"
PROVIDER="github-main"
SA_ID="poladent-gh-deployer"
gcloud config set project "$PROJECT"
NUMBER="$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')"
test -n "$NUMBER"
gcloud services enable iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com
if ! gcloud iam workload-identity-pools describe "$POOL" --location=global >/dev/null 2>&1; then
  gcloud iam workload-identity-pools create "$POOL" --location=global --display-name="GitHub POLADENT"
fi
if ! gcloud iam workload-identity-pools providers describe "$PROVIDER" --location=global --workload-identity-pool="$POOL" >/dev/null 2>&1; then
  gcloud iam workload-identity-pools providers create-oidc "$PROVIDER" \
    --location=global --workload-identity-pool="$POOL" \
    --issuer-uri="https://token.actions.githubusercontent.com" \
    --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.ref=assertion.ref,attribute.environment=assertion.environment" \
    --attribute-condition="assertion.repository == 'Polandent223/catalogo-poladent' && assertion.ref == 'refs/heads/main' && assertion.environment == 'firebase-production'"
fi
SA="$SA_ID@$PROJECT.iam.gserviceaccount.com"
if ! gcloud iam service-accounts describe "$SA" >/dev/null 2>&1; then
  gcloud iam service-accounts create "$SA_ID" --display-name="POLADENT GitHub deployer"
fi
gcloud iam service-accounts add-iam-policy-binding "$SA" \
 --role="roles/iam.workloadIdentityUser" \
 --member="principalSet://iam.googleapis.com/projects/$NUMBER/locations/global/workloadIdentityPools/$POOL/attribute.repository/$REPO"
echo "GCP_WORKLOAD_IDENTITY_PROVIDER=projects/$NUMBER/locations/global/workloadIdentityPools/$POOL/providers/$PROVIDER"
echo "GCP_FIREBASE_DEPLOYER_SA=$SA"
```

**Importante:** si el pool/provider ya existen, inspecciona la condición de seguridad y comprueba que restringe exactamente este repositorio, la rama `main` y el entorno `firebase-production`. No reutilices un proveedor que acepte repositorios desconocidos.

## Permisos de despliegue

Un administrador debe conceder a la cuenta de servicio únicamente los roles necesarios para publicar Cloud Functions de segunda generación en el proyecto. Verifica la documentación oficial de [permisos Firebase](https://firebase.google.com/docs/projects/iam/permissions): Cloud Functions, Cloud Run, Cloud Build, Artifact Registry, Service Usage y `Service Account User` sobre la identidad de ejecución correspondiente. **No concedas Owner a la cuenta por comodidad.** Comprueba que el proyecto permita desplegar funciones y que la facturación esté autorizada; no habilites servicios de pago sin revisar sus condiciones.

## Guardar valores y publicar

1. Abre https://github.com/Polandent223/catalogo-poladent/settings/secrets/actions y crea dos **Repository secrets** con los nombres y valores impresos arriba. Revisa también los secretos propios del entorno `firebase-production` por si sobreescriben los del repositorio.
2. Abre https://github.com/Polandent223/catalogo-poladent/actions/workflows/seller-quotes-deploy.yml, pulsa **Run workflow**, selecciona `main` e introduce `DESPLEGAR-COTIZACIONES`.
3. Comprueba que termine verde, sin errores IAM, y prueba un vendedor y un pedido ficticio en https://catalogopoladent.com/cotizaciones-admin.html.

No pegues contraseñas, tokens ni JSON de una cuenta de servicio en GitHub como texto público o en mensajes de chat.

Referencias: https://docs.cloud.google.com/iam/docs/workload-identity-federation-with-deployment-pipelines y https://github.com/google-github-actions/auth .
