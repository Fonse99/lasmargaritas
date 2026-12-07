# Las Margaritas

Catálogo interno de una tienda de abarrotes. Permite consultar precios y existencias, gestionar productos y cargar productos nuevos por Excel. El administrador asigna permisos al personal y consulta la bitácora. La aplicación es instalable y puede descargar una copia de solo lectura del catálogo para buscar productos sin conexión.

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

## Probar en la PC la imagen publicada

Copia la referencia completa `registry.gitlab.com/grupo/proyecto@sha256:…` del resumen de `verify-published` en GitHub Actions. La imagen de CI es `linux/amd64`. Crea un archivo privado para esta prueba y usa credenciales distintas de las de producción:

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

El script usa `compose.production.yaml`, descarga la imagen de CI desde GitLab, reutiliza PostgreSQL si su imagen ya está disponible y espera a que terminen las migraciones y la aplicación esté saludable. El workflow publica `catalog-dev-<versión>` o `catalog-main-<versión>` desde `package.json` y verifica la descarga por digest en un runner limpio. El paso de SonarQube está comentado temporalmente. Los secretos de Actions están detallados en el manual.

## Documentación

- [Manual de prueba e instalación](docs/manual/README.md)
- [Rutas API](docs/api-routes.md)
- [Decisión técnica](docs/arquitectura.md)
- [Plantilla Excel](public/plantilla-productos.xlsx)
