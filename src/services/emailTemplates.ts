// Plantillas de email en HTML para KARDEX

const baseStyles = `
  body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; margin: 0; padding: 0; background-color: #f4f7fa; }
  .container { max-width: 600px; margin: 0 auto; background-color: #ffffff; }
  .header { background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 30px; text-align: center; }
  .header h1 { color: #ffffff; margin: 0; font-size: 28px; }
  .header p { color: rgba(255,255,255,0.9); margin: 10px 0 0; }
  .content { padding: 30px; }
  .content h2 { color: #333; margin-top: 0; }
  .content p { color: #555; line-height: 1.6; }
  .button { display: inline-block; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: #ffffff; padding: 12px 30px; text-decoration: none; border-radius: 25px; margin: 20px 0; }
  .footer { background-color: #f8f9fa; padding: 20px; text-align: center; color: #888; font-size: 12px; }
  .table { width: 100%; border-collapse: collapse; margin: 20px 0; }
  .table th { background-color: #667eea; color: white; padding: 12px; text-align: left; }
  .table td { padding: 10px; border-bottom: 1px solid #eee; }
  .total-row { background-color: #f8f9fa; font-weight: bold; }
  .status-badge { display: inline-block; padding: 8px 16px; border-radius: 20px; font-weight: bold; }
  .status-pending { background-color: #fef3c7; color: #92400e; }
  .status-shipped { background-color: #dbeafe; color: #1e40af; }
  .status-delivered { background-color: #d1fae5; color: #065f46; }
  .highlight { background-color: #f0f4ff; padding: 20px; border-radius: 10px; margin: 20px 0; }
`;

const wrapTemplate = (content: string): string => `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>${baseStyles}</style>
</head>
<body>
  <div class="container">
    ${content}
    <div class="footer">
      <p><strong>KARDEX</strong> - Sistema de Gestión</p>
      <p>Este es un mensaje automático, por favor no responda a este correo.</p>
      <p>&copy; ${new Date().getFullYear()} KARDEX. Todos los derechos reservados.</p>
    </div>
  </div>
</body>
</html>
`;

export const emailTemplates = {
  /**
   * Email de bienvenida para nuevos clientes
   */
  welcome: (nombre: string): string => wrapTemplate(`
    <div class="header">
      <h1>¡Bienvenido a KARDEX! 🎉</h1>
      <p>Tu cuenta ha sido creada exitosamente</p>
    </div>
    <div class="content">
      <h2>Hola ${nombre},</h2>
      <p>¡Gracias por unirte a KARDEX! Estamos emocionados de tenerte como parte de nuestra comunidad.</p>
      
      <div class="highlight">
        <h3 style="margin-top: 0; color: #667eea;">¿Qué puedes hacer ahora?</h3>
        <ul style="color: #555;">
          <li>📦 Explorar nuestro catálogo de productos</li>
          <li>🛒 Realizar pedidos desde tu portal</li>
          <li>📊 Ver el historial de tus compras</li>
          <li>💬 Contactarnos por WhatsApp para atención personalizada</li>
        </ul>
      </div>
      
      <p style="text-align: center;">
        <a href="https://kardex-com.vercel.app/cliente-portal" class="button">Ir a mi portal</a>
      </p>
      
      <p>Si tienes alguna pregunta, no dudes en contactarnos.</p>
      <p>¡Esperamos que disfrutes tu experiencia!</p>
    </div>
  `),

  /**
   * Confirmación de pedido
   */
  orderConfirmation: (
    nombre: string,
    pedidoId: number,
    productos: Array<{ nombre: string; cantidad: number; precio: number }>,
    total: number,
    metodoPago: string
  ): string => {
    const productosHtml = productos.map(p => `
      <tr>
        <td>${p.nombre}</td>
        <td style="text-align: center;">${p.cantidad}</td>
        <td style="text-align: right;">S/. ${p.precio.toFixed(2)}</td>
        <td style="text-align: right;">S/. ${(p.cantidad * p.precio).toFixed(2)}</td>
      </tr>
    `).join('');

    return wrapTemplate(`
      <div class="header">
        <h1>Pedido Confirmado ✅</h1>
        <p>Pedido #${pedidoId}</p>
      </div>
      <div class="content">
        <h2>¡Gracias por tu pedido, ${nombre}!</h2>
        <p>Hemos recibido tu pedido y está siendo procesado. Te mantendremos informado sobre el estado de tu envío.</p>
        
        <div class="highlight">
          <p style="margin: 0;"><strong>Método de pago:</strong> ${metodoPago}</p>
        </div>
        
        <h3>Detalle del pedido:</h3>
        <table class="table">
          <thead>
            <tr>
              <th>Producto</th>
              <th style="text-align: center;">Cant.</th>
              <th style="text-align: right;">Precio</th>
              <th style="text-align: right;">Subtotal</th>
            </tr>
          </thead>
          <tbody>
            ${productosHtml}
            <tr class="total-row">
              <td colspan="3" style="text-align: right;"><strong>TOTAL:</strong></td>
              <td style="text-align: right;"><strong>S/. ${total.toFixed(2)}</strong></td>
            </tr>
          </tbody>
        </table>
        
        <p style="text-align: center;">
          <a href="https://kardex-com.vercel.app/cliente-portal/pedidos" class="button">Ver mis pedidos</a>
        </p>
        
        <p style="color: #888; font-size: 14px;">
          Recibirás otro correo cuando tu pedido esté en camino.
        </p>
      </div>
    `);
  },

  /**
   * Actualización de estado del pedido
   */
  orderStatusUpdate: (
    nombre: string,
    pedidoId: number,
    estado: string,
    mensaje?: string
  ): string => {
    const estadoConfig: Record<string, { emoji: string; class: string; title: string; description: string }> = {
      'PENDIENTE': { emoji: '⏳', class: 'status-pending', title: 'Pendiente', description: 'Tu pedido está siendo preparado.' },
      'EN_PROCESO': { emoji: '📋', class: 'status-pending', title: 'En Proceso', description: 'Estamos procesando tu pedido.' },
      'EN_ENVIO': { emoji: '🚚', class: 'status-shipped', title: 'En Camino', description: '¡Tu pedido va en camino!' },
      'ENTREGADO': { emoji: '✅', class: 'status-delivered', title: 'Entregado', description: '¡Tu pedido ha sido entregado!' },
      'CANCELADO': { emoji: '❌', class: 'status-pending', title: 'Cancelado', description: 'Tu pedido ha sido cancelado.' }
    };

    const config = estadoConfig[estado] || estadoConfig['PENDIENTE'];

    return wrapTemplate(`
      <div class="header">
        <h1>Actualización de Pedido ${config.emoji}</h1>
        <p>Pedido #${pedidoId}</p>
      </div>
      <div class="content">
        <h2>Hola ${nombre},</h2>
        
        <div style="text-align: center; margin: 30px 0;">
          <span class="status-badge ${config.class}">${config.title}</span>
        </div>
        
        <p style="text-align: center; font-size: 18px;">${config.description}</p>
        
        ${mensaje ? `
        <div class="highlight">
          <p style="margin: 0;"><strong>Mensaje:</strong> ${mensaje}</p>
        </div>
        ` : ''}
        
        <p style="text-align: center;">
          <a href="https://kardex-com.vercel.app/cliente-portal/pedidos" class="button">Ver detalles del pedido</a>
        </p>
        
        <p>Si tienes alguna pregunta sobre tu pedido, contáctanos por WhatsApp.</p>
      </div>
    `);
  },

  /**
   * Factura/Comprobante de venta
   */
  invoice: (
    nombre: string,
    numeroFactura: string,
    productos: Array<{ nombre: string; cantidad: number; precio: number; subtotal: number }>,
    subtotal: number,
    igv: number,
    total: number
  ): string => {
    const productosHtml = productos.map(p => `
      <tr>
        <td>${p.nombre}</td>
        <td style="text-align: center;">${p.cantidad}</td>
        <td style="text-align: right;">S/. ${p.precio.toFixed(2)}</td>
        <td style="text-align: right;">S/. ${p.subtotal.toFixed(2)}</td>
      </tr>
    `).join('');

    return wrapTemplate(`
      <div class="header">
        <h1>Factura Electrónica 🧾</h1>
        <p>${numeroFactura}</p>
      </div>
      <div class="content">
        <h2>Estimado/a ${nombre},</h2>
        <p>Adjunto encontrarás tu comprobante de compra. También puedes ver los detalles a continuación:</p>
        
        <div class="highlight">
          <p style="margin: 0;"><strong>N° Factura:</strong> ${numeroFactura}</p>
          <p style="margin: 5px 0 0;"><strong>Fecha:</strong> ${new Date().toLocaleDateString('es-PE')}</p>
        </div>
        
        <table class="table">
          <thead>
            <tr>
              <th>Descripción</th>
              <th style="text-align: center;">Cant.</th>
              <th style="text-align: right;">P. Unit.</th>
              <th style="text-align: right;">Importe</th>
            </tr>
          </thead>
          <tbody>
            ${productosHtml}
          </tbody>
          <tfoot>
            <tr>
              <td colspan="3" style="text-align: right;">Subtotal:</td>
              <td style="text-align: right;">S/. ${subtotal.toFixed(2)}</td>
            </tr>
            <tr>
              <td colspan="3" style="text-align: right;">IGV (18%):</td>
              <td style="text-align: right;">S/. ${igv.toFixed(2)}</td>
            </tr>
            <tr class="total-row">
              <td colspan="3" style="text-align: right;"><strong>TOTAL:</strong></td>
              <td style="text-align: right;"><strong>S/. ${total.toFixed(2)}</strong></td>
            </tr>
          </tfoot>
        </table>
        
        <p style="color: #888; font-size: 14px;">
          Este documento es un comprobante electrónico válido.
        </p>
        
        <p>¡Gracias por tu compra!</p>
      </div>
    `);
  },

  /**
   * Newsletter / Novedades
   */
  newsletter: (nombre: string, asunto: string, contenido: string): string => wrapTemplate(`
    <div class="header">
      <h1>KARDEX</h1>
      <p>Novedades y actualizaciones</p>
    </div>
    <div class="content">
      <h2>Hola ${nombre},</h2>
      
      <div style="margin: 20px 0;">
        ${contenido}
      </div>
      
      <p style="text-align: center;">
        <a href="https://kardex-com.vercel.app/cliente-portal" class="button">Visitar KARDEX</a>
      </p>
      
      <p style="color: #888; font-size: 12px; text-align: center; margin-top: 30px;">
        Recibiste este correo porque estás suscrito a nuestras novedades.<br>
        Si no deseas recibir más correos, contáctanos para darte de baja.
      </p>
    </div>
  `),

  /**
   * Recuperación de contraseña
   */
  passwordReset: (nombre: string, resetUrl: string): string => wrapTemplate(`
    <div class="header">
      <h1>Recuperar Contraseña 🔐</h1>
    </div>
    <div class="content">
      <h2>Hola ${nombre},</h2>
      <p>Recibimos una solicitud para restablecer la contraseña de tu cuenta.</p>
      
      <p style="text-align: center;">
        <a href="${resetUrl}" class="button">Restablecer contraseña</a>
      </p>
      
      <div class="highlight">
        <p style="margin: 0; font-size: 14px;">
          <strong>⚠️ Este enlace expirará en 1 hora.</strong><br>
          Si no solicitaste este cambio, ignora este correo.
        </p>
      </div>
      
      <p style="color: #888; font-size: 14px;">
        Si el botón no funciona, copia y pega este enlace en tu navegador:<br>
        <a href="${resetUrl}" style="color: #667eea; word-break: break-all;">${resetUrl}</a>
      </p>
    </div>
  `)
};

export default emailTemplates;

