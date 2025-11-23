import sequelize from '../config/database';

async function fixPedidosEnum() {
  try {
    console.log('🔧 Corrigiendo enum de estados de pedidos...\n');

    // Paso 1: Agregar nuevos valores al enum (sin eliminar los antiguos)
    console.log('📝 Paso 1: Agregando nuevos valores al enum...');
    try {
      await sequelize.query(`
        ALTER TABLE pedidos 
        MODIFY COLUMN estado ENUM(
          'PENDIENTE', 'APROBADO', 'PROCESADO', 'CANCELADO', 'RECHAZADO',
          'BORRADOR', 'EN_PROCESO', 'EN_CAMINO', 'ENTREGADO'
        ) 
        NOT NULL DEFAULT 'BORRADOR'
      `);
      console.log('✅ Nuevos valores agregados al enum\n');
    } catch (error: any) {
      console.error('❌ Error al agregar valores:', error.message);
      throw error;
    }

    // Paso 2: Convertir estados antiguos a nuevos
    console.log('📝 Paso 2: Convirtiendo estados antiguos a nuevos...');
    try {
      const [result1]: any = await sequelize.query("UPDATE pedidos SET estado = 'BORRADOR' WHERE estado = 'PENDIENTE'");
      console.log(`✅ PENDIENTE → BORRADOR: ${result1.affectedRows} registros`);

      const [result2]: any = await sequelize.query("UPDATE pedidos SET estado = 'EN_PROCESO' WHERE estado = 'APROBADO'");
      console.log(`✅ APROBADO → EN_PROCESO: ${result2.affectedRows} registros`);

      const [result3]: any = await sequelize.query("UPDATE pedidos SET estado = 'EN_CAMINO' WHERE estado = 'PROCESADO'");
      console.log(`✅ PROCESADO → EN_CAMINO: ${result3.affectedRows} registros`);

      const [result4]: any = await sequelize.query("UPDATE pedidos SET estado = 'CANCELADO' WHERE estado = 'RECHAZADO'");
      console.log(`✅ RECHAZADO → CANCELADO: ${result4.affectedRows} registros\n`);
    } catch (error: any) {
      console.error('❌ Error al convertir estados:', error.message);
      throw error;
    }

    // Paso 3: Actualizar enum para solo incluir los nuevos valores
    console.log('📝 Paso 3: Actualizando enum para solo incluir nuevos valores...');
    try {
      await sequelize.query(`
        ALTER TABLE pedidos 
        MODIFY COLUMN estado ENUM('BORRADOR', 'EN_PROCESO', 'EN_CAMINO', 'ENTREGADO', 'CANCELADO') 
        NOT NULL DEFAULT 'BORRADOR'
      `);
      console.log('✅ Enum actualizado correctamente\n');
    } catch (error: any) {
      console.error('❌ Error al actualizar enum:', error.message);
      throw error;
    }

    // Verificar resultado
    console.log('🔍 Verificando resultado...\n');
    const [columns]: any = await sequelize.query(`
      SELECT COLUMN_NAME, COLUMN_TYPE 
      FROM INFORMATION_SCHEMA.COLUMNS 
      WHERE TABLE_SCHEMA = DATABASE() 
        AND TABLE_NAME = 'pedidos' 
        AND COLUMN_NAME = 'estado'
    `);

    console.log('Estado actual del enum:');
    console.table(columns);

    const [estados]: any = await sequelize.query(`
      SELECT estado, COUNT(*) as cantidad 
      FROM pedidos 
      GROUP BY estado
      ORDER BY cantidad DESC
    `);

    console.log('\nEstados actuales en la base de datos:');
    console.table(estados);

    console.log('\n✅ Migración completada exitosamente!');
    process.exit(0);
  } catch (error) {
    console.error('❌ Error fatal en la migración:', error);
    process.exit(1);
  }
}

// Ejecutar
fixPedidosEnum();

