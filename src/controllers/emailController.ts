import { Request, Response } from 'express';
import emailService from '../services/emailService';
import { Cliente, Usuario } from '../models';
import { Op } from 'sequelize';

/**
 * Enviar newsletter/novedades a clientes
 * Solo ADMINISTRADOR puede enviar newsletters
 */
export const sendNewsletter = async (req: Request, res: Response): Promise<void> => {
  try {
    const { asunto, contenido, filtros } = req.body;
    const usuarioId = (req as any).user?.id;
    const userRole = (req as any).user?.rol;

    // Validar permisos
    if (userRole !== 'ADMINISTRADOR') {
      res.status(403).json({
        success: false,
        message: 'Solo los administradores pueden enviar newsletters'
      });
      return;
    }

    // Validar campos requeridos
    if (!asunto || !contenido) {
      res.status(400).json({
        success: false,
        message: 'Asunto y contenido son requeridos'
      });
      return;
    }

    // Construir filtro de clientes
    const whereClause: any = {
      activo: true,
      email: {
        [Op.not]: null,
        [Op.ne]: ''
      }
    };

    // Aplicar filtros opcionales
    if (filtros?.tipo_cliente) {
      whereClause.tipo_cliente = filtros.tipo_cliente;
    }

    // Obtener clientes con email
    const clientes = await Cliente.findAll({
      where: whereClause,
      attributes: ['id', 'nombre', 'email']
    });

    if (clientes.length === 0) {
      res.status(400).json({
        success: false,
        message: 'No hay clientes con email para enviar el newsletter'
      });
      return;
    }

    // Preparar lista de destinatarios
    const destinatarios = clientes
      .filter(c => c.email)
      .map(c => ({
        email: c.email!,
        nombre: c.nombre
      }));

    console.log(`📧 Enviando newsletter a ${destinatarios.length} destinatarios...`);

    // Enviar emails
    const resultado = await emailService.sendBulkNewsletter(destinatarios, asunto, contenido);

    console.log(`📧 Newsletter enviado: ${resultado.sent} exitosos, ${resultado.failed} fallidos`);

    res.json({
      success: true,
      message: `Newsletter enviado a ${resultado.sent} clientes`,
      data: {
        enviados: resultado.sent,
        fallidos: resultado.failed,
        totalDestinatarios: destinatarios.length,
        errores: resultado.errors.slice(0, 10) // Solo los primeros 10 errores
      }
    });
  } catch (error: any) {
    console.error('Error enviando newsletter:', error);
    res.status(500).json({
      success: false,
      message: 'Error al enviar newsletter',
      error: error?.message
    });
  }
};

/**
 * Obtener estadísticas de emails (para dashboard)
 */
export const getEmailStats = async (req: Request, res: Response): Promise<void> => {
  try {
    // Contar clientes con email
    const clientesConEmail = await Cliente.count({
      where: {
        activo: true,
        email: {
          [Op.not]: null,
          [Op.ne]: ''
        }
      }
    });

    // Contar usuarios con email
    const usuariosConEmail = await Usuario.count({
      where: {
        activo: true,
        email: {
          [Op.not]: null,
          [Op.ne]: ''
        }
      }
    });

    res.json({
      success: true,
      data: {
        clientesConEmail,
        usuariosConEmail,
        totalDestinatarios: clientesConEmail
      }
    });
  } catch (error: any) {
    console.error('Error obteniendo estadísticas de email:', error);
    res.status(500).json({
      success: false,
      message: 'Error al obtener estadísticas',
      error: error?.message
    });
  }
};

/**
 * Enviar email de prueba (para verificar configuración)
 */
export const sendTestEmail = async (req: Request, res: Response): Promise<void> => {
  try {
    const { email } = req.body;
    const userRole = (req as any).user?.rol;

    // Validar permisos
    if (userRole !== 'ADMINISTRADOR') {
      res.status(403).json({
        success: false,
        message: 'Solo los administradores pueden enviar emails de prueba'
      });
      return;
    }

    if (!email) {
      res.status(400).json({
        success: false,
        message: 'Email es requerido'
      });
      return;
    }

    // Enviar email de prueba
    const resultado = await emailService.sendNewsletter(
      email,
      'Usuario de Prueba',
      '🧪 Email de prueba - KARDEX',
      `<h2>¡Felicidades!</h2>
       <p>Este es un email de prueba enviado desde el sistema KARDEX.</p>
       <p>Si estás viendo este mensaje, la configuración de email está funcionando correctamente.</p>
       <p><strong>Fecha:</strong> ${new Date().toLocaleString('es-PE')}</p>`
    );

    if (resultado.success) {
      res.json({
        success: true,
        message: 'Email de prueba enviado correctamente',
        data: { messageId: resultado.messageId }
      });
    } else {
      res.status(500).json({
        success: false,
        message: 'Error al enviar email de prueba',
        error: resultado.error
      });
    }
  } catch (error: any) {
    console.error('Error enviando email de prueba:', error);
    res.status(500).json({
      success: false,
      message: 'Error al enviar email de prueba',
      error: error?.message
    });
  }
};

