-- ================================================================
-- Script de migración: Actualizar estados de pedidos
-- ================================================================
-- Este script actualiza el enum de estados en la tabla pedidos
-- y agrega las columnas necesarias para el nuevo flujo de pedidos
-- ================================================================

-- Paso 1: Actualizar estados existentes a los nuevos valores
-- Convertir estados antiguos a nuevos
UPDATE pedidos SET estado = 'BORRADOR' WHERE estado = 'PENDIENTE';
UPDATE pedidos SET estado = 'EN_PROCESO' WHERE estado = 'APROBADO';
UPDATE pedidos SET estado = 'EN_CAMINO' WHERE estado = 'PROCESADO';
-- RECHAZADO se convierte a CANCELADO
UPDATE pedidos SET estado = 'CANCELADO' WHERE estado = 'RECHAZADO';

-- Paso 2: Modificar el enum de estados
-- Nota: MySQL no permite modificar directamente un ENUM, necesitamos usar ALTER TABLE MODIFY
ALTER TABLE pedidos 
MODIFY COLUMN estado ENUM('BORRADOR', 'EN_PROCESO', 'EN_CAMINO', 'ENTREGADO', 'CANCELADO') 
NOT NULL DEFAULT 'BORRADOR';

-- Paso 3: Agregar columnas de pago si no existen
-- Verificar y agregar metodo_pago
SET @col_exists = (
  SELECT COUNT(*) 
  FROM INFORMATION_SCHEMA.COLUMNS 
  WHERE TABLE_SCHEMA = DATABASE() 
    AND TABLE_NAME = 'pedidos' 
    AND COLUMN_NAME = 'metodo_pago'
);

SET @sql = IF(@col_exists = 0,
  'ALTER TABLE pedidos ADD COLUMN metodo_pago VARCHAR(50) NULL COMMENT ''Método de pago: EFECTIVO, TARJETA, TRANSFERENCIA, YAPE, PLIN'' AFTER motivo_rechazo',
  'SELECT ''Columna metodo_pago ya existe'' AS mensaje'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- Verificar y agregar fecha_pago
SET @col_exists = (
  SELECT COUNT(*) 
  FROM INFORMATION_SCHEMA.COLUMNS 
  WHERE TABLE_SCHEMA = DATABASE() 
    AND TABLE_NAME = 'pedidos' 
    AND COLUMN_NAME = 'fecha_pago'
);

SET @sql = IF(@col_exists = 0,
  'ALTER TABLE pedidos ADD COLUMN fecha_pago DATETIME NULL COMMENT ''Fecha en que se realizó el pago'' AFTER metodo_pago',
  'SELECT ''Columna fecha_pago ya existe'' AS mensaje'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- Verificar y agregar comprobante_pago
SET @col_exists = (
  SELECT COUNT(*) 
  FROM INFORMATION_SCHEMA.COLUMNS 
  WHERE TABLE_SCHEMA = DATABASE() 
    AND TABLE_NAME = 'pedidos' 
    AND COLUMN_NAME = 'comprobante_pago'
);

SET @sql = IF(@col_exists = 0,
  'ALTER TABLE pedidos ADD COLUMN comprobante_pago TEXT NULL COMMENT ''URL o ruta del comprobante de pago (imagen)'' AFTER fecha_pago',
  'SELECT ''Columna comprobante_pago ya existe'' AS mensaje'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- Verificar y agregar fecha_envio si no existe
SET @col_exists = (
  SELECT COUNT(*) 
  FROM INFORMATION_SCHEMA.COLUMNS 
  WHERE TABLE_SCHEMA = DATABASE() 
    AND TABLE_NAME = 'pedidos' 
    AND COLUMN_NAME = 'fecha_envio'
);

SET @sql = IF(@col_exists = 0,
  'ALTER TABLE pedidos ADD COLUMN fecha_envio DATETIME NULL COMMENT ''Fecha en que se procesó el envío del pedido'' AFTER comprobante_pago',
  'SELECT ''Columna fecha_envio ya existe'' AS mensaje'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- Verificar y agregar actualizaciones_envio si no existe
SET @col_exists = (
  SELECT COUNT(*) 
  FROM INFORMATION_SCHEMA.COLUMNS 
  WHERE TABLE_SCHEMA = DATABASE() 
    AND TABLE_NAME = 'pedidos' 
    AND COLUMN_NAME = 'actualizaciones_envio'
);

SET @sql = IF(@col_exists = 0,
  'ALTER TABLE pedidos ADD COLUMN actualizaciones_envio TEXT NULL COMMENT ''Actualizaciones y comentarios sobre el estado del envío del pedido'' AFTER fecha_envio',
  'SELECT ''Columna actualizaciones_envio ya existe'' AS mensaje'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- Verificar cambios
SELECT 'Migración completada' AS mensaje;
SELECT COLUMN_NAME, DATA_TYPE, COLUMN_TYPE, COLUMN_COMMENT 
FROM INFORMATION_SCHEMA.COLUMNS 
WHERE TABLE_SCHEMA = DATABASE() 
  AND TABLE_NAME = 'pedidos' 
  AND COLUMN_NAME IN ('estado', 'metodo_pago', 'fecha_pago', 'comprobante_pago', 'fecha_envio', 'actualizaciones_envio')
ORDER BY ORDINAL_POSITION;

