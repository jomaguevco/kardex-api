import sequelize from '../config/database';

/**
 * Script para actualizar TODAS las imágenes de productos con URLs únicas de Unsplash
 * Las imágenes se asignan basándose en el ID del producto para que cada uno tenga una imagen diferente
 */

// Array extenso de imágenes de alta calidad por categoría
const imagenesProductos = [
  // Tecnología - Smartphones
  'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=500&q=80', // smartphone
  'https://images.unsplash.com/photo-1592899677977-9c10ca588bbd?w=500&q=80', // iphone
  'https://images.unsplash.com/photo-1565849904461-04a58ad377e0?w=500&q=80', // samsung phone
  
  // Tecnología - Laptops
  'https://images.unsplash.com/photo-1496181133206-80ce9b88a853?w=500&q=80', // laptop
  'https://images.unsplash.com/photo-1525547719571-a2d4ac8945e2?w=500&q=80', // macbook
  'https://images.unsplash.com/photo-1588872657578-7efd1f1555ed?w=500&q=80', // laptop workspace
  
  // Tecnología - Audio
  'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=500&q=80', // auriculares
  'https://images.unsplash.com/photo-1546435770-a3e426bf472b?w=500&q=80', // headphones
  'https://images.unsplash.com/photo-1583394838336-acd977736f90?w=500&q=80', // headphones white
  'https://images.unsplash.com/photo-1484704849700-f032a568e944?w=500&q=80', // earbuds
  
  // Tecnología - Cámaras
  'https://images.unsplash.com/photo-1516035069371-29a1b244cc32?w=500&q=80', // camera
  'https://images.unsplash.com/photo-1502920917128-1aa500764cbd?w=500&q=80', // dslr camera
  'https://images.unsplash.com/photo-1617005082133-548c4dd27f35?w=500&q=80', // sony camera
  
  // Tecnología - Tablets
  'https://images.unsplash.com/photo-1544244015-0df4b3ffc6b0?w=500&q=80', // ipad
  'https://images.unsplash.com/photo-1585790050230-5dd28404ccb9?w=500&q=80', // tablet
  
  // Periféricos - Teclados
  'https://images.unsplash.com/photo-1618384887929-16ec33fab9ef?w=500&q=80', // teclado mecánico RGB
  'https://images.unsplash.com/photo-1587829741301-dc798b83add3?w=500&q=80', // keyboard
  'https://images.unsplash.com/photo-1595225476474-87563907a212?w=500&q=80', // mechanical keyboard
  
  // Periféricos - Mouse
  'https://images.unsplash.com/photo-1527864550417-7fd91fc51a46?w=500&q=80', // mouse
  'https://images.unsplash.com/photo-1615663245857-ac93bb7c39e7?w=500&q=80', // gaming mouse
  
  // Periféricos - Monitores
  'https://images.unsplash.com/photo-1527443224154-c4a3942d3acf?w=500&q=80', // monitor
  'https://images.unsplash.com/photo-1593640495253-23196b27a87f?w=500&q=80', // curved monitor
  
  // Electrodomésticos - Cocina
  'https://images.unsplash.com/photo-1517668808822-9ebb02f2a0e6?w=500&q=80', // cafetera
  'https://images.unsplash.com/photo-1570222094114-d054a817e56b?w=500&q=80', // coffee machine
  'https://images.unsplash.com/photo-1585237672814-8f85a8118bf6?w=500&q=80', // blender
  'https://images.unsplash.com/photo-1556909114-f6e7ad7d3136?w=500&q=80', // kitchen
  'https://images.unsplash.com/photo-1574269909862-7e1d70bb8078?w=500&q=80', // toaster
  
  // Electrodomésticos - Grandes
  'https://images.unsplash.com/photo-1571175443880-49e1d25b2bc5?w=500&q=80', // refrigeradora
  'https://images.unsplash.com/photo-1584568694244-14fbdf83bd30?w=500&q=80', // washing machine
  'https://images.unsplash.com/photo-1558618666-fcd25c85cd64?w=500&q=80', // air conditioner
  
  // Licores - Whisky
  'https://images.unsplash.com/photo-1527281400683-1aae777175f8?w=500&q=80', // whisky
  'https://images.unsplash.com/photo-1569529465841-dfecdab7503b?w=500&q=80', // whisky bottle
  'https://images.unsplash.com/photo-1602767333755-8e3ae26c4a18?w=500&q=80', // bourbon
  
  // Licores - Vino
  'https://images.unsplash.com/photo-1510812431401-41d2bd2722f3?w=500&q=80', // vino
  'https://images.unsplash.com/photo-1553361371-9b22f78e8b1d?w=500&q=80', // red wine
  'https://images.unsplash.com/photo-1474722883778-792e7990302f?w=500&q=80', // wine bottles
  
  // Licores - Cerveza
  'https://images.unsplash.com/photo-1535958636474-b021ee887b13?w=500&q=80', // beer
  'https://images.unsplash.com/photo-1608270586620-248524c67de9?w=500&q=80', // craft beer
  
  // Hogar
  'https://images.unsplash.com/photo-1556909114-f6e7ad7d3136?w=500&q=80', // home
  'https://images.unsplash.com/photo-1583847268964-b28dc8f51f92?w=500&q=80', // sofa
  'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?w=500&q=80', // living room
  
  // Deportes
  'https://images.unsplash.com/photo-1461896836934- voices-1?w=500&q=80', // sports
  'https://images.unsplash.com/photo-1579952363873-27f3bade9f55?w=500&q=80', // soccer ball
  'https://images.unsplash.com/photo-1519861531473-9200262188bf?w=500&q=80', // basketball
  
  // Moda/Accesorios
  'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=500&q=80', // watch
  'https://images.unsplash.com/photo-1572635196237-14b3f281503f?w=500&q=80', // sunglasses
  'https://images.unsplash.com/photo-1560343090-f0409e92791a?w=500&q=80', // perfume
  'https://images.unsplash.com/photo-1526170375885-4d8ecf77b99f?w=500&q=80', // product
  
  // Gaming
  'https://images.unsplash.com/photo-1606144042614-b2417e99c4e3?w=500&q=80', // gaming controller
  'https://images.unsplash.com/photo-1612287230202-1ff1d85d1bdf?w=500&q=80', // ps5 controller
  'https://images.unsplash.com/photo-1605901309584-818e25960a8f?w=500&q=80', // nintendo switch
  
  // Smartwatch
  'https://images.unsplash.com/photo-1579586337278-3befd40fd17a?w=500&q=80', // smartwatch
  'https://images.unsplash.com/photo-1434493789847-2f02dc6ca35d?w=500&q=80', // apple watch
  
  // Varios
  'https://images.unsplash.com/photo-1585386959984-a4155224a1ad?w=500&q=80', // beauty products
  'https://images.unsplash.com/photo-1556228720-195a672e8a03?w=500&q=80', // skincare
  'https://images.unsplash.com/photo-1598327105666-5b89351aff97?w=500&q=80', // smartphone accessories
];

async function updateProductosImagenes() {
  try {
    console.log('🖼️  Iniciando actualización de TODAS las imágenes de productos...\n');

    await sequelize.authenticate();
    console.log('✅ Conexión a base de datos establecida\n');

    // Obtener todos los productos
    const [productos]: any = await sequelize.query('SELECT id, nombre FROM productos ORDER BY id');
    
    console.log(`📦 Total de productos encontrados: ${productos.length}\n`);

    let actualizados = 0;

    for (let i = 0; i < productos.length; i++) {
      const producto = productos[i];
      // Asignar imagen única basada en el índice del producto
      const imagenUrl = imagenesProductos[i % imagenesProductos.length];
      
      await sequelize.query(
        `UPDATE productos SET imagen_url = ? WHERE id = ?`,
        {
          replacements: [imagenUrl, producto.id]
        }
      );
      
      actualizados++;
      console.log(`✅ [${i + 1}/${productos.length}] ${producto.nombre} → imagen asignada`);
    }

    console.log('\n📊 RESUMEN:');
    console.log(`✅ Productos actualizados: ${actualizados}`);
    console.log(`🖼️  Imágenes únicas disponibles: ${imagenesProductos.length}`);
    console.log('\n✨ Actualización completada exitosamente!');

    process.exit(0);
  } catch (error) {
    console.error('\n❌ Error durante la actualización:', error);
    process.exit(1);
  }
}

// Ejecutar actualización
updateProductosImagenes();
