import nodemailer from 'nodemailer';

// Configuración del transporter con Gmail SMTP
const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.GMAIL_USER,
    pass: process.env.GMAIL_APP_PASSWORD // Contraseña de aplicación de Google
  }
});

// Verificar conexión al iniciar (solo log, no bloquea)
transporter.verify((error) => {
  if (error) {
    console.warn('⚠️ Email service no configurado:', error.message);
  } else {
    console.log('✅ Email service listo para enviar correos');
  }
});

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
      if (!process.env.GMAIL_USER || !process.env.GMAIL_APP_PASSWORD) {
        console.error('❌ Email NO enviado: GMAIL_USER o GMAIL_APP_PASSWORD no configurados');
        console.log('📧 ============ FIN INTENTO (FALLO CONFIG) ============');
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

