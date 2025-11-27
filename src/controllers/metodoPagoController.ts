import { Request, Response } from 'express';
import { MetodoPagoCliente, ClienteUsuario, Cliente } from '../models';

/**
 * Obtener métodos de pago del cliente autenticado
 */
export const getMisMetodosPago = async (req: Request, res: Response): Promise<void> => {
  try {
    const usuarioId = (req as any).user?.id;

    // Buscar cliente asociado al usuario
    const clienteUsuario = await ClienteUsuario.findOne({
      where: { usuario_id: usuarioId }
    });

    if (!clienteUsuario) {
      res.status(404).json({
        success: false,
        message: 'Cliente no encontrado'
      });
      return;
    }

    const metodosPago = await MetodoPagoCliente.findAll({
      where: { 
        cliente_id: clienteUsuario.cliente_id,
        activo: true
      },
      order: [['es_predeterminado', 'DESC'], ['createdAt', 'DESC']]
    });

    res.json({
      success: true,
      data: metodosPago
    });
  } catch (error: any) {
    console.error('Error al obtener métodos de pago:', error);
    res.status(500).json({
      success: false,
      message: 'Error al obtener métodos de pago',
      error: error?.message
    });
  }
};

/**
 * Agregar nuevo método de pago
 */
export const agregarMetodoPago = async (req: Request, res: Response): Promise<void> => {
  try {
    const usuarioId = (req as any).user?.id;
    const { 
      tipo, 
      nombre_referencia, 
      ultimos_digitos, 
      banco, 
      titular, 
      numero_cuenta,
      numero_telefono,
      es_predeterminado 
    } = req.body;

    // Validar tipo
    if (!['TARJETA', 'CUENTA_BANCARIA', 'YAPE', 'PLIN'].includes(tipo)) {
      res.status(400).json({
        success: false,
        message: 'Tipo de método de pago inválido'
      });
      return;
    }

    // Buscar cliente asociado
    const clienteUsuario = await ClienteUsuario.findOne({
      where: { usuario_id: usuarioId }
    });

    if (!clienteUsuario) {
      res.status(404).json({
        success: false,
        message: 'Cliente no encontrado'
      });
      return;
    }

    // Si es predeterminado, quitar el predeterminado actual
    if (es_predeterminado) {
      await MetodoPagoCliente.update(
        { es_predeterminado: false },
        { where: { cliente_id: clienteUsuario.cliente_id } }
      );
    }

    // Crear método de pago
    const metodoPago = await MetodoPagoCliente.create({
      cliente_id: clienteUsuario.cliente_id,
      tipo,
      nombre_referencia,
      ultimos_digitos: tipo === 'TARJETA' ? ultimos_digitos : null,
      banco,
      titular,
      numero_cuenta: tipo === 'CUENTA_BANCARIA' ? numero_cuenta : null,
      numero_telefono: ['YAPE', 'PLIN'].includes(tipo) ? numero_telefono : null,
      es_predeterminado: es_predeterminado || false,
      activo: true
    });

    res.status(201).json({
      success: true,
      message: 'Método de pago agregado correctamente',
      data: metodoPago
    });
  } catch (error: any) {
    console.error('Error al agregar método de pago:', error);
    res.status(500).json({
      success: false,
      message: 'Error al agregar método de pago',
      error: error?.message
    });
  }
};

/**
 * Actualizar método de pago
 */
export const actualizarMetodoPago = async (req: Request, res: Response): Promise<void> => {
  try {
    const usuarioId = (req as any).user?.id;
    const { id } = req.params;
    const { nombre_referencia, es_predeterminado } = req.body;

    // Buscar cliente asociado
    const clienteUsuario = await ClienteUsuario.findOne({
      where: { usuario_id: usuarioId }
    });

    if (!clienteUsuario) {
      res.status(404).json({
        success: false,
        message: 'Cliente no encontrado'
      });
      return;
    }

    // Buscar método de pago
    const metodoPago = await MetodoPagoCliente.findOne({
      where: { 
        id,
        cliente_id: clienteUsuario.cliente_id 
      }
    });

    if (!metodoPago) {
      res.status(404).json({
        success: false,
        message: 'Método de pago no encontrado'
      });
      return;
    }

    // Si es predeterminado, quitar el predeterminado actual
    if (es_predeterminado) {
      await MetodoPagoCliente.update(
        { es_predeterminado: false },
        { where: { cliente_id: clienteUsuario.cliente_id } }
      );
    }

    // Actualizar
    await metodoPago.update({
      nombre_referencia: nombre_referencia || metodoPago.nombre_referencia,
      es_predeterminado: es_predeterminado !== undefined ? es_predeterminado : metodoPago.es_predeterminado
    });

    res.json({
      success: true,
      message: 'Método de pago actualizado',
      data: metodoPago
    });
  } catch (error: any) {
    console.error('Error al actualizar método de pago:', error);
    res.status(500).json({
      success: false,
      message: 'Error al actualizar método de pago',
      error: error?.message
    });
  }
};

/**
 * Eliminar método de pago (soft delete)
 */
export const eliminarMetodoPago = async (req: Request, res: Response): Promise<void> => {
  try {
    const usuarioId = (req as any).user?.id;
    const { id } = req.params;

    // Buscar cliente asociado
    const clienteUsuario = await ClienteUsuario.findOne({
      where: { usuario_id: usuarioId }
    });

    if (!clienteUsuario) {
      res.status(404).json({
        success: false,
        message: 'Cliente no encontrado'
      });
      return;
    }

    // Buscar método de pago
    const metodoPago = await MetodoPagoCliente.findOne({
      where: { 
        id,
        cliente_id: clienteUsuario.cliente_id 
      }
    });

    if (!metodoPago) {
      res.status(404).json({
        success: false,
        message: 'Método de pago no encontrado'
      });
      return;
    }

    // Soft delete
    await metodoPago.update({ activo: false });

    res.json({
      success: true,
      message: 'Método de pago eliminado'
    });
  } catch (error: any) {
    console.error('Error al eliminar método de pago:', error);
    res.status(500).json({
      success: false,
      message: 'Error al eliminar método de pago',
      error: error?.message
    });
  }
};

/**
 * Obtener configuración de pagos de la empresa (QR, cuentas)
 */
export const getConfiguracionPagos = async (req: Request, res: Response): Promise<void> => {
  try {
    // Configuración de la empresa para pagos
    const configuracion = {
      yape: {
        numero: process.env.YAPE_NUMERO || '999888777',
        nombre: process.env.YAPE_NOMBRE || 'KARDEX S.A.C.',
        qr_url: process.env.YAPE_QR_URL || '/images/qr-yape.png'
      },
      plin: {
        numero: process.env.PLIN_NUMERO || '999888777',
        nombre: process.env.PLIN_NOMBRE || 'KARDEX S.A.C.',
        qr_url: process.env.PLIN_QR_URL || '/images/qr-plin.png'
      },
      cuentas_bancarias: [
        {
          banco: 'BCP',
          tipo: 'Cuenta Corriente',
          numero: '191-2345678-0-12',
          cci: '00219100234567801234',
          titular: 'KARDEX S.A.C.'
        },
        {
          banco: 'Interbank',
          tipo: 'Cuenta Corriente',
          numero: '200-3001234567',
          cci: '00320000301234567812',
          titular: 'KARDEX S.A.C.'
        }
      ]
    };

    res.json({
      success: true,
      data: configuracion
    });
  } catch (error: any) {
    console.error('Error al obtener configuración de pagos:', error);
    res.status(500).json({
      success: false,
      message: 'Error al obtener configuración de pagos'
    });
  }
};

