import sequelize from '../config/database';
import fs from 'fs';
import path from 'path';

async function runPedidosMigration() {
  try {
    console.log('🚀 Iniciando migración de estados de pedidos...\n');

    // Leer el archivo SQL
    const sqlPath = path.join(__dirname, 'update-pedidos-estados.sql');
    const sqlContent = fs.readFileSync(sqlPath, 'utf-8');

    // Dividir en statements (separados por ;)
    const statements = sqlContent
      .split(';')
      .map(s => s.trim())
      .filter(s => s.length > 0 && !s.startsWith('--') && !s.startsWith('/*'));

    console.log(`📝 Encontrados ${statements.length} statements SQL\n`);

    let successCount = 0;
    let skipCount = 0;
    let errorCount = 0;

    for (let i = 0; i < statements.length; i++) {
      const statement = statements[i];
      
      // Saltar statements de preparación dinámica (se ejecutarán dentro de otros)
      if (statement.includes('SET @') || statement.includes('PREPARE') || 
          statement.includes('EXECUTE') || statement.includes('DEALLOCATE')) {
        continue;
      }
      
      try {
        console.log(`[${i + 1}/${statements.length}] Ejecutando...`);
        console.log(statement.substring(0, 100) + (statement.length > 100 ? '...' : ''));
        
        await sequelize.query(statement);
        
        console.log(`✅ Ejecutado correctamente\n`);
        successCount++;
      } catch (error: any) {
        // Algunos errores son aceptables
        if (
          error.message.includes('Duplicate column name') ||
          error.message.includes('already exists') ||
          error.message.includes('Unknown column') && error.message.includes('@col_exists')
        ) {
          console.log(`⚠️  Ya existe o no aplica, saltando...\n`);
          skipCount++;
        } else {
          console.error(`❌ Error:`, error.message, '\n');
          errorCount++;
        }
      }
    }

    // Ejecutar los statements dinámicos de verificación de columnas
    console.log('\n📋 Verificando y agregando columnas faltantes...\n');
    
    const columnChecks = [
      {
        name: 'metodo_pago',
        sql: "ALTER TABLE pedidos ADD COLUMN metodo_pago VARCHAR(50) NULL COMMENT 'Método de pago: EFECTIVO, TARJETA, TRANSFERENCIA, YAPE, PLIN' AFTER motivo_rechazo"
      },
      {
        name: 'fecha_pago',
        sql: "ALTER TABLE pedidos ADD COLUMN fecha_pago DATETIME NULL COMMENT 'Fecha en que se realizó el pago' AFTER metodo_pago"
      },
      {
        name: 'comprobante_pago',
        sql: "ALTER TABLE pedidos ADD COLUMN comprobante_pago TEXT NULL COMMENT 'URL o ruta del comprobante de pago (imagen)' AFTER fecha_pago"
      },
      {
        name: 'fecha_envio',
        sql: "ALTER TABLE pedidos ADD COLUMN fecha_envio DATETIME NULL COMMENT 'Fecha en que se procesó el envío del pedido' AFTER comprobante_pago"
      },
      {
        name: 'actualizaciones_envio',
        sql: "ALTER TABLE pedidos ADD COLUMN actualizaciones_envio TEXT NULL COMMENT 'Actualizaciones y comentarios sobre el estado del envío del pedido' AFTER fecha_envio"
      }
    ];

    for (const column of columnChecks) {
      try {
        // Verificar si la columna existe
        const [results]: any = await sequelize.query(`
          SELECT COUNT(*) as count
          FROM INFORMATION_SCHEMA.COLUMNS 
          WHERE TABLE_SCHEMA = DATABASE() 
            AND TABLE_NAME = 'pedidos' 
            AND COLUMN_NAME = '${column.name}'
        `);

        if (results[0].count === 0) {
          console.log(`➕ Agregando columna: ${column.name}`);
          await sequelize.query(column.sql);
          console.log(`✅ Columna ${column.name} agregada\n`);
          successCount++;
        } else {
          console.log(`✓ Columna ${column.name} ya existe\n`);
          skipCount++;
        }
      } catch (error: any) {
        console.error(`❌ Error al agregar columna ${column.name}:`, error.message, '\n');
        errorCount++;
      }
    }

    // Actualizar enum de estados
    console.log('🔄 Actualizando enum de estados...\n');
    
    try {
      // Primero convertir estados existentes
      console.log('📝 Convirtiendo estados antiguos a nuevos...');
      await sequelize.query("UPDATE pedidos SET estado = 'BORRADOR' WHERE estado = 'PENDIENTE'");
      await sequelize.query("UPDATE pedidos SET estado = 'EN_PROCESO' WHERE estado = 'APROBADO'");
      await sequelize.query("UPDATE pedidos SET estado = 'EN_CAMINO' WHERE estado = 'PROCESADO'");
      await sequelize.query("UPDATE pedidos SET estado = 'CANCELADO' WHERE estado = 'RECHAZADO'");
      console.log('✅ Estados convertidos\n');

      // Modificar el enum
      console.log('📝 Modificando enum de estados...');
      await sequelize.query(`
        ALTER TABLE pedidos 
        MODIFY COLUMN estado ENUM('BORRADOR', 'EN_PROCESO', 'EN_CAMINO', 'ENTREGADO', 'CANCELADO') 
        NOT NULL DEFAULT 'BORRADOR'
      `);
      console.log('✅ Enum actualizado\n');
      successCount++;
    } catch (error: any) {
      console.error(`❌ Error al actualizar enum:`, error.message, '\n');
      errorCount++;
    }

    console.log('\n' + '='.repeat(60));
    console.log('📊 RESUMEN DE MIGRACIÓN');
    console.log('='.repeat(60));
    console.log(`✅ Exitosos:  ${successCount}`);
    console.log(`⚠️  Saltados:  ${skipCount}`);
    console.log(`❌ Errores:   ${errorCount}`);
    console.log('='.repeat(60));

    // Verificar cambios
    console.log('\n🔍 Verificando cambios...\n');
    const [columns]: any = await sequelize.query(`
      SELECT COLUMN_NAME, DATA_TYPE, COLUMN_TYPE, COLUMN_COMMENT 
      FROM INFORMATION_SCHEMA.COLUMNS 
      WHERE TABLE_SCHEMA = DATABASE() 
        AND TABLE_NAME = 'pedidos' 
        AND COLUMN_NAME IN ('estado', 'metodo_pago', 'fecha_pago', 'comprobante_pago', 'fecha_envio', 'actualizaciones_envio')
      ORDER BY ORDINAL_POSITION
    `);

    console.table(columns);

    console.log('\n✅ Migración completada exitosamente!');
    process.exit(0);
  } catch (error) {
    console.error('❌ Error fatal en la migración:', error);
    process.exit(1);
  }
}

// Ejecutar migración
runPedidosMigration();

