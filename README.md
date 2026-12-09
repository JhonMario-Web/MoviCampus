# MoviCampus · MVP

Plataforma web para que la comunidad universitaria consulte rutas y horarios de transporte y llegue a tiempo a clase.

## Cómo ejecutarlo

Requiere **Node.js 22.13 o superior** (en Mac: `brew install node`). No necesita instalar dependencias.

```bash
node server.js
```

Abre http://localhost:3000. La base de datos `movicampus.db` se crea sola con datos de ejemplo.

| Usuario | Correo | Contraseña |
| --- | --- | --- |
| Estudiante | laura@ibero.edu.co | Laura2026! |
| Administrador | admin@ibero.edu.co | Admin2026! |

Para empezar desde cero, borra `movicampus.db` y vuelve a ejecutar.

## Pruebas

```bash
npm test
```

13 pruebas automáticas de la API, una o más por historia de usuario.

## Funcionalidades del MVP

- Registro con correo institucional e inicio de sesión por rol (HU-01).
- Búsqueda de rutas por barrio y hora de llegada, con ruta recomendada y sugerencias cuando no hay resultados (HU-03).
- Detalle de ruta con paradas y hora estimada en cada una (HU-04).
- Rutas favoritas (HU-05) y avisos de cambios (HU-06).
- Panel administrador: crear, editar y desactivar rutas (HU-02), publicar avisos y ver reportes.

## Estructura

```
server.js        API REST y servidor de archivos
db.js            esquema SQLite y datos iniciales
public/          frontend (HTML, CSS con la guía de estilos, app.js)
test/            pruebas automáticas (node:test)
```
