# Las Margaritas

Catálogo interno de una tienda de abarrotes. Permite consultar precios y existencias, gestionar productos y cargar productos nuevos por Excel. El administrador asigna permisos al personal y consulta la bitácora. La aplicación es instalable y puede descargar una copia de solo lectura del catálogo para buscar productos sin conexión.

## Arranque local

Desde la raíz del proyecto, con Docker y Compose v2 o posterior:

```bash
cp deploy/local/local.env.example deploy/local/local.env
docker compose --env-file deploy/local/local.env -f compose.local.yaml up --build -d --wait
```

Abre [http://localhost:10000](http://localhost:10000). El usuario y la contraseña de prueba están en `deploy/local/local.env`.

## Documentación

- [Manual de prueba e instalación](docs/manual/README.md)
- [Rutas API](docs/api-routes.md)
- [Decisión técnica](docs/arquitectura.md)
- [Plantilla Excel](public/plantilla-productos.xlsx)
