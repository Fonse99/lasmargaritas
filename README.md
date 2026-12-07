# Las Margaritas

Catálogo interno de una tienda de abarrotes. Permite consultar precios y existencias, gestionar productos y cargar productos nuevos por Excel. El buscador permite escribir un SKU o escanear su código con la cámara. El administrador asigna permisos al personal y consulta la bitácora. La aplicación es instalable y puede descargar una copia de solo lectura del catálogo para buscar productos sin conexión.

## Arranque local

Desde la raíz del proyecto, con Docker Engine y Compose v2.26.1 o posterior, prepara el archivo privado una sola vez:

```bash
umask 077
cp deploy/local/local.env.example deploy/local/local.env
chmod 600 deploy/local/local.env
${EDITOR:-nano} deploy/local/local.env
```

Genera tres valores distintos con `openssl rand -hex 32` para `POSTGRES_PASSWORD`, `ADMIN_PASSWORD` y `APP_SECRET`. El valor hexadecimal de `POSTGRES_PASSWORD` se puede interpolar en la URL de PostgreSQL. `ADMIN_USERNAME` y `ADMIN_PASSWORD` se usan al crear el primer administrador de una base nueva. Para cambiar su contraseña después, edita su cuenta desde Configuración.

```bash
docker compose --env-file deploy/local/local.env -f compose.local.yaml up -d --wait
docker compose --env-file deploy/local/local.env -f compose.local.yaml ps -a
curl --fail http://localhost:10000/api/v1/health
```

Abre [http://localhost:10000](http://localhost:10000) y usa las credenciales de `deploy/local/local.env`. `db` y `app` deben quedar saludables y `migrate` debe salir con código `0`. Compose construye `lasmargaritas:local` cuando falta y reutiliza la etiqueta cuando existe. Descarga la imagen de PostgreSQL solo si falta y conserva los datos en el volumen del proyecto.

Para reconstruir la imagen después de cambiar el código:

```bash
docker compose --env-file deploy/local/local.env -f compose.local.yaml up -d --build --wait
```

Para probar desde otro equipo de una red de confianza, configura `APP_BIND_HOST=0.0.0.0` y `APP_LAN_ORIGIN=http://IP_DEL_PC:10000` en `deploy/local/local.env` y repite el comando de arranque. Abre esa misma URL desde el otro equipo. El escáner con cámara y la PWA necesitan HTTPS cuando se accede por la red. En el PC que ejecuta Docker puedes probarlos desde `http://localhost:10000`.

## Instalar la PWA en la red local

Asigna la IP LAN del PC a `LOCAL_HTTPS_HOST` en `deploy/local/local.env`. El archivo Compose adicional usa el catálogo del mismo proyecto, publica HTTPS en el puerto `10443` de esa IP y redirige las visitas HTTP de la red a HTTPS. En el PC, `http://localhost:10000` sigue disponible.

```bash
docker compose --env-file deploy/local/local.env -f compose.local.yaml -f compose.local.https.yaml up -d --wait
mkdir -p deploy/local/tls
docker compose --env-file deploy/local/local.env -f compose.local.yaml -f compose.local.https.yaml cp https:/data/caddy/pki/authorities/local/root.crt deploy/local/tls/lasmargaritas-local-ca.crt
```

Copia `lasmargaritas-local-ca.crt` al teléfono por un medio de confianza e impórtalo como certificado de CA en los ajustes de seguridad. En iOS, habilita también la confianza para SSL en los ajustes de certificados. Abre `https://IP_DEL_PC:10443` sin avisos de certificado y usa **Instalar** desde el menú del navegador. El volumen `local_https` conserva la autoridad de certificación para que el teléfono siga confiando en ella después de los reinicios.

Mientras uses HTTPS local, incluye ambos archivos Compose al arrancar o reconstruir. Para volver al arranque con solo HTTP, detén primero el proxy con `docker compose --env-file deploy/local/local.env -f compose.local.yaml -f compose.local.https.yaml stop https`.

### Usar un certificado de Let’s Encrypt en la red local

Emite el certificado para un nombre de dominio mediante DNS-01. Haz que ese nombre resuelva a la IP del PC dentro de la red local. En Cloudflare, el registro A para la IP privada debe estar en **Solo DNS**. La aplicación se abre en `https://TU_DOMINIO:10443`.

Con el proxy local levantado, copia la cadena y la llave del certificado emitido al volumen de Caddy. Sustituye `RUTA_CERTBOT` por el directorio `live/TU_DOMINIO` de Certbot.

```bash
docker compose --env-file deploy/local/local.env -f compose.local.yaml -f compose.local.https.yaml exec -T https mkdir -m 700 -p /data/letsencrypt
docker compose --env-file deploy/local/local.env -f compose.local.yaml -f compose.local.https.yaml cp -L RUTA_CERTBOT/fullchain.pem https:/data/letsencrypt/fullchain.pem
docker compose --env-file deploy/local/local.env -f compose.local.yaml -f compose.local.https.yaml cp -L RUTA_CERTBOT/privkey.pem https:/data/letsencrypt/privkey.pem
```

En `deploy/local/local.env`, configura `LOCAL_HTTPS_NAME=TU_DOMINIO` y `LOCAL_HTTPS_TLS="/data/letsencrypt/fullchain.pem /data/letsencrypt/privkey.pem"`. Repite el arranque con ambos archivos Compose. Si la validación DNS se hizo manualmente, repítela al renovar, copia los archivos nuevos y reinicia el servicio `https`.

## Probar en la PC la imagen publicada

Copia la referencia completa `registry.gitlab.com/grupo/proyecto@sha256:…` del resumen de `publish` en GitHub Actions. La imagen de CI es `linux/amd64`. Crea un archivo privado para esta prueba y usa credenciales distintas de las de producción:

```bash
umask 077
cp deploy/local/local.env.example deploy/local/release.env
chmod 600 deploy/local/release.env
${EDITOR:-nano} deploy/local/release.env
```

En `release.env`, agrega `APP_IMAGE` con la referencia completa por digest y completa `POSTGRES_PASSWORD`, `ADMIN_USERNAME`, `ADMIN_PASSWORD` y `APP_SECRET`. La configuración de prueba usa `http://localhost:10010` y el proyecto `lasmargaritas-release-test` con su propia red y su propio volumen PostgreSQL.

```bash
docker login registry.gitlab.com --username TU_USUARIO_DE_LECTURA
docker compose --env-file deploy/local/release.env -f compose.local.yaml -f compose.release-test.yaml up -d --no-build --wait
docker compose --env-file deploy/local/release.env -f compose.local.yaml -f compose.release-test.yaml ps -a
curl --fail http://localhost:10010/api/v1/health
```

## Desplegar en producción

Tras aprobar el despliegue, configura `deploy/production/production.env` en el VPS. Define `GITLAB_REGISTRY_IMAGE` con la misma ruta que usa GitHub Actions y `APP_IMAGE_REF` con el tramo `@sha256:…` del digest probado o con la etiqueta versionada precedida de `:`. El archivo compone `APP_IMAGE` a partir de ambos valores. Completa `PUBLIC_HOST`, el `APP_ORIGIN` HTTPS exacto sin barra final, `APP_PORT` y los secretos de producción. El VPS usa una credencial GitLab de solo lectura. Sigue el manual para configurar Nginx y TLS en la primera instalación. Desde `/opt/lasmargaritas`:

```bash
docker login registry.gitlab.com --username TU_USUARIO_DE_LECTURA
./update_deploy.sh
curl --fail https://catalogo.tudominio.com/api/v1/health
```

El script usa `compose.production.yaml`, descarga la imagen de CI desde GitLab, reutiliza PostgreSQL si su imagen ya está disponible y espera a que terminen las migraciones y la aplicación esté saludable. El workflow publica `catalog-dev-<versión>` o `catalog-main-<versión>` desde `package.json` y registra el digest publicado en el resumen de `publish`. El paso de SonarQube está comentado temporalmente. Los secretos de Actions están detallados en el manual.

## Documentación

- [Manual de prueba e instalación](docs/manual/README.md)
- [Rutas API](docs/api-routes.md)
- [Decisión técnica](docs/arquitectura.md)
- [Plantilla Excel](public/plantilla-productos.xlsx)
