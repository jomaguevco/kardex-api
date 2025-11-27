import PDFDocument from 'pdfkit';

// Colores corporativos
const COLORS = {
  primary: '#0066CC',
  secondary: '#3399FF',
  accent: '#FF9900',
  success: '#28A745',
  warning: '#FFC107',
  danger: '#DC3545',
  dark: '#1e293b',
  gray: '#64748b',
  lightGray: '#f1f5f9',
  white: '#ffffff'
};

interface ReporteOptions {
  titulo: string;
  subtitulo?: string;
  fechaInicio?: string;
  fechaFin?: string;
  columnas: { key: string; label: string; width: number; align?: 'left' | 'center' | 'right' }[];
  datos: any[];
  totales?: { label: string; value: string | number }[];
  resumen?: { label: string; value: string | number }[];
}

/**
 * Genera un PDF de reporte genérico con diseño profesional
 */
export const generateReportePDF = async (options: ReporteOptions): Promise<Buffer> => {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ 
        margin: 40, 
        size: 'LETTER',
        bufferPages: true,
        layout: 'landscape' // Orientación horizontal para más espacio
      });
      const buffers: Buffer[] = [];

      doc.on('data', (chunk: Buffer) => {
        buffers.push(chunk);
      });
      doc.on('end', () => {
        const pdfBuffer = Buffer.concat(buffers);
        resolve(pdfBuffer);
      });
      doc.on('error', (error: Error) => {
        reject(error);
      });

      const pageWidth = doc.page.width;
      const pageHeight = doc.page.height;
      const margin = 40;

      // ========== HEADER ==========
      doc.rect(0, 0, pageWidth, 80).fill(COLORS.primary);
      
      // Logo/Nombre
      doc.fillColor(COLORS.white)
         .fontSize(24)
         .font('Helvetica-Bold')
         .text('KARDEX', margin, 25);
      
      doc.fillColor(COLORS.white)
         .fontSize(9)
         .font('Helvetica')
         .text('Sistema de Gestión de Ventas e Inventario', margin, 52);

      // Título del reporte
      doc.fillColor(COLORS.white)
         .fontSize(16)
         .font('Helvetica-Bold')
         .text(options.titulo.toUpperCase(), pageWidth - 350, 25, { width: 310, align: 'right' });

      if (options.subtitulo) {
        doc.fillColor(COLORS.white)
           .fontSize(10)
           .font('Helvetica')
           .text(options.subtitulo, pageWidth - 350, 45, { width: 310, align: 'right' });
      }

      // Fecha de generación
      const fechaGeneracion = new Date().toLocaleDateString('es-PE', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
      doc.text(`Generado: ${fechaGeneracion}`, pageWidth - 350, 58, { width: 310, align: 'right' });

      // ========== FILTROS APLICADOS ==========
      let currentY = 95;
      
      if (options.fechaInicio || options.fechaFin) {
        doc.fillColor(COLORS.gray)
           .fontSize(9)
           .font('Helvetica')
           .text(`Período: ${options.fechaInicio || 'Inicio'} - ${options.fechaFin || 'Actual'}`, margin, currentY);
        currentY += 20;
      }

      // ========== RESUMEN (si existe) ==========
      if (options.resumen && options.resumen.length > 0) {
        const boxWidth = (pageWidth - margin * 2) / options.resumen.length - 10;
        let boxX = margin;

        options.resumen.forEach((item, index) => {
          // Caja de resumen
          doc.rect(boxX, currentY, boxWidth, 50)
             .fillAndStroke(COLORS.lightGray, '#e2e8f0');

          doc.fillColor(COLORS.gray)
             .fontSize(8)
             .font('Helvetica')
             .text(item.label, boxX + 10, currentY + 10, { width: boxWidth - 20 });

          doc.fillColor(COLORS.primary)
             .fontSize(16)
             .font('Helvetica-Bold')
             .text(String(item.value), boxX + 10, currentY + 25, { width: boxWidth - 20 });

          boxX += boxWidth + 10;
        });

        currentY += 65;
      }

      // ========== TABLA DE DATOS ==========
      // Calcular ancho total de columnas
      const totalWidth = options.columnas.reduce((acc, col) => acc + col.width, 0);
      const tableWidth = pageWidth - margin * 2;
      const scaleFactor = tableWidth / totalWidth;

      // Header de la tabla
      doc.rect(margin, currentY, tableWidth, 25).fill(COLORS.primary);

      doc.fillColor(COLORS.white)
         .fontSize(8)
         .font('Helvetica-Bold');

      let colX = margin + 5;
      options.columnas.forEach(col => {
        const width = col.width * scaleFactor;
        doc.text(col.label.toUpperCase(), colX, currentY + 8, { 
          width: width - 10, 
          align: col.align || 'left' 
        });
        colX += width;
      });

      currentY += 25;

      // Filas de datos
      doc.font('Helvetica').fontSize(8);
      
      options.datos.forEach((fila, index) => {
        // Verificar si necesitamos una nueva página
        if (currentY > pageHeight - 100) {
          doc.addPage();
          currentY = margin;
          
          // Re-dibujar header de tabla
          doc.rect(margin, currentY, tableWidth, 25).fill(COLORS.primary);
          doc.fillColor(COLORS.white)
             .fontSize(8)
             .font('Helvetica-Bold');

          colX = margin + 5;
          options.columnas.forEach(col => {
            const width = col.width * scaleFactor;
            doc.text(col.label.toUpperCase(), colX, currentY + 8, { 
              width: width - 10, 
              align: col.align || 'left' 
            });
            colX += width;
          });
          
          currentY += 25;
          doc.font('Helvetica').fontSize(8);
        }

        const isEven = index % 2 === 0;
        const rowHeight = 20;
        
        // Fondo alternado
        if (isEven) {
          doc.rect(margin, currentY, tableWidth, rowHeight).fill('#f8fafc');
        }

        doc.fillColor(COLORS.dark);
        colX = margin + 5;
        
        options.columnas.forEach(col => {
          const width = col.width * scaleFactor;
          let valor = fila[col.key];
          
          // Formatear valores numéricos
          if (typeof valor === 'number') {
            if (col.key.includes('precio') || col.key.includes('total') || col.key.includes('monto')) {
              valor = `S/ ${valor.toFixed(2)}`;
            } else {
              valor = valor.toLocaleString('es-PE');
            }
          }
          
          doc.text(String(valor || '-'), colX, currentY + 6, { 
            width: width - 10, 
            align: col.align || 'left' 
          });
          colX += width;
        });

        currentY += rowHeight;
      });

      // Línea final de tabla
      doc.moveTo(margin, currentY)
         .lineTo(pageWidth - margin, currentY)
         .strokeColor('#e2e8f0')
         .stroke();

      // ========== TOTALES (si existen) ==========
      if (options.totales && options.totales.length > 0) {
        currentY += 15;
        
        doc.rect(pageWidth - 250, currentY, 210, options.totales.length * 20 + 20)
           .fillAndStroke(COLORS.lightGray, '#e2e8f0');

        options.totales.forEach((total, index) => {
          const y = currentY + 10 + index * 20;
          
          doc.fillColor(COLORS.gray)
             .fontSize(9)
             .font('Helvetica')
             .text(total.label, pageWidth - 240, y);

          const isTotal = total.label.toLowerCase().includes('total');
          doc.fillColor(isTotal ? COLORS.primary : COLORS.dark)
             .fontSize(isTotal ? 11 : 9)
             .font(isTotal ? 'Helvetica-Bold' : 'Helvetica')
             .text(String(total.value), pageWidth - 100, y, { width: 60, align: 'right' });
        });

        currentY += options.totales.length * 20 + 30;
      }

      // ========== PIE DE PÁGINA ==========
      const footerY = pageHeight - 50;
      
      doc.moveTo(margin, footerY)
         .lineTo(pageWidth - margin, footerY)
         .strokeColor('#e2e8f0')
         .lineWidth(1)
         .stroke();

      doc.fillColor(COLORS.gray)
         .fontSize(8)
         .font('Helvetica')
         .text(`Total de registros: ${options.datos.length}`, margin, footerY + 10);

      doc.text('KARDEX - Sistema de Gestión de Ventas e Inventario', 
               pageWidth - 250, footerY + 10, { align: 'right', width: 210 });

      doc.end();
    } catch (error) {
      reject(error);
    }
  });
};

/**
 * Genera un reporte de ventas
 */
export const generateReporteVentasPDF = async (
  ventas: any[], 
  fechaInicio?: string, 
  fechaFin?: string
): Promise<Buffer> => {
  const totalVentas = ventas.reduce((acc, v) => acc + Number(v.total || 0), 0);
  const totalProductos = ventas.reduce((acc, v) => {
    return acc + (v.detalles?.reduce((a: number, d: any) => a + (d.cantidad || 0), 0) || 0);
  }, 0);

  return generateReportePDF({
    titulo: 'Reporte de Ventas',
    subtitulo: 'Detalle de ventas realizadas',
    fechaInicio,
    fechaFin,
    resumen: [
      { label: 'Total Ventas', value: ventas.length },
      { label: 'Productos Vendidos', value: totalProductos },
      { label: 'Ingresos Totales', value: `S/ ${totalVentas.toFixed(2)}` },
      { label: 'Promedio por Venta', value: `S/ ${(totalVentas / ventas.length || 0).toFixed(2)}` }
    ],
    columnas: [
      { key: 'numero_factura', label: 'N° Factura', width: 80 },
      { key: 'fecha', label: 'Fecha', width: 80 },
      { key: 'cliente', label: 'Cliente', width: 150 },
      { key: 'productos', label: 'Productos', width: 60, align: 'center' },
      { key: 'metodo_pago', label: 'Método', width: 70 },
      { key: 'subtotal', label: 'Subtotal', width: 70, align: 'right' },
      { key: 'descuento', label: 'Desc.', width: 60, align: 'right' },
      { key: 'total', label: 'Total', width: 80, align: 'right' }
    ],
    datos: ventas.map(v => ({
      numero_factura: v.numero_factura || 'S/N',
      fecha: new Date(v.fecha_venta).toLocaleDateString('es-PE'),
      cliente: v.cliente?.nombre || 'Cliente General',
      productos: v.detalles?.length || 0,
      metodo_pago: v.metodo_pago || 'Efectivo',
      subtotal: Number(v.subtotal || 0),
      descuento: Number(v.descuento || 0),
      total: Number(v.total || 0)
    })),
    totales: [
      { label: 'Subtotal:', value: `S/ ${ventas.reduce((a, v) => a + Number(v.subtotal || 0), 0).toFixed(2)}` },
      { label: 'Descuentos:', value: `S/ ${ventas.reduce((a, v) => a + Number(v.descuento || 0), 0).toFixed(2)}` },
      { label: 'TOTAL GENERAL:', value: `S/ ${totalVentas.toFixed(2)}` }
    ]
  });
};

/**
 * Genera un reporte de inventario
 */
export const generateReporteInventarioPDF = async (productos: any[]): Promise<Buffer> => {
  const totalStock = productos.reduce((acc, p) => acc + Number(p.stock_actual || 0), 0);
  const totalValor = productos.reduce((acc, p) => {
    return acc + (Number(p.stock_actual || 0) * Number(p.precio_costo || p.precio_venta || 0));
  }, 0);
  const stockBajo = productos.filter(p => Number(p.stock_actual || 0) <= Number(p.stock_minimo || 5)).length;

  return generateReportePDF({
    titulo: 'Reporte de Inventario',
    subtitulo: 'Estado actual del inventario',
    resumen: [
      { label: 'Total Productos', value: productos.length },
      { label: 'Stock Total', value: totalStock.toLocaleString('es-PE') },
      { label: 'Valor del Inventario', value: `S/ ${totalValor.toFixed(2)}` },
      { label: 'Stock Bajo', value: stockBajo }
    ],
    columnas: [
      { key: 'codigo', label: 'Código', width: 80 },
      { key: 'nombre', label: 'Producto', width: 180 },
      { key: 'categoria', label: 'Categoría', width: 100 },
      { key: 'stock_actual', label: 'Stock', width: 60, align: 'center' },
      { key: 'stock_minimo', label: 'Mín.', width: 50, align: 'center' },
      { key: 'precio_costo', label: 'P. Costo', width: 70, align: 'right' },
      { key: 'precio_venta', label: 'P. Venta', width: 70, align: 'right' },
      { key: 'valor_stock', label: 'Valor Stock', width: 90, align: 'right' }
    ],
    datos: productos.map(p => ({
      codigo: p.codigo_interno || p.codigo_barras || '-',
      nombre: p.nombre || 'Sin nombre',
      categoria: p.categoria || 'General',
      stock_actual: Number(p.stock_actual || 0),
      stock_minimo: Number(p.stock_minimo || 0),
      precio_costo: Number(p.precio_costo || 0),
      precio_venta: Number(p.precio_venta || 0),
      valor_stock: Number(p.stock_actual || 0) * Number(p.precio_costo || p.precio_venta || 0)
    })),
    totales: [
      { label: 'Total Items:', value: productos.length },
      { label: 'Stock Total:', value: totalStock.toLocaleString('es-PE') },
      { label: 'VALOR TOTAL:', value: `S/ ${totalValor.toFixed(2)}` }
    ]
  });
};

/**
 * Genera un reporte de compras
 */
export const generateReporteComprasPDF = async (
  compras: any[], 
  fechaInicio?: string, 
  fechaFin?: string
): Promise<Buffer> => {
  const totalCompras = compras.reduce((acc, c) => acc + Number(c.total || 0), 0);

  return generateReportePDF({
    titulo: 'Reporte de Compras',
    subtitulo: 'Detalle de compras a proveedores',
    fechaInicio,
    fechaFin,
    resumen: [
      { label: 'Total Compras', value: compras.length },
      { label: 'Inversión Total', value: `S/ ${totalCompras.toFixed(2)}` },
      { label: 'Promedio por Compra', value: `S/ ${(totalCompras / compras.length || 0).toFixed(2)}` }
    ],
    columnas: [
      { key: 'numero_factura', label: 'N° Factura', width: 80 },
      { key: 'fecha', label: 'Fecha', width: 80 },
      { key: 'proveedor', label: 'Proveedor', width: 180 },
      { key: 'productos', label: 'Items', width: 50, align: 'center' },
      { key: 'estado', label: 'Estado', width: 70 },
      { key: 'total', label: 'Total', width: 90, align: 'right' }
    ],
    datos: compras.map(c => ({
      numero_factura: c.numero_factura || 'S/N',
      fecha: new Date(c.fecha_compra).toLocaleDateString('es-PE'),
      proveedor: c.proveedor?.nombre || 'Sin proveedor',
      productos: c.detalles?.length || 0,
      estado: c.estado || 'COMPLETADA',
      total: Number(c.total || 0)
    })),
    totales: [
      { label: 'Total Compras:', value: compras.length },
      { label: 'INVERSIÓN TOTAL:', value: `S/ ${totalCompras.toFixed(2)}` }
    ]
  });
};

/**
 * Genera un reporte de movimientos de kardex
 */
export const generateReporteKardexPDF = async (
  movimientos: any[],
  producto?: string,
  fechaInicio?: string,
  fechaFin?: string
): Promise<Buffer> => {
  const entradas = movimientos.filter(m => m.tipo === 'ENTRADA');
  const salidas = movimientos.filter(m => m.tipo === 'SALIDA');
  const totalEntradas = entradas.reduce((acc, m) => acc + Number(m.cantidad || 0), 0);
  const totalSalidas = salidas.reduce((acc, m) => acc + Number(m.cantidad || 0), 0);

  return generateReportePDF({
    titulo: 'Reporte de Movimientos Kardex',
    subtitulo: producto ? `Producto: ${producto}` : 'Todos los productos',
    fechaInicio,
    fechaFin,
    resumen: [
      { label: 'Total Movimientos', value: movimientos.length },
      { label: 'Entradas', value: `${entradas.length} (${totalEntradas} und.)` },
      { label: 'Salidas', value: `${salidas.length} (${totalSalidas} und.)` },
      { label: 'Balance', value: `${totalEntradas - totalSalidas} und.` }
    ],
    columnas: [
      { key: 'fecha', label: 'Fecha', width: 80 },
      { key: 'producto', label: 'Producto', width: 150 },
      { key: 'tipo', label: 'Tipo', width: 70 },
      { key: 'motivo', label: 'Motivo', width: 100 },
      { key: 'cantidad', label: 'Cantidad', width: 60, align: 'center' },
      { key: 'stock_anterior', label: 'Stock Ant.', width: 70, align: 'center' },
      { key: 'stock_nuevo', label: 'Stock Nuevo', width: 70, align: 'center' },
      { key: 'referencia', label: 'Referencia', width: 80 }
    ],
    datos: movimientos.map(m => ({
      fecha: new Date(m.fecha).toLocaleDateString('es-PE'),
      producto: m.producto?.nombre || 'Sin producto',
      tipo: m.tipo || '-',
      motivo: m.motivo || '-',
      cantidad: Number(m.cantidad || 0),
      stock_anterior: Number(m.stock_anterior || 0),
      stock_nuevo: Number(m.stock_nuevo || 0),
      referencia: m.referencia || '-'
    })),
    totales: [
      { label: 'Total Entradas:', value: `${totalEntradas} und.` },
      { label: 'Total Salidas:', value: `${totalSalidas} und.` },
      { label: 'BALANCE:', value: `${totalEntradas - totalSalidas} und.` }
    ]
  });
};

