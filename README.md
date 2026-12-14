<p align="center">
  <img src=".github/banner.svg" alt="Kardex · Api: API REST del sistema de ventas e inventario Kardex" width="100%">
</p>

# Kardex · API

## Qué es

API REST del **sistema de ventas e inventario Kardex**. Da servicio al panel web
[`kardex-web`](https://github.com/jomaguevco/kardex-web) y al chatbot
[`chatdex`](https://github.com/jomaguevco/chatdex).

## Funcionalidades

- **Autenticación** con JWT y Google OAuth, y control de acceso por **roles**
- **Ventas, compras y pedidos**, con portal para clientes
- **Kardex** de movimientos y ajustes de inventario
- **Productos, clientes y proveedores**
- **Reportes** en PDF y notificaciones por correo
- **Asistente con IA** (Gemini) expuesto como endpoint
- Seguridad básica: Helmet, límite de peticiones y validación con Joi

## Stack

- **Node.js** + **Express** + **TypeScript**
- **Sequelize** sobre **MySQL**
- **Jest** para pruebas, **ESLint** para estilo

## Cómo ejecutarla

```bash
npm install
cp env.example .env   # configurar base de datos y claves
npm run dev           # desarrollo con recarga
npm run build && npm start
```

Otros comandos: `npm test`, `npm run lint`, `npm run seed`.

## Estructura

```
src/
├── config/        # conexión y configuración
├── controllers/   # lógica de cada recurso
├── middleware/    # autenticación, roles, validación
├── models/        # modelos Sequelize
├── routes/        # rutas de la API
├── services/      # correo, PDF, IA
└── index.ts       # punto de entrada
```

---

<p align="center">
  <sub>Hecho por <a href="https://github.com/jomaguevco">José Mariano Guevara</a> · Chiclayo, Perú</sub>
</p>
