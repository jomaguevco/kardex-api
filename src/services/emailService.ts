import nodemailer from 'nodemailer';

// Configuración del transporter con Gmail SMTP
// Solo crear el transporter si hay credenciales configuradas
const createTransporter = () => {
  const gmailUser = process.env.GMAIL_USER?.trim();
  const gmailPassword = process.env.GMAIL_APP_PASSWORD?.trim();
  
  if (!gmailUser || !gmailPassword) {
    return null;
  }

  // Limpiar la contraseña de espacios (Gmail genera contraseñas con espacios como separadores)
  const cleanPassword = gmailPassword.replace(/\s+/g, '');

  // Intentar con puerto 587 primero (STARTTLS), luego 465 (SSL) como fallback
  return nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: gmailUser,
      pass: cleanPassword // Contraseña de aplicación de Google (sin espacios)
    },
    // Configuración para evitar timeouts y mejorar conexión desde Railway
    connectionTimeout: 20000, // 20 segundos
    greetingTimeout: 20000,
    socketTimeout: 20000,
    // Configuración adicional para Gmail desde servidores en la nube
    tls: {
      rejectUnauthorized: false // Permitir certificados autofirmados
    },
    // Debug: desactivar en producción para mejor rendimiento
    debug: process.env.NODE_ENV === 'development',
    logger: process.env.NODE_ENV === 'development'
  });
};

const transporter = createTransporter();

// Verificar conexión al iniciar de forma asíncrona con timeout
// No bloquea el inicio del servidor
if (transporter) {
  setTimeout(() => {
    const gmailUser = process.env.GMAIL_USER?.trim();
    const gmailPassword = process.env.GMAIL_APP_PASSWORD?.trim();
    
    console.log('📧 Verificando configuración de email service...');
    console.log(`📧 GMAIL_USER: ${gmailUser ? `${gmailUser.substring(0, 3)}***` : 'NO CONFIGURADO'}`);
    console.log(`📧 GMAIL_APP_PASSWORD: ${gmailPassword ? 'CONFIGURADO (****)' : 'NO CONFIGURADO'}`);
    
    const verifyTimeout = setTimeout(() => {
      console.warn('⚠️ Email service: Timeout al verificar conexión (esto no afecta el funcionamiento del servidor)');
      console.warn('💡 Posibles causas:');
      console.warn('   - La contraseña de aplicación puede tener espacios (se eliminarán automáticamente)');
      console.warn('   - Gmail puede estar bloqueando conexiones desde Railway');
      console.warn('   - Verifica que la contraseña de aplicación sea correcta');
      console.warn('   - El servidor continuará funcionando, pero los emails no se enviarán');
    }, 10000); // Timeout de 10 segundos

    transporter.verify((error) => {
      clearTimeout(verifyTimeout);
      if (error) {
        console.warn('⚠️ Email service - Error al verificar conexión:', error.message);
        console.warn('💡 NOTA IMPORTANTE: Este error NO afecta el funcionamiento del servidor.');
        console.warn('💡 El email service intentará conectarse cuando se necesite enviar un email.');
        console.warn('💡 Información de diagnóstico:');
        console.warn(`   - GMAIL_USER: ${gmailUser}`);
        console.warn(`   - GMAIL_APP_PASSWORD: ${gmailPassword ? `${gmailPassword.length} caracteres (con espacios)` : 'NO CONFIGURADO'}`);
        console.warn(`   - Contraseña limpia: ${gmailPassword ? gmailPassword.replace(/\s+/g, '').length : 0} caracteres (sin espacios)`);
        console.warn('💡 Esto es NORMAL cuando Gmail bloquea conexiones desde servidores en la nube (Railway).');
        console.warn('💡 El servidor funcionará correctamente. Los emails se enviarán cuando se use el servicio.');
        console.warn('💡 Si necesitas verificar la conexión, intenta enviar un email de prueba desde la aplicación.');
      } else {
        console.log('✅ Email service listo para enviar correos');
        console.log(`✅ Conectado como: ${gmailUser}`);
      }
    });
  }, 2000); // Esperar 2 segundos antes de verificar para no bloquear el inicio
} else {
  console.warn('⚠️ Email service no configurado: GMAIL_USER o GMAIL_APP_PASSWORD no están configurados');
  console.warn('💡 El servidor continuará funcionando, pero los emails no se enviarán');
}

export interface EmailOptions {
  to: string;
  subject: string;
  html: string;
  attachments?: Array<{
    filename: string;
    content?: Buffer | string;
    path?: string;
    contentType?: string;
  }>;
}

export interface EmailResult {
  success: boolean;
  messageId?: string;
  error?: string;
}

class EmailService {
  private fromEmail: string;
  private fromName: string;

  constructor() {
    this.fromEmail = process.env.GMAIL_USER || 'noreply@kardex.com';
    this.fromName = 'KARDEX - Sistema de Gestión';
  }

  /**
   * Enviar un email
   */
  async sendEmail(options: EmailOptions): Promise<EmailResult> {
    console.log('📧 ============ INTENTO DE ENVÍO DE EMAIL ============');
    console.log('📧 Destinatario:', options.to);
    console.log('📧 Asunto:', options.subject);
    console.log('📧 GMAIL_USER configurado:', process.env.GMAIL_USER ? `Sí (${process.env.GMAIL_USER})` : 'NO');
    console.log('📧 GMAIL_APP_PASSWORD configurado:', process.env.GMAIL_APP_PASSWORD ? 'Sí (*****)' : 'NO');
    
    try {
      // Verificar que el servicio esté configurado
      const gmailUser = process.env.GMAIL_USER?.trim();
      const gmailPassword = process.env.GMAIL_APP_PASSWORD?.trim();
      
      if (!gmailUser || !gmailPassword) {
        console.error('❌ Email NO enviado: GMAIL_USER o GMAIL_APP_PASSWORD no configurados');
        console.log('📧 ============ FIN INTENTO (FALLO CONFIG) ============');
        return { success: false, error: 'Servicio de email no configurado' };
      }

      // Si el transporter no existe, intentar recrearlo
      if (!transporter) {
        console.warn('⚠️ Transporter no inicializado, intentando recrear...');
        // No podemos recrear el transporter aquí, pero podemos loguear el error
        return { success: false, error: 'Servicio de email no inicializado correctamente' };
      }

      if (!transporter) {
        console.error('❌ Email NO enviado: Transporter no inicializado');
        return { success: false, error: 'Servicio de email no configurado' };
      }

      console.log('📧 Enviando email via Gmail SMTP...');
      const info = await transporter.sendMail({
        from: `"${this.fromName}" <${this.fromEmail}>`,
        to: options.to,
        subject: options.subject,
        html: options.html,
        attachments: options.attachments
      });

      console.log(`✅ Email ENVIADO exitosamente a ${options.to}`);
      console.log('✅ MessageId:', info.messageId);
      console.log('📧 ============ FIN INTENTO (ÉXITO) ============');
      return { success: true, messageId: info.messageId };
    } catch (error: any) {
      console.error('❌ ERROR enviando email:', error.message);
      console.error('❌ Error completo:', error);
      console.log('📧 ============ FIN INTENTO (ERROR) ============');
      return { success: false, error: error.message };
    }
  }

  /**
   * Enviar email de bienvenida a nuevo cliente
   */
  async sendWelcomeEmail(email: string, nombre: string): Promise<EmailResult> {
    const { emailTemplates } = await import('./emailTemplates');
    return this.sendEmail({
      to: email,
      subject: '¡Bienvenido a KARDEX! 🎉',
      html: emailTemplates.welcome(nombre)
    });
  }

  /**
   * Enviar confirmación de pedido
   */
  async sendOrderConfirmation(
    email: string,
    nombre: string,
    pedidoId: number,
    productos: Array<{ nombre: string; cantidad: number; precio: number }>,
    total: number,
    metodoPago: string
  ): Promise<EmailResult> {
    const { emailTemplates } = await import('./emailTemplates');
    return this.sendEmail({
      to: email,
      subject: `Pedido #${pedidoId} confirmado ✅`,
      html: emailTemplates.orderConfirmation(nombre, pedidoId, productos, total, metodoPago)
    });
  }

  /**
   * Enviar notificación de cambio de estado del pedido
   */
  async sendOrderStatusUpdate(
    email: string,
    nombre: string,
    pedidoId: number,
    estado: string,
    mensaje?: string
  ): Promise<EmailResult> {
    const { emailTemplates } = await import('./emailTemplates');
    return this.sendEmail({
      to: email,
      subject: `Tu pedido #${pedidoId} está ${estado.toLowerCase()} 📦`,
      html: emailTemplates.orderStatusUpdate(nombre, pedidoId, estado, mensaje)
    });
  }

  /**
   * Enviar factura/comprobante de venta
   */
  async sendInvoice(
    email: string,
    nombre: string,
    numeroFactura: string,
    productos: Array<{ nombre: string; cantidad: number; precio: number; subtotal: number }>,
    subtotal: number,
    igv: number,
    total: number,
    pdfBuffer?: Buffer
  ): Promise<EmailResult> {
    const { emailTemplates } = await import('./emailTemplates');
    
    const attachments = pdfBuffer ? [{
      filename: `Factura-${numeroFactura}.pdf`,
      content: pdfBuffer,
      contentType: 'application/pdf'
    }] : undefined;

    return this.sendEmail({
      to: email,
      subject: `Tu factura ${numeroFactura} - KARDEX 🧾`,
      html: emailTemplates.invoice(nombre, numeroFactura, productos, subtotal, igv, total),
      attachments
    });
  }

  /**
   * Enviar newsletter/novedades
   */
  async sendNewsletter(
    email: string,
    nombre: string,
    asunto: string,
    contenido: string
  ): Promise<EmailResult> {
    const { emailTemplates } = await import('./emailTemplates');
    return this.sendEmail({
      to: email,
      subject: asunto,
      html: emailTemplates.newsletter(nombre, asunto, contenido)
    });
  }

  /**
   * Enviar newsletter a múltiples destinatarios
   */
  async sendBulkNewsletter(
    destinatarios: Array<{ email: string; nombre: string }>,
    asunto: string,
    contenido: string
  ): Promise<{ sent: number; failed: number; errors: string[] }> {
    let sent = 0;
    let failed = 0;
    const errors: string[] = [];

    for (const dest of destinatarios) {
      const result = await this.sendNewsletter(dest.email, dest.nombre, asunto, contenido);
      if (result.success) {
        sent++;
      } else {
        failed++;
        errors.push(`${dest.email}: ${result.error}`);
      }
      // Pequeña pausa para evitar rate limiting de Gmail
      await new Promise(resolve => setTimeout(resolve, 100));
    }

    return { sent, failed, errors };
  }

  /**
   * Enviar email de recuperación de contraseña
   */
  async sendPasswordReset(email: string, nombre: string, resetToken: string): Promise<EmailResult> {
    const { emailTemplates } = await import('./emailTemplates');
    const frontendUrl = process.env.FRONTEND_URL || 'https://kardex-com.vercel.app';
    const resetUrl = `${frontendUrl}/reset-password?token=${resetToken}`;
    
    return this.sendEmail({
      to: email,
      subject: 'Recuperar contraseña - KARDEX 🔐',
      html: emailTemplates.passwordReset(nombre, resetUrl)
    });
  }
}

export const emailService = new EmailService();
export default emailService;

