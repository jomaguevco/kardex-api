-- Migración: Agregar campo actualizaciones_envio a la tabla pedidos
-- Este campo almacena actualizaciones y comentarios sobre el estado del envío del pedido

ALTER TABLE pedidos
  ADD COLUMN actualizaciones_envio TEXT NULL COMMENT 'Actualizaciones y comentarios sobre el estado del envío del pedido';

