import PDFDocument from 'pdfkit';

// Colores corporativos
const COLORS = {
  primary: '#0066CC',
  secondary: '#3399FF',
  accent: '#FF9900',
  success: '#28A745',
  dark: '#1e293b',
  gray: '#64748b',
  lightGray: '#f1f5f9',
  white: '#ffffff'
};

/**
 * Genera un PDF de factura con diseño profesional
 */
export const generateFacturaPDF = async (venta: any): Promise<Buffer> => {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ 
        margin: 50, 
        size: 'LETTER',
        bufferPages: true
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
      const margin = 50;

      // ========== HEADER ==========
      // Fondo del header
      doc.rect(0, 0, pageWidth, 120).fill(COLORS.primary);
      
      // Logo/Nombre de la empresa
      doc.fillColor(COLORS.white)
         .fontSize(28)
         .font('Helvetica-Bold')
         .text('KARDEX', margin, 35, { continued: false });
      
      doc.fillColor(COLORS.white)
         .fontSize(10)
         .font('Helvetica')
         .text('Sistema de Gestión de Ventas e Inventario', margin, 68);

      // Tipo de documento y número
      const tipoDoc = venta.tipo_comprobante === 'BOLETA' ? 'BOLETA DE VENTA' : 'FACTURA ELECTRÓNICA';
      doc.fillColor(COLORS.white)
         .fontSize(16)
         .font('Helvetica-Bold')
         .text(tipoDoc, pageWidth - 250, 35, { width: 200, align: 'right' });
      
      doc.fillColor(COLORS.white)
         .fontSize(14)
         .font('Helvetica')
         .text(`N° ${venta.numero_factura || 'S/N'}`, pageWidth - 250, 58, { width: 200, align: 'right' });

      doc.fillColor(COLORS.white)
         .fontSize(10)
         .text(`Fecha: ${new Date(venta.fecha_venta).toLocaleDateString('es-PE', { 
           day: '2-digit', 
           month: 'long', 
           year: 'numeric' 
         })}`, pageWidth - 250, 78, { width: 200, align: 'right' });

      // ========== DATOS DE LA EMPRESA ==========
      let currentY = 140;
      
      doc.fillColor(COLORS.dark)
         .fontSize(9)
         .font('Helvetica')
         .text('RUC: 20123456789', margin, currentY)
         .text('Dirección: Av. Principal #123, Lima, Perú', margin, currentY + 12)
         .text('Teléfono: (+51) 1 234-5678 | Email: ventas@kardex.com', margin, currentY + 24);

      // ========== DATOS DEL CLIENTE ==========
      currentY = 200;
      
      // Caja para datos del cliente
      doc.rect(margin, currentY, pageWidth - margin * 2, 70)
         .fillAndStroke(COLORS.lightGray, '#e2e8f0');
      
      doc.fillColor(COLORS.primary)
         .fontSize(11)
         .font('Helvetica-Bold')
         .text('DATOS DEL CLIENTE', margin + 15, currentY + 12);

      doc.fillColor(COLORS.dark)
         .fontSize(9)
         .font('Helvetica');

      const clienteNombre = venta.cliente?.nombre || 'Cliente General';
      const clienteDoc = venta.cliente?.numero_documento 
        ? `${venta.cliente.tipo_documento || 'DNI'}: ${venta.cliente.numero_documento}` 
        : 'Sin documento';
      const clienteDireccion = venta.cliente?.direccion || 'Sin dirección registrada';
      const clienteTelefono = venta.cliente?.telefono || '';

      doc.text(`Nombre/Razón Social: ${clienteNombre}`, margin + 15, currentY + 30);
      doc.text(`Documento: ${clienteDoc}`, margin + 15, currentY + 44);
      doc.text(`Dirección: ${clienteDireccion}`, pageWidth / 2, currentY + 30);
      if (clienteTelefono) {
        doc.text(`Teléfono: ${clienteTelefono}`, pageWidth / 2, currentY + 44);
      }

      // ========== TABLA DE PRODUCTOS ==========
      currentY = 290;
      
      // Encabezado de tabla
      const colWidths = {
        item: 40,
        codigo: 80,
        descripcion: 200,
        cantidad: 60,
        precio: 70,
        subtotal: 70
      };

      // Header de la tabla
      doc.rect(margin, currentY, pageWidth - margin * 2, 25)
         .fill(COLORS.primary);

      doc.fillColor(COLORS.white)
         .fontSize(8)
         .font('Helvetica-Bold');

      let colX = margin + 10;
      doc.text('ITEM', colX, currentY + 8, { width: colWidths.item });
      colX += colWidths.item;
      doc.text('CÓDIGO', colX, currentY + 8, { width: colWidths.codigo });
      colX += colWidths.codigo;
      doc.text('DESCRIPCIÓN', colX, currentY + 8, { width: colWidths.descripcion });
      colX += colWidths.descripcion;
      doc.text('CANT.', colX, currentY + 8, { width: colWidths.cantidad, align: 'center' });
      colX += colWidths.cantidad;
      doc.text('P. UNIT.', colX, currentY + 8, { width: colWidths.precio, align: 'right' });
      colX += colWidths.precio;
      doc.text('SUBTOTAL', colX, currentY + 8, { width: colWidths.subtotal, align: 'right' });

      currentY += 25;

      // Filas de productos
      doc.font('Helvetica').fontSize(8);
      
      if (venta.detalles && venta.detalles.length > 0) {
        venta.detalles.forEach((detalle: any, index: number) => {
          const isEven = index % 2 === 0;
          const rowHeight = 22;
          
          // Fondo alternado
          if (isEven) {
            doc.rect(margin, currentY, pageWidth - margin * 2, rowHeight)
               .fill('#f8fafc');
          }

          doc.fillColor(COLORS.dark);
          colX = margin + 10;
          
          const productoNombre = detalle.producto?.nombre || 'Producto';
          const productoCodigo = detalle.producto?.codigo_interno || '-';
          const cantidad = detalle.cantidad || 0;
          const precioUnitario = Number(detalle.precio_unitario || 0);
          const subtotal = Number(detalle.subtotal || 0);

          doc.text((index + 1).toString().padStart(2, '0'), colX, currentY + 7, { width: colWidths.item });
          colX += colWidths.item;
          doc.text(productoCodigo, colX, currentY + 7, { width: colWidths.codigo });
          colX += colWidths.codigo;
          doc.text(productoNombre.substring(0, 35), colX, currentY + 7, { width: colWidths.descripcion });
          colX += colWidths.descripcion;
          doc.text(cantidad.toString(), colX, currentY + 7, { width: colWidths.cantidad, align: 'center' });
          colX += colWidths.cantidad;
          doc.text(`S/ ${precioUnitario.toFixed(2)}`, colX, currentY + 7, { width: colWidths.precio, align: 'right' });
          colX += colWidths.precio;
          doc.text(`S/ ${subtotal.toFixed(2)}`, colX, currentY + 7, { width: colWidths.subtotal, align: 'right' });

          currentY += rowHeight;

          // Agregar página si es necesario
          if (currentY > pageHeight - 200) {
            doc.addPage();
            currentY = margin;
          }
        });
      }

      // Línea separadora
      doc.moveTo(margin, currentY + 5)
         .lineTo(pageWidth - margin, currentY + 5)
         .strokeColor('#e2e8f0')
         .stroke();

      // ========== TOTALES ==========
      currentY += 20;
      const totalsX = pageWidth - 200;

      // Caja de totales
      doc.rect(totalsX - 20, currentY - 5, 170, 100)
         .fillAndStroke(COLORS.lightGray, '#e2e8f0');

      doc.fillColor(COLORS.gray)
         .fontSize(9)
         .font('Helvetica');

      const subtotalVenta = Number(venta.subtotal || 0);
      const descuento = Number(venta.descuento || 0);
      const impuestos = Number(venta.impuestos || 0);
      const total = Number(venta.total || 0);

      doc.text('Subtotal:', totalsX, currentY + 5);
      doc.text(`S/ ${subtotalVenta.toFixed(2)}`, totalsX + 80, currentY + 5, { width: 50, align: 'right' });

      if (descuento > 0) {
        doc.text('Descuento:', totalsX, currentY + 20);
        doc.fillColor('#dc2626')
           .text(`-S/ ${descuento.toFixed(2)}`, totalsX + 80, currentY + 20, { width: 50, align: 'right' });
        doc.fillColor(COLORS.gray);
      }

      if (impuestos > 0) {
        doc.text('IGV (18%):', totalsX, currentY + 35);
        doc.text(`S/ ${impuestos.toFixed(2)}`, totalsX + 80, currentY + 35, { width: 50, align: 'right' });
      }

      // Línea antes del total
      doc.moveTo(totalsX, currentY + 55)
         .lineTo(totalsX + 130, currentY + 55)
         .strokeColor(COLORS.primary)
         .lineWidth(2)
         .stroke();

      doc.fillColor(COLORS.primary)
         .fontSize(12)
         .font('Helvetica-Bold')
         .text('TOTAL:', totalsX, currentY + 65);
      doc.text(`S/ ${total.toFixed(2)}`, totalsX + 60, currentY + 65, { width: 70, align: 'right' });

      // ========== INFORMACIÓN DE PAGO ==========
      currentY += 120;
      
      doc.fillColor(COLORS.dark)
         .fontSize(9)
         .font('Helvetica-Bold')
         .text('INFORMACIÓN DE PAGO', margin, currentY);

      doc.font('Helvetica')
         .fillColor(COLORS.gray)
         .fontSize(8)
         .text(`Método de Pago: ${venta.metodo_pago || 'Efectivo'}`, margin, currentY + 15)
         .text(`Estado: ${venta.estado || 'PROCESADA'}`, margin, currentY + 27);

      // ========== PIE DE PÁGINA ==========
      const footerY = pageHeight - 80;
      
      doc.moveTo(margin, footerY)
         .lineTo(pageWidth - margin, footerY)
         .strokeColor('#e2e8f0')
         .lineWidth(1)
         .stroke();

      doc.fillColor(COLORS.gray)
         .fontSize(8)
         .font('Helvetica')
         .text('Este documento es una representación impresa de un comprobante electrónico.', 
               margin, footerY + 15, { align: 'center', width: pageWidth - margin * 2 })
         .text('Consulte su validez en www.sunat.gob.pe', 
               margin, footerY + 27, { align: 'center', width: pageWidth - margin * 2 });

      doc.fillColor(COLORS.primary)
         .fontSize(9)
         .font('Helvetica-Bold')
         .text('¡Gracias por su preferencia!', 
               margin, footerY + 45, { align: 'center', width: pageWidth - margin * 2 });

      // Finalizar documento
      doc.end();
    } catch (error) {
      reject(error);
    }
  });
};

/**
 * Genera un PDF de boleta simplificada
 */
export const generateBoletaPDF = async (venta: any): Promise<Buffer> => {
  // Usar el mismo formato que la factura pero con título diferente
  return generateFacturaPDF({ ...venta, tipo_comprobante: 'BOLETA' });
};

/**
 * Genera un PDF de ticket de venta (formato pequeño)
 */
export const generateTicketPDF = async (venta: any): Promise<Buffer> => {
  return new Promise((resolve, reject) => {
    try {
      // Ticket en formato pequeño (80mm de ancho)
      const doc = new PDFDocument({ 
        margin: 20, 
        size: [226, 600], // ~80mm de ancho
        bufferPages: true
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

      const margin = 20;
      let y = margin;

      // Header
      doc.fontSize(14)
         .font('Helvetica-Bold')
         .fillColor(COLORS.dark)
         .text('KARDEX', margin, y, { align: 'center', width: 186 });
      y += 20;

      doc.fontSize(8)
         .font('Helvetica')
         .text('RUC: 20123456789', margin, y, { align: 'center', width: 186 });
      y += 12;

      // Línea separadora
      doc.moveTo(margin, y).lineTo(206, y).stroke();
      y += 10;

      // Número de ticket
      doc.fontSize(10)
         .font('Helvetica-Bold')
         .text(`TICKET N° ${venta.numero_factura || 'S/N'}`, margin, y, { align: 'center', width: 186 });
      y += 15;

      doc.fontSize(8)
         .font('Helvetica')
         .text(`Fecha: ${new Date(venta.fecha_venta).toLocaleString('es-PE')}`, margin, y);
      y += 20;

      // Línea separadora
      doc.moveTo(margin, y).lineTo(206, y).stroke();
      y += 10;

      // Productos
      if (venta.detalles && venta.detalles.length > 0) {
        venta.detalles.forEach((detalle: any) => {
          const nombre = (detalle.producto?.nombre || 'Producto').substring(0, 25);
          const cantidad = detalle.cantidad || 0;
          const subtotal = Number(detalle.subtotal || 0);

          doc.fontSize(8)
             .font('Helvetica')
             .text(`${cantidad}x ${nombre}`, margin, y);
          y += 10;
          doc.text(`   S/ ${subtotal.toFixed(2)}`, margin, y, { align: 'right', width: 186 });
          y += 12;
        });
      }

      // Línea separadora
      doc.moveTo(margin, y).lineTo(206, y).stroke();
      y += 10;

      // Total
      doc.fontSize(12)
         .font('Helvetica-Bold')
         .text(`TOTAL: S/ ${Number(venta.total || 0).toFixed(2)}`, margin, y, { align: 'right', width: 186 });
      y += 25;

      // Mensaje final
      doc.fontSize(8)
         .font('Helvetica')
         .text('¡Gracias por su compra!', margin, y, { align: 'center', width: 186 });

      doc.end();
    } catch (error) {
      reject(error);
    }
  });
};
