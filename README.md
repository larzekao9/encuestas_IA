# PROANI · Encuestas postventa (demo)

Demo con **datos ficticios**. Estado: fase 1 (estructura, base de datos y datos iniciales).

## Requisitos

Node 22 o superior y PostgreSQL 16.

## Puesta en marcha

```bash
npm install
cp .env.example .env      # completar DATABASE_URL, TEST_DATABASE_URL y ADMIN_PASSWORD
createdb proani_encuestas
createdb proani_encuestas_test
npm run db:deploy
npm run db:generate
npm run db:seed
npm run dev               # http://localhost:3000
```

## Probar

```bash
npm test
npm run typecheck
npm run products:import -- data/productos.csv
npx prisma studio         # ver las tablas
```

El CSV de productos tiene las columnas `nombre,categoria,especie,descripcion`
(coma o punto y coma). La categoría debe existir; si hay un error no se importa nada.

## Estructura

`src/app` rutas · `src/controllers` validación · `src/services` reglas de negocio ·
`src/models` acceso a datos · `src/views` pantallas · `src/integrations` proveedores ·
`src/lib` configuración, errores y logs.
