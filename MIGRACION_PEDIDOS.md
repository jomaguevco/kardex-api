# Migración de Estados de Pedidos

Este script actualiza la base de datos para soportar los nuevos estados de pedidos y agrega las columnas necesarias.

## Problema

La base de datos tiene un enum antiguo de estados que no incluye los nuevos valores:
- Estados antiguos: `PENDIENTE`, `APROBADO`, `PROCESADO`, `RECHAZADO`
- Estados nuevos: `BORRADOR`, `EN_PROCESO`, `EN_CAMINO`, `ENTREGADO`, `CANCELADO`

También faltan columnas: `metodo_pago`, `fecha_pago`, `comprobante_pago`, `fecha_envio`, `actualizaciones_envio`

## Solución

Ejecutar el script de migración que:
1. Convierte estados antiguos a nuevos
2. Actualiza el enum de estados
3. Agrega columnas faltantes si no existen

## Ejecutar Migración

### Opción 1: Usando el script TypeScript (Recomendado)

```bash
cd kardex.com_backend
npx tsx src/scripts/runPedidosMigration.ts
```

### Opción 2: Ejecutar SQL directamente

Conectarse a MySQL y ejecutar:

```bash
mysql -u tu_usuario -p kardex_db < src/scripts/update-pedidos-estados.sql
```

O desde MySQL:

```sql
source src/scripts/update-pedidos-estados.sql;
```

## Qué hace la migración

1. **Convierte estados existentes:**
   - `PENDIENTE` → `BORRADOR`
   - `APROBADO` → `EN_PROCESO`
   - `PROCESADO` → `EN_CAMINO`
   - `RECHAZADO` → `CANCELADO`

2. **Actualiza el enum:**
   - Cambia el enum de estados a: `BORRADOR`, `EN_PROCESO`, `EN_CAMINO`, `ENTREGADO`, `CANCELADO`

3. **Agrega columnas faltantes:**
   - `metodo_pago` (VARCHAR(50))
   - `fecha_pago` (DATETIME)
   - `comprobante_pago` (TEXT)
   - `fecha_envio` (DATETIME)
   - `actualizaciones_envio` (TEXT)

## Verificación

Después de ejecutar la migración, verificar que todo esté correcto:

```sql
-- Verificar enum de estados
SHOW COLUMNS FROM pedidos WHERE Field = 'estado';

-- Verificar columnas agregadas
SHOW COLUMNS FROM pedidos WHERE Field IN ('metodo_pago', 'fecha_pago', 'comprobante_pago', 'fecha_envio', 'actualizaciones_envio');

-- Verificar estados de pedidos existentes
SELECT estado, COUNT(*) as cantidad FROM pedidos GROUP BY estado;
```

## Notas

- La migración es segura y no elimina datos
- Los estados antiguos se convierten automáticamente
- Si las columnas ya existen, se saltan sin error
- El script es idempotente (se puede ejecutar múltiples veces)

