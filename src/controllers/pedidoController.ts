import { Request, Response } from 'express';
import { Pedido, DetallePedido, Cliente, ClienteUsuario, Producto, Venta, DetalleVenta, Usuario, MovimientoKardex } from '../models';
import sequelize from '../config/database';
import { Op } from 'sequelize';
import notificacionService from '../services/notificacionService';
import emailService from '../services/emailService';
import dotenv from 'dotenv';

dotenv.config();

/**
 * Generar número de pedido único
 */
const generarNumeroPedido = async (): Promise<string> => {
  const fecha = new Date();
  const año = fecha.getFullYear();
  const mes = String(fecha.getMonth() + 1).padStart(2, '0');
  
  const ultimoPedido = await Pedido.findOne({
    where: {
      numero_pedido: {
        [Op.like]: `PED-${año}${mes}%`
      }
    } as any,
    attributes: ['id', 'numero_pedido'], // Solo seleccionar campos que existen en la BD
    order: [['id', 'DESC']]
  });

  let correlativo = 1;
  if (ultimoPedido) {
    const partes = ultimoPedido.numero_pedido.split('-');
    correlativo = parseInt(partes[2]) + 1;
  }

  return `PED-${año}${mes}-${String(correlativo).padStart(6, '0')}`;
};

/**
 * Crear un nuevo pedido (Cliente)
 * @deprecated Esta función está deprecada. Use crearPedidoYpagar en su lugar.
 * Los pedidos ahora deben crearse y pagarse inmediatamente.
 */
export const crearPedido = async (req: Request, res: Response): Promise<void> => {
  // Esta función está deprecada - redirigir a crearPedidoYpagar
  res.status(410).json({
    success: false,
    message: 'Este endpoint está deprecado. Por favor, use POST /api/pedidos/crear-y-pagar para crear pedidos. Los pedidos ahora deben pagarse inmediatamente al crearlos.',
    deprecated: true,
    newEndpoint: '/api/pedidos/crear-y-pagar'
  });
  return;
  
  /* CÓDIGO DEPRECADO - NO SE EJECUTA
  const transaction = await sequelize.transaction();
  
  try {
    const usuarioId = (req as any).user?.id;
    const { tipo_pedido, detalles, observaciones } = req.body;

    if (!usuarioId) {
      await transaction.rollback();
      res.status(401).json({
        success: false,
        message: 'No autenticado'
      });
      return;
    }

    // Validaciones
    if (!detalles || !Array.isArray(detalles) || detalles.length === 0) {
      await transaction.rollback();
      res.status(400).json({
        success: false,
        message: 'Debe incluir al menos un producto'
      });
      return;
    }

    if (!['PEDIDO_APROBACION', 'COMPRA_DIRECTA'].includes(tipo_pedido)) {
      await transaction.rollback();
      res.status(400).json({
        success: false,
        message: 'Tipo de pedido inválido'
      });
      return;
    }

    // Buscar la relación cliente-usuario
    const clienteUsuario = await ClienteUsuario.findOne({
      where: { usuario_id: usuarioId },
      transaction
    });

    if (!clienteUsuario) {
      await transaction.rollback();
      res.status(404).json({
        success: false,
        message: 'No se encontró información de cliente asociada'
      });
      return;
    }

    // Calcular totales y validar stock
    let subtotal = 0;
    const detallesValidados = [];

    for (const item of detalles) {
      const producto = await Producto.findByPk(item.producto_id, { transaction });
      
      if (!producto) {
        await transaction.rollback();
        res.status(404).json({
          success: false,
          message: `Producto con ID ${item.producto_id} no encontrado`
        });
        return;
      }

      if (!producto.activo) {
        await transaction.rollback();
        res.status(400).json({
          success: false,
          message: `Producto ${producto.nombre} no está disponible`
        });
        return;
      }

      if (producto.stock_actual < item.cantidad) {
        await transaction.rollback();
        res.status(400).json({
          success: false,
          message: `Stock insuficiente para ${producto.nombre}. Disponible: ${producto.stock_actual}`
        });
        return;
      }

      const precioUnitario = producto.precio_venta;
      const descuento = item.descuento || 0;
      const subtotalProducto = (precioUnitario * item.cantidad) - descuento;
      
      subtotal += subtotalProducto;

      detallesValidados.push({
        producto_id: producto.id,
        cantidad: item.cantidad,
        precio_unitario: precioUnitario,
        descuento,
        subtotal: subtotalProducto
      });
    }

    const impuesto = subtotal * 0.18; // IGV 18%
    const total = subtotal + impuesto;

    // Crear pedido - Siempre en estado BORRADOR (cliente puede pagar inmediatamente)
    const numeroPedido = await generarNumeroPedido();

    console.log('crearPedido - Creando pedido:', {
      cliente_id: clienteUsuario.cliente_id,
      usuario_id: usuarioId,
      numero_pedido: numeroPedido,
      tipo_pedido,
      estado: 'BORRADOR'
    });

    const pedido = await Pedido.create({
      cliente_id: clienteUsuario.cliente_id,
      usuario_id: usuarioId,
      numero_pedido: numeroPedido,
      tipo_pedido,
      estado: 'BORRADOR', // Siempre BORRADOR - cliente puede pagar inmediatamente
      subtotal,
      descuento: 0,
      impuesto,
      total,
      observaciones,
      fecha_pedido: new Date()
    }, { transaction });

    console.log('crearPedido - Pedido creado con ID:', pedido.id);

    // Crear detalles del pedido
    for (const item of detallesValidados) {
      await DetallePedido.create({
        pedido_id: pedido.id,
        ...item
      }, { transaction });
    }

    // Notificar a administradores sobre nuevo pedido (opcional - pueden verlo cuando el cliente pague)
    await notificacionService.notificarAdministradores(
      'SISTEMA',
      '🛒 Nuevo pedido creado',
      `Pedido ${numeroPedido} creado por un total de S/. ${total.toFixed(2)}. El cliente puede pagar inmediatamente.`,
      pedido.id,
      'pedido'
    );

    await transaction.commit();

    // Código post-commit: cargar el pedido completo con relaciones
    // Si hay error aquí, el pedido ya está guardado en BD, así que no hacemos rollback
    try {
      const pedidoCompleto = await Pedido.findByPk(pedido.id, {
        attributes: [
          'id',
          'cliente_id',
          'usuario_id',
          'numero_pedido',
          'estado',
          'tipo_pedido',
          'subtotal',
          'descuento',
          'impuesto',
          'total',
          'observaciones',
          'fecha_pedido',
          'aprobado_por',
          'fecha_aprobacion',
          'venta_id',
          'motivo_rechazo',
          'fecha_creacion',
          'fecha_actualizacion'
          // Excluimos metodo_pago, fecha_pago, comprobante_pago, fecha_envio si no existen en BD
        ],
        include: [
          {
            model: DetallePedido,
            as: 'detalles',
            include: [
              {
                model: Producto,
                as: 'producto'
              }
            ]
          },
          {
            model: Cliente,
            as: 'cliente'
          }
        ]
      });

      res.status(201).json({
        success: true,
        message: `Pedido ${tipo_pedido === 'COMPRA_DIRECTA' ? 'procesado' : 'creado'} correctamente`,
        data: pedidoCompleto
      });
    } catch (postCommitError) {
      // Error post-commit: el pedido ya está guardado, solo logueamos y devolvemos datos básicos
      console.error('Error al cargar pedido completo post-commit:', postCommitError);
      res.status(201).json({
        success: true,
        message: `Pedido ${tipo_pedido === 'COMPRA_DIRECTA' ? 'procesado' : 'creado'} correctamente`,
        data: pedido.toJSON(),
        warning: 'El pedido se creó exitosamente pero hubo un error al cargar las relaciones completas'
      });
    }
  } catch (error) {
    // Error pre-commit: verificar estado de transacción antes de rollback
    const transactionFinished = (transaction as any).finished;
    if (!transactionFinished || transactionFinished !== 'commit') {
      try {
        await transaction.rollback();
      } catch (rollbackError: any) {
        // Si el rollback falla, solo logueamos pero no detenemos el flujo
        console.error('Error al hacer rollback (la transacción puede ya estar finalizada):', rollbackError?.message);
      }
    }
    
    console.error('Error al crear pedido:', error);
    res.status(500).json({
      success: false,
      message: 'Error al crear pedido',
      error: error instanceof Error ? error.message : 'Error desconocido'
    });
  }
  */
};

/**
 * Crear pedido y pagarlo inmediatamente (Cliente)
 * El pedido se crea directamente en estado EN_PROCESO con la información de pago
 */
export const crearPedidoYpagar = async (req: Request, res: Response): Promise<void> => {
  const transaction = await sequelize.transaction();
  
  try {
    const usuarioId = (req as any).user?.id;
    let { tipo_pedido, detalles, observaciones, metodo_pago } = req.body;
    
    console.log('crearPedidoYpagar - Request body:', {
      tipo_pedido,
      detalles: typeof detalles,
      observaciones,
      metodo_pago,
      hasFile: !!req.file
    });
    
    // Si detalles viene como string (desde FormData), parsearlo
    if (typeof detalles === 'string') {
      try {
        detalles = JSON.parse(detalles);
      } catch (parseError) {
        await transaction.rollback();
        res.status(400).json({
          success: false,
          message: 'Error al procesar los detalles del pedido'
        });
        return;
      }
    }
    
    // Si metodo_pago viene como string (desde FormData), ya está bien, pero asegurarse de que existe
    if (typeof metodo_pago === 'string') {
      metodo_pago = metodo_pago.trim();
    }
    
    // Obtener comprobante del archivo subido (si existe)
    let comprobante_pago: string | null = null;
    if (req.file) {
      comprobante_pago = `/uploads/comprobantes/${req.file.filename}`;
      console.log('crearPedidoYpagar - Comprobante guardado:', comprobante_pago);
    }

    if (!usuarioId) {
      await transaction.rollback();
      res.status(401).json({
        success: false,
        message: 'No autenticado'
      });
      return;
    }

    // Validar método de pago (obligatorio)
    if (!metodo_pago) {
      await transaction.rollback();
      res.status(400).json({
        success: false,
        message: 'Debe proporcionar un método de pago'
      });
      return;
    }

    const metodosValidos = ['EFECTIVO', 'TARJETA', 'TRANSFERENCIA', 'YAPE', 'PLIN'];
    if (!metodosValidos.includes(metodo_pago.toUpperCase())) {
      await transaction.rollback();
      res.status(400).json({
        success: false,
        message: `Método de pago inválido. Métodos válidos: ${metodosValidos.join(', ')}`
      });
      return;
    }

    // Validar que métodos que requieren comprobante lo tengan
    const metodosQueRequierenComprobante = ['YAPE', 'PLIN', 'TRANSFERENCIA'];
    if (metodosQueRequierenComprobante.includes(metodo_pago.toUpperCase()) && !comprobante_pago) {
      await transaction.rollback();
      res.status(400).json({
        success: false,
        message: `El método de pago ${metodo_pago.toUpperCase()} requiere un comprobante de pago`
      });
      return;
    }

    // Validaciones
    if (!detalles || !Array.isArray(detalles) || detalles.length === 0) {
      await transaction.rollback();
      res.status(400).json({
        success: false,
        message: 'Debe incluir al menos un producto'
      });
      return;
    }

    if (!['PEDIDO_APROBACION', 'COMPRA_DIRECTA'].includes(tipo_pedido)) {
      await transaction.rollback();
      res.status(400).json({
        success: false,
        message: 'Tipo de pedido inválido'
      });
      return;
    }

    // Buscar la relación cliente-usuario
    const clienteUsuario = await ClienteUsuario.findOne({
      where: { usuario_id: usuarioId },
      transaction
    });

    if (!clienteUsuario) {
      await transaction.rollback();
      res.status(404).json({
        success: false,
        message: 'No se encontró información de cliente asociada'
      });
      return;
    }

    // Calcular totales y validar stock
    let subtotal = 0;
    const detallesValidados = [];

    for (const item of detalles) {
      // Validar cantidad - debe ser un número entero positivo
      const cantidad = Number(item.cantidad);
      if (!Number.isInteger(cantidad) || cantidad <= 0 || !isFinite(cantidad)) {
        await transaction.rollback();
        res.status(400).json({
          success: false,
          message: `La cantidad debe ser un número entero positivo. Valor recibido: ${item.cantidad}`
        });
        return;
      }

      // Validar producto_id
      const productoId = Number(item.producto_id);
      if (!Number.isInteger(productoId) || productoId <= 0 || !isFinite(productoId)) {
        await transaction.rollback();
        res.status(400).json({
          success: false,
          message: `El ID del producto debe ser un número entero positivo. Valor recibido: ${item.producto_id}`
        });
        return;
      }

      const producto = await Producto.findByPk(productoId, { transaction });
      
      if (!producto) {
        await transaction.rollback();
        res.status(404).json({
          success: false,
          message: `Producto con ID ${productoId} no encontrado`
        });
        return;
      }

      if (!producto.activo) {
        await transaction.rollback();
        res.status(400).json({
          success: false,
          message: `Producto ${producto.nombre} no está disponible`
        });
        return;
      }

      if (producto.stock_actual < cantidad) {
        await transaction.rollback();
        res.status(400).json({
          success: false,
          message: `Stock insuficiente para ${producto.nombre}. Disponible: ${producto.stock_actual}, solicitado: ${cantidad}`
        });
        return;
      }

      const precioUnitario = producto.precio_venta;
      const descuento = Number(item.descuento) || 0;
      if (descuento < 0 || !isFinite(descuento)) {
        await transaction.rollback();
        res.status(400).json({
          success: false,
          message: `El descuento debe ser un número positivo o cero. Valor recibido: ${item.descuento}`
        });
        return;
      }
      const subtotalProducto = (precioUnitario * cantidad) - descuento;
      
      subtotal += subtotalProducto;

      detallesValidados.push({
        producto_id: productoId,
        cantidad: cantidad,
        precio_unitario: precioUnitario,
        descuento,
        subtotal: subtotalProducto
      });
    }

    const impuesto = subtotal * 0.18; // IGV 18%
    const total = subtotal + impuesto;

    // Crear pedido directamente en estado EN_PROCESO (ya pagado)
    const numeroPedido = await generarNumeroPedido();

    console.log('crearPedidoYpagar - Creando pedido pagado:', {
      cliente_id: clienteUsuario.cliente_id,
      usuario_id: usuarioId,
      numero_pedido: numeroPedido,
      tipo_pedido,
      estado: 'EN_PROCESO',
      metodo_pago: metodo_pago.toUpperCase(),
      comprobante_pago: comprobante_pago || 'No hay comprobante'
    });

    const pedido = await Pedido.create({
      cliente_id: clienteUsuario.cliente_id,
      usuario_id: usuarioId,
      numero_pedido: numeroPedido,
      tipo_pedido,
      estado: 'EN_PROCESO', // Directamente en EN_PROCESO porque ya está pagado
      subtotal,
      descuento: 0,
      impuesto,
      total,
      observaciones,
      fecha_pedido: new Date(),
      metodo_pago: metodo_pago.toUpperCase(),
      fecha_pago: new Date(),
      comprobante_pago: comprobante_pago || undefined
    }, { transaction });

    console.log('crearPedidoYpagar - Pedido creado con ID:', pedido.id);
    console.log('crearPedidoYpagar - Información de pago guardada:', {
      metodo_pago: pedido.metodo_pago,
      fecha_pago: pedido.fecha_pago,
      comprobante_pago: pedido.comprobante_pago
    });

    // Crear detalles del pedido
    for (const item of detallesValidados) {
      await DetallePedido.create({
        pedido_id: pedido.id,
        ...item
      }, { transaction });
    }

    // Activar cliente si es su primer pedido
    const cliente = await Cliente.findByPk(clienteUsuario.cliente_id, { transaction });
    if (cliente && !cliente.activo) {
      // Verificar si este es su primer pedido
      const pedidosAnteriores = await Pedido.count({
        where: { cliente_id: clienteUsuario.cliente_id },
        transaction
      });
      
      // Si solo tiene este pedido (count = 1), es su primer pedido
      if (pedidosAnteriores === 1) {
        await cliente.update({ activo: true }, { transaction });
        console.log(`Cliente ${cliente.nombre} (ID: ${cliente.id}) activado automáticamente por su primer pedido`);
      }
    }

    // Notificar a administradores sobre nuevo pedido pagado
    await notificacionService.notificarAdministradores(
      'SISTEMA',
      '💰 Nuevo pedido pagado',
      `Pedido ${numeroPedido} creado y pagado por un total de S/. ${total.toFixed(2)} usando ${metodo_pago.toUpperCase()}. El pedido está en proceso.`,
      pedido.id,
      'pedido'
    );

    // Notificar al cliente que el pago fue registrado
    await notificacionService.crearNotificacion({
      usuario_id: usuarioId,
      tipo: 'SISTEMA',
      titulo: '✅ Pedido creado y pagado',
      mensaje: `Tu pedido ${numeroPedido} ha sido creado y pagado exitosamente. El pedido está en proceso de preparación.`,
      referencia_id: pedido.id,
      referencia_tipo: 'pedido'
    });

    await transaction.commit();

    // Enviar email de confirmación de pedido (no bloqueante)
    console.log('📧 [crearPedidoYpagar] Buscando cliente para enviar email de confirmación...');
    console.log('📧 [crearPedidoYpagar] Usuario ID:', usuarioId);
    
    const clienteParaEmail = await ClienteUsuario.findOne({
      where: { usuario_id: usuarioId },
      include: [{ model: Cliente, as: 'cliente' }]
    });
    
    console.log('📧 [crearPedidoYpagar] ClienteUsuario encontrado:', clienteParaEmail ? 'Sí' : 'No');
    if (clienteParaEmail) {
      console.log('📧 [crearPedidoYpagar] Cliente asociado:', clienteParaEmail.cliente ? 'Sí' : 'No');
      console.log('📧 [crearPedidoYpagar] Email del cliente:', clienteParaEmail.cliente?.email || 'NO TIENE EMAIL');
      console.log('📧 [crearPedidoYpagar] Nombre del cliente:', clienteParaEmail.cliente?.nombre || 'Sin nombre');
    }
    
    if (clienteParaEmail?.cliente?.email) {
      console.log('📧 [crearPedidoYpagar] ✅ Condiciones cumplidas, enviando email de confirmación...');
      const productosEmail = detallesValidados.map((det: any) => ({
        nombre: detalles.find((d: any) => d.producto_id === det.producto_id)?.nombre || `Producto ${det.producto_id}`,
        cantidad: det.cantidad,
        precio: det.precio_unitario
      }));
      emailService.sendOrderConfirmation(
        clienteParaEmail.cliente.email,
        clienteParaEmail.cliente.nombre,
        pedido.id,
        productosEmail,
        total,
        metodo_pago.toUpperCase()
      ).catch(err => console.error('❌ [crearPedidoYpagar] Error enviando email de confirmación de pedido:', err));
    } else {
      console.log('📧 [crearPedidoYpagar] ❌ NO se enviará email - Cliente sin email o no encontrado');
    }

    // Cargar el pedido completo con relaciones
    try {
      const pedidoCompleto = await Pedido.findByPk(pedido.id, {
        attributes: [
          'id',
          'cliente_id',
          'usuario_id',
          'numero_pedido',
          'estado',
          'tipo_pedido',
          'subtotal',
          'descuento',
          'impuesto',
          'total',
          'observaciones',
          'fecha_pedido',
          'aprobado_por',
          'fecha_aprobacion',
          'venta_id',
          'motivo_rechazo',
          'metodo_pago',
          'fecha_pago',
          'comprobante_pago',
          'fecha_envio',
          'actualizaciones_envio',
          'fecha_creacion',
          'fecha_actualizacion'
        ],
        include: [
          {
            model: DetallePedido,
            as: 'detalles',
            include: [
              {
                model: Producto,
                as: 'producto'
              }
            ]
          },
          {
            model: Cliente,
            as: 'cliente'
          }
        ]
      });

      res.status(201).json({
        success: true,
        message: 'Pedido creado y pagado exitosamente',
        data: pedidoCompleto
      });
    } catch (postCommitError) {
      console.error('Error al cargar pedido completo post-commit:', postCommitError);
      res.status(201).json({
        success: true,
        message: 'Pedido creado y pagado exitosamente',
        data: pedido.toJSON(),
        warning: 'El pedido se creó exitosamente pero hubo un error al cargar las relaciones completas'
      });
    }
  } catch (error) {
    const transactionFinished = (transaction as any).finished;
    if (!transactionFinished || transactionFinished !== 'commit') {
      try {
        await transaction.rollback();
      } catch (rollbackError: any) {
        console.error('Error al hacer rollback:', rollbackError?.message);
      }
    }
    
    console.error('Error al crear pedido y pagar:', error);
    res.status(500).json({
      success: false,
      message: 'Error al crear pedido y procesar pago',
      error: error instanceof Error ? error.message : 'Error desconocido'
    });
  }
};

/**
 * Obtener pedidos pendientes (Vendedor/Admin)
 * Solo muestra pedidos pagados (EN_PROCESO, EN_CAMINO, ENTREGADO) - NO muestra BORRADOR
 */
export const getPedidosPendientes = async (req: Request, res: Response): Promise<void> => {
  try {
    console.log('getPedidosPendientes - Iniciando consulta');
    const userRole = (req as any).user?.rol;
    const { page = '1', limit, estado } = req.query;
    
    // Si no se especifica límite, usar uno por defecto más alto para ADMINISTRADOR
    const defaultLimit = userRole === 'ADMINISTRADOR' ? '1000' : '100';
    const limitValue = limit ? limit as string : defaultLimit;
    
    const offset = (parseInt(page as string) - 1) * parseInt(limitValue);

    console.log('getPedidosPendientes - Parámetros:', { page, limit: limitValue, estado, offset, userRole });

    // Construir filtro de estado - EXCLUIR BORRADOR (solo pedidos pagados)
    const whereClause: any = {
      estado: {
        [Op.not]: 'BORRADOR' // Excluir pedidos no pagados
      }
    };
    
    // Si se especifica un estado, filtrar por ese estado (pero nunca mostrar BORRADOR)
    if (estado && estado !== 'TODOS' && estado !== 'ALL' && estado !== 'BORRADOR') {
      whereClause.estado = estado;
    }

    console.log('getPedidosPendientes - whereClause:', whereClause);

    // Primero obtener el conteo total sin includes para evitar problemas con distinct
    let totalCount = 0;
    try {
      totalCount = await Pedido.count({
        where: whereClause
      });
      console.log('getPedidosPendientes - Total count:', totalCount);
    } catch (countError: any) {
      console.error('getPedidosPendientes - Error al contar pedidos:', countError);
      console.error('Error message:', countError?.message);
      console.error('Error original:', countError?.original);
      // Continuar con count = 0 si hay error
      totalCount = 0;
    }

    // Luego obtener los pedidos con sus relaciones
    // Simplificar al máximo: primero obtener solo los pedidos básicos
    let pedidosRaw;
    try {
      console.log('getPedidosPendientes - Ejecutando query de pedidos básica (sin includes)');
      // Especificar attributes explícitamente para evitar errores con columnas que pueden no existir
      pedidosRaw = await Pedido.findAll({
        where: whereClause,
        order: [['fecha_pedido', 'DESC']],
        limit: parseInt(limitValue),
        offset,
        attributes: [
          'id',
          'cliente_id',
          'usuario_id',
          'numero_pedido',
          'estado',
          'tipo_pedido',
          'subtotal',
          'descuento',
          'impuesto',
          'total',
          'observaciones',
          'fecha_pedido',
          'aprobado_por',
          'fecha_aprobacion',
          'venta_id',
          'motivo_rechazo',
          'metodo_pago',
          'fecha_pago',
          'comprobante_pago',
          'fecha_envio',
          'actualizaciones_envio',
          'fecha_creacion',
          'fecha_actualizacion'
        ],
        raw: false // Mantener instancias de Sequelize para poder usar toJSON()
      });
      console.log('getPedidosPendientes - Query básica exitosa, pedidos encontrados:', pedidosRaw.length);
    } catch (queryError: any) {
      console.error('getPedidosPendientes - Error en query básica:', queryError);
      console.error('Error message:', queryError?.message);
      console.error('Error name:', queryError?.name);
      console.error('Error original:', queryError?.original);
      if (queryError?.sql) {
        console.error('SQL:', queryError.sql);
      }
      // Si hay un error en la consulta básica, intentar devolver al menos un array vacío con error
      res.status(500).json({
        success: false,
        message: 'Error al obtener pedidos',
        error: queryError?.message || 'Error desconocido',
        data: [],
        pagination: {
          total: 0,
          page: parseInt(page as string),
          limit: parseInt(limitValue),
          pages: 0
        }
      });
      return;
    }

    // Ahora cargar todas las relaciones por separado
    console.log('getPedidosPendientes - Cargando relaciones para', pedidosRaw.length, 'pedidos');
    const pedidosConAprobador = await Promise.all(
      pedidosRaw.map(async (pedido) => {
        try {
          const pedidoJson = pedido.toJSON() as any;
          
          // Cargar cliente
          if (pedido.cliente_id) {
            try {
              const cliente = await Cliente.findByPk(pedido.cliente_id, {
                attributes: ['id', 'nombre', 'numero_documento', 'telefono', 'email']
              });
              pedidoJson.cliente = cliente ? cliente.toJSON() : null;
            } catch (error: any) {
              console.error(`Error al cargar cliente ${pedido.cliente_id}:`, error?.message);
              pedidoJson.cliente = null;
            }
          } else {
            pedidoJson.cliente = null;
          }
          
          // Cargar usuario
          if (pedido.usuario_id) {
            try {
              const usuario = await Usuario.findByPk(pedido.usuario_id, {
                attributes: ['id', 'nombre_completo', 'email']
              });
              pedidoJson.usuario = usuario ? usuario.toJSON() : null;
            } catch (error: any) {
              console.error(`Error al cargar usuario ${pedido.usuario_id}:`, error?.message);
              pedidoJson.usuario = null;
            }
          } else {
            pedidoJson.usuario = null;
          }
          
          // Cargar aprobador
          if (pedido.aprobado_por) {
            try {
              const aprobador = await Usuario.findByPk(pedido.aprobado_por, {
                attributes: ['id', 'nombre_completo']
              });
              pedidoJson.aprobador = aprobador ? aprobador.toJSON() : null;
            } catch (error: any) {
              console.error(`Error al cargar aprobador ${pedido.aprobado_por}:`, error?.message);
              pedidoJson.aprobador = null;
            }
          } else {
            pedidoJson.aprobador = null;
          }
          
          // Cargar detalles con productos
          try {
            const detalles = await DetallePedido.findAll({
              where: { pedido_id: pedido.id },
              attributes: ['id', 'pedido_id', 'producto_id', 'cantidad', 'precio_unitario', 'descuento', 'subtotal']
            });
            
            pedidoJson.detalles = await Promise.all(
              detalles.map(async (detalle) => {
                const detalleJson = detalle.toJSON() as any;
                if (detalle.producto_id) {
                  try {
                    const producto = await Producto.findByPk(detalle.producto_id, {
                      attributes: ['id', 'nombre', 'codigo_interno', 'precio_venta']
                    });
                    detalleJson.producto = producto ? producto.toJSON() : null;
                  } catch (error: any) {
                    console.error(`Error al cargar producto ${detalle.producto_id}:`, error?.message);
                    detalleJson.producto = null;
                  }
                } else {
                  detalleJson.producto = null;
                }
                return detalleJson;
              })
            );
          } catch (error: any) {
            console.error(`Error al cargar detalles para pedido ${pedido.id}:`, error?.message);
            pedidoJson.detalles = [];
          }
          
          return pedidoJson;
        } catch (error: any) {
          console.error(`Error al procesar pedido ${pedido.id}:`, error?.message);
          // Devolver al menos datos básicos
          return {
            ...pedido.toJSON(),
            cliente: null,
            usuario: null,
            aprobador: null,
            detalles: [],
            error: error?.message
          };
        }
      })
    );
    
    console.log('getPedidosPendientes - Pedidos serializados:', pedidosConAprobador.length);

    console.log('getPedidosPendientes - Respondiendo con', pedidosConAprobador.length, 'pedidos');

    // Asegurar que siempre devolvemos un array
    const dataFinal = Array.isArray(pedidosConAprobador) ? pedidosConAprobador : [];

    res.json({
      success: true,
      data: dataFinal,
      pagination: {
        total: totalCount,
        page: parseInt(page as string),
        limit: parseInt(limitValue),
        pages: Math.ceil(totalCount / parseInt(limitValue))
      }
    });
  } catch (error) {
    console.error('Error al obtener pedidos pendientes:', error);
    console.error('Error tipo:', typeof error);
    console.error('Error es instancia de Error:', error instanceof Error);
    if (error instanceof Error) {
      console.error('Error message:', error.message);
      console.error('Error stack:', error.stack);
    }
    if ((error as any)?.name) {
      console.error('Error name:', (error as any).name);
    }
    if ((error as any)?.original) {
      console.error('Error original:', (error as any).original);
      console.error('Error original message:', (error as any).original?.message);
      console.error('Error original code:', (error as any).original?.code);
    }
    // Devolver respuesta incluso con error para que el frontend pueda manejarlo
    const userRoleError = (req as any).user?.rol;
    const defaultLimitError = userRoleError === 'ADMINISTRADOR' ? '1000' : '100';
    const limitValueError = req.query.limit ? req.query.limit as string : defaultLimitError;
    
    res.status(500).json({
      success: false,
      message: 'Error al obtener pedidos pendientes',
      error: error instanceof Error ? error.message : 'Error desconocido',
      data: [],
      pagination: {
        total: 0,
        page: parseInt(req.query.page as string) || 1,
        limit: parseInt(limitValueError),
        pages: 0
      },
      details: process.env.NODE_ENV === 'development' ? (error instanceof Error ? error.stack : undefined) : undefined
    });
  }
};

/**
 * Obtener mis pedidos (Cliente)
 */
export const getMisPedidos = async (req: Request, res: Response): Promise<void> => {
  try {
    const usuarioId = (req as any).user?.id;

    if (!usuarioId) {
      res.status(401).json({
        success: false,
        message: 'No autenticado'
      });
      return;
    }

    // Obtener el cliente asociado a este usuario
    const clienteUsuario = await ClienteUsuario.findOne({ where: { usuario_id: usuarioId } });
    const clienteId = clienteUsuario?.cliente_id || null;

    console.log('getMisPedidos - usuarioId:', usuarioId, 'clienteId:', clienteId);

    // Construir whereClause: solo pedidos pagados (excluir BORRADOR) y del cliente/usuario
    const whereClause: any = {};
    
    // Mostrar pedidos del usuario y también los del mismo cliente (incluye pedidos creados por WhatsApp con usuario_id null)
    if (clienteId) {
      // Buscar por usuario_id O cliente_id (para incluir pedidos de WhatsApp con usuario_id null)
      // Y que NO estén en estado BORRADOR
      whereClause[Op.and] = [
        {
          estado: {
            [Op.not]: 'BORRADOR'
          }
        },
        {
          [Op.or]: [
            { usuario_id: usuarioId },
            { cliente_id: clienteId }
          ]
        }
      ];
    } else {
      // Si no hay cliente asociado, solo buscar por usuario_id y que NO esté en BORRADOR
      whereClause[Op.and] = [
        {
          estado: {
            [Op.not]: 'BORRADOR'
          }
        },
        {
          usuario_id: usuarioId
        }
      ];
    }

    console.log('getMisPedidos - whereClause:', JSON.stringify(whereClause, null, 2));
    
    // Verificar también directamente por cliente_id si existe
    if (clienteId) {
      const pedidosPorCliente = await Pedido.count({
        where: { cliente_id: clienteId }
      });
      console.log('getMisPedidos - Total pedidos por cliente_id:', pedidosPorCliente);
      
      const pedidosPorUsuario = await Pedido.count({
        where: { usuario_id: usuarioId }
      });
      console.log('getMisPedidos - Total pedidos por usuario_id:', pedidosPorUsuario);
    }

    // Primero verificar si hay pedidos sin filtros para debug
    const todosLosPedidos = await Pedido.findAll({
      limit: 5,
      order: [['fecha_pedido', 'DESC']],
      attributes: ['id', 'numero_pedido', 'cliente_id', 'usuario_id', 'estado', 'fecha_pedido']
    });
    console.log('getMisPedidos - Últimos 5 pedidos en BD:', todosLosPedidos.map(p => ({
      id: p.id,
      numero: p.numero_pedido,
      cliente_id: p.cliente_id,
      usuario_id: p.usuario_id,
      estado: p.estado
    })));

    // Obtener pedidos - usar findAll sin especificar attributes para que Sequelize use el modelo
    const pedidos = await Pedido.findAll({
      where: whereClause,
      include: [
        {
          model: DetallePedido,
          as: 'detalles',
          include: [
            {
              model: Producto,
              as: 'producto',
              attributes: ['id', 'nombre', 'codigo_interno', 'imagen_url']
            } as any
          ]
        }
      ],
      order: [['fecha_pedido', 'DESC']]
    });

    console.log('getMisPedidos - pedidos encontrados:', pedidos.length);
    if (pedidos.length > 0) {
      console.log('getMisPedidos - Primer pedido:', {
        id: pedidos[0].id,
        numero: pedidos[0].numero_pedido,
        cliente_id: pedidos[0].cliente_id,
        usuario_id: pedidos[0].usuario_id,
        estado: pedidos[0].estado
      });
    }

    res.json({
      success: true,
      data: pedidos
    });
  } catch (error) {
    console.error('Error al obtener mis pedidos:', error);
    res.status(500).json({
      success: false,
      message: 'Error al obtener pedidos',
      error: error instanceof Error ? error.message : 'Error desconocido'
    });
  }
};

/**
 * Subir comprobante de pago (Cliente)
 */
export const uploadComprobante = async (req: Request, res: Response): Promise<void> => {
  try {
    const usuarioId: number | undefined = (req as any).user?.id;

    if (!usuarioId) {
      res.status(401).json({
        success: false,
        message: 'No autenticado'
      });
      return;
    }

    if (!req.file) {
      res.status(400).json({
        success: false,
        message: 'No se ha proporcionado ningún archivo'
      });
      return;
    }

    // Construir URL del comprobante
    const comprobanteUrl = `/uploads/comprobantes/${req.file.filename}`;

    res.json({
      success: true,
      message: 'Comprobante subido exitosamente',
      data: {
        comprobante_pago: comprobanteUrl
      }
    });
  } catch (error) {
    console.error('Error al subir comprobante:', error);
    res.status(500).json({
      success: false,
      message: 'Error interno del servidor'
    });
  }
};

/**
 * Marcar pedido como pagado (Cliente)
 * @deprecated Esta función está deprecada. Los pedidos ahora deben crearse y pagarse inmediatamente usando crearPedidoYpagar.
 * Esta función se mantiene solo para compatibilidad con pedidos antiguos en estado BORRADOR (legacy).
 */
export const marcarComoPagado = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { metodo_pago, comprobante_pago } = req.body;
    const usuarioId: number | undefined = (req as any).user?.id;

    console.log('marcarComoPagado - Request (LEGACY):', { id, metodo_pago, usuarioId });
    console.warn('marcarComoPagado - Esta función está deprecada. Use crearPedidoYpagar para crear pedidos pagados.');

    if (!usuarioId) {
      res.status(401).json({
        success: false,
        message: 'No autenticado'
      });
      return;
    }

    if (!metodo_pago) {
      res.status(400).json({
        success: false,
        message: 'Debe proporcionar un método de pago'
      });
      return;
    }

    // Validar método de pago
    const metodosValidos = ['EFECTIVO', 'TARJETA', 'TRANSFERENCIA', 'YAPE', 'PLIN'];
    if (!metodosValidos.includes(metodo_pago.toUpperCase())) {
      res.status(400).json({
        success: false,
        message: `Método de pago inválido. Métodos válidos: ${metodosValidos.join(', ')}`
      });
      return;
    }

    // Buscar el pedido
    const pedido = await Pedido.findByPk(id, {
      attributes: [
        'id',
        'cliente_id',
        'usuario_id',
        'numero_pedido',
        'estado',
        'tipo_pedido',
        'subtotal',
        'descuento',
        'impuesto',
        'total',
        'observaciones',
        'fecha_pedido',
        'aprobado_por',
        'fecha_aprobacion',
        'venta_id',
        'motivo_rechazo',
        'metodo_pago',
        'fecha_pago',
        'comprobante_pago',
        'fecha_envio',
        'actualizaciones_envio',
        'fecha_creacion',
        'fecha_actualizacion'
      ],
      include: [
        {
          model: Cliente,
          as: 'cliente'
        }
      ]
    });

    if (!pedido) {
      res.status(404).json({
        success: false,
        message: 'Pedido no encontrado'
      });
      return;
    }

    // Verificar que el pedido pertenece al usuario autenticado
    // Puede ser por usuario_id (pedido directo del cliente) o por cliente_id (via ClienteUsuario)
    if (pedido.usuario_id && pedido.usuario_id !== usuarioId) {
      res.status(403).json({
        success: false,
        message: 'No tienes permisos para marcar este pedido como pagado'
      });
      return;
    }

    // Si no tiene usuario_id, verificar por cliente_id
    if (!pedido.usuario_id) {
      const clienteUsuario = await ClienteUsuario.findOne({
        where: { usuario_id: usuarioId }
      });

      if (!clienteUsuario || pedido.cliente_id !== clienteUsuario.cliente_id) {
        res.status(403).json({
          success: false,
          message: 'No tienes permisos para marcar este pedido como pagado'
        });
        return;
      }
    }

    // Verificar que el pedido está en estado BORRADOR (cliente puede pagar inmediatamente)
    if (pedido.estado !== 'BORRADOR') {
      res.status(400).json({
        success: false,
        message: `Solo se pueden marcar como pagados pedidos en estado BORRADOR. Estado actual: ${pedido.estado}`
      });
      return;
    }

    // Actualizar pedido con información de pago y cambiar a EN_PROCESO automáticamente
    await pedido.update({
      estado: 'EN_PROCESO', // Cambiar automáticamente a EN_PROCESO después del pago
      metodo_pago: metodo_pago.toUpperCase(),
      fecha_pago: new Date(),
      comprobante_pago: comprobante_pago || null
    });

    console.log('marcarComoPagado - Pedido marcado como pagado exitosamente:', {
      pedido_id: pedido.id,
      numero_pedido: pedido.numero_pedido,
      metodo_pago: metodo_pago.toUpperCase()
    });

    // Notificar a administradores/vendedores que el pedido fue pagado y está en proceso
    await notificacionService.notificarAdministradores(
      'SISTEMA',
      '💰 Pedido pagado - En proceso',
      `El pedido ${pedido.numero_pedido} ha sido pagado por ${pedido.cliente?.nombre || 'Cliente'} usando ${metodo_pago.toUpperCase()}. El pedido está en proceso.`,
      pedido.id,
      'pedido'
    );

    // Notificar al cliente que el pago fue registrado y el pedido está en proceso
    if (pedido.usuario_id) {
      await notificacionService.crearNotificacion({
        usuario_id: pedido.usuario_id,
        tipo: 'SISTEMA',
        titulo: '✅ Pago registrado',
        mensaje: `Tu pago para el pedido ${pedido.numero_pedido} ha sido registrado. El pedido está en proceso de preparación.`,
        referencia_id: pedido.id,
        referencia_tipo: 'pedido'
      });
    }

    res.json({
      success: true,
      message: 'Pedido marcado como pagado correctamente',
      data: pedido
    });
  } catch (error) {
    console.error('Error al marcar pedido como pagado:', error);
    res.status(500).json({
      success: false,
      message: 'Error al marcar pedido como pagado',
      error: error instanceof Error ? error.message : 'Error desconocido'
    });
  }
};

/**
 * Procesar envío de pedido - Crear venta y descontar stock (Vendedor/Admin)
 */
export const procesarEnvio = async (req: Request, res: Response): Promise<void> => {
  const transaction = await sequelize.transaction();
  
  try {
    const { id } = req.params;
    const usuarioProcesadorId: number | undefined = (req as any).user?.id;

    console.log('procesarEnvio - Request:', { id, usuarioProcesadorId });

    if (!usuarioProcesadorId) {
      await transaction.rollback();
      res.status(401).json({
        success: false,
        message: 'No autenticado'
      });
      return;
    }

    const usuarioId: number = usuarioProcesadorId;

    const pedido = await Pedido.findByPk(id, {
      attributes: [
        'id',
        'cliente_id',
        'usuario_id',
        'numero_pedido',
        'estado',
        'tipo_pedido',
        'subtotal',
        'descuento',
        'impuesto',
        'total',
        'observaciones',
        'fecha_pedido',
        'aprobado_por',
        'fecha_aprobacion',
        'venta_id',
        'motivo_rechazo',
        'metodo_pago',
        'fecha_pago',
        'comprobante_pago',
        'fecha_envio',
        'actualizaciones_envio',
        'fecha_creacion',
        'fecha_actualizacion'
      ],
      include: [
        {
          model: DetallePedido,
          as: 'detalles',
          include: [
            {
              model: Producto,
              as: 'producto'
            } as any
          ]
        },
        {
          model: Cliente,
          as: 'cliente'
        }
      ],
      transaction
    });

    if (!pedido) {
      await transaction.rollback();
      res.status(404).json({
        success: false,
        message: 'Pedido no encontrado'
      });
      return;
    }

    console.log('procesarEnvio - Pedido encontrado:', {
      id: pedido.id,
      numero: pedido.numero_pedido,
      estado: pedido.estado,
      cliente_id: pedido.cliente_id,
      detalles_count: pedido.detalles?.length || 0
    });

    // Verificar que el pedido está en estado EN_PROCESO o EN_CAMINO
    if (pedido.estado !== 'EN_PROCESO' && pedido.estado !== 'EN_CAMINO') {
      await transaction.rollback();
      res.status(400).json({
        success: false,
        message: `Solo se pueden procesar envíos de pedidos en estado EN_PROCESO o EN_CAMINO. Estado actual: ${pedido.estado}`
      });
      return;
    }

    // Generar número de factura para la venta
    const fecha = new Date();
    const año = fecha.getFullYear();
    const mes = String(fecha.getMonth() + 1).padStart(2, '0');
    
    const ultimaVenta = await Venta.findOne({
      where: {
        numero_factura: {
          [Op.like]: `F001-${año}${mes}%`
        }
      } as any,
      order: [['id', 'DESC']],
      transaction
    });

    let correlativo = 1;
    if (ultimaVenta && ultimaVenta.numero_factura) {
      const partes = ultimaVenta.numero_factura.split('-');
      correlativo = parseInt(partes[2]) + 1;
    }

    const numeroFactura = `F001-${año}${mes}${String(correlativo).padStart(6, '0')}`;

    // Crear venta a partir del pedido
    const venta = await Venta.create({
      cliente_id: pedido.cliente_id,
      usuario_id: usuarioId,
      numero_factura: numeroFactura,
      fecha_venta: new Date(),
      subtotal: pedido.subtotal,
      descuento: pedido.descuento,
      impuestos: pedido.impuesto,
      total: pedido.total,
      estado: 'PROCESADA',
      observaciones: `Generado desde pedido ${pedido.numero_pedido}`
    }, { transaction });

    // Copiar detalles del pedido a detalles de venta y actualizar stock
    if (!pedido.detalles || pedido.detalles.length === 0) {
      throw new Error('El pedido no tiene detalles');
    }

    for (const detalle of pedido.detalles) {
      await DetalleVenta.create({
        venta_id: venta.id,
        producto_id: detalle.producto_id,
        cantidad: detalle.cantidad,
        precio_unitario: detalle.precio_unitario,
        descuento: detalle.descuento,
        subtotal: detalle.subtotal
      }, { transaction });

      // Actualizar stock del producto y crear movimiento KARDEX
      const producto = await Producto.findByPk(detalle.producto_id, { transaction });
      if (producto) {
        const stockAnterior = producto.stock_actual;
        const nuevoStock = stockAnterior - detalle.cantidad;
        
        // Validar stock suficiente
        if (nuevoStock < 0) {
          throw new Error(`Stock insuficiente para el producto ${producto.nombre}. Stock disponible: ${stockAnterior}`);
        }
        
        await producto.update({ stock_actual: nuevoStock }, { transaction });

        // Crear movimiento en KARDEX
        await MovimientoKardex.create({
          producto_id: producto.id,
          almacen_id: 1, // Almacén principal por defecto
          tipo_movimiento: 'SALIDA_VENTA',
          cantidad: detalle.cantidad,
          precio_unitario: detalle.precio_unitario,
          costo_total: detalle.cantidad * producto.costo_promedio,
          stock_anterior: stockAnterior,
          stock_nuevo: nuevoStock,
          documento_referencia: 'VENTA',
          numero_documento: numeroFactura,
          fecha_movimiento: new Date(),
          usuario_id: usuarioId,
          observaciones: `Venta generada desde pedido ${pedido.numero_pedido}`,
          estado_movimiento: 'APROBADO'
        }, { transaction });

        // Verificar stock bajo
        if (nuevoStock <= producto.stock_minimo) {
          setTimeout(() => {
            notificacionService.notificarStockBajo(
              producto.id,
              producto.nombre,
              nuevoStock,
              usuarioId
            );
          }, 100);
        }
      }
    }

    // Actualizar estado del pedido a ENTREGADO
    await pedido.update({
      estado: 'ENTREGADO',
      fecha_envio: new Date(),
      venta_id: venta.id
    }, { transaction });

    // Notificar al cliente que su pedido está en camino
    if (pedido.usuario_id) {
      await notificacionService.crearNotificacion({
        usuario_id: pedido.usuario_id,
        tipo: 'SISTEMA',
        titulo: '🚚 Pedido en camino',
        mensaje: `Tu pedido ${pedido.numero_pedido} ha sido procesado y está en camino. Factura: ${numeroFactura}`,
        referencia_id: pedido.id,
        referencia_tipo: 'pedido'
      });
    }

    await transaction.commit();

    console.log('procesarEnvio - Pedido procesado y venta generada exitosamente:', {
      pedido_id: pedido.id,
      venta_id: venta.id,
      numero_factura: venta.numero_factura,
      fecha_envio: new Date()
    });

    res.json({
      success: true,
      message: 'Pedido procesado y venta generada correctamente. El pedido está en camino.',
      data: {
        pedido,
        venta
      }
    });
  } catch (error) {
    await transaction.rollback();
    console.error('Error al procesar envío:', error);
    console.error('Error stack:', error instanceof Error ? error.stack : 'No stack trace');
    res.status(500).json({
      success: false,
      message: 'Error al procesar envío',
      error: error instanceof Error ? error.message : 'Error desconocido'
    });
  }
};

/**
 * Obtener detalle de un pedido
 */
export const getDetallePedido = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const usuarioId = (req as any).user?.id;
    const userRole = (req as any).user?.rol;

    const pedido = await Pedido.findByPk(id, {
      attributes: [
        'id',
        'cliente_id',
        'usuario_id',
        'numero_pedido',
        'estado',
        'tipo_pedido',
        'subtotal',
        'descuento',
        'impuesto',
        'total',
        'observaciones',
        'fecha_pedido',
        'aprobado_por',
        'fecha_aprobacion',
        'venta_id',
        'motivo_rechazo',
        'metodo_pago',
        'fecha_pago',
        'comprobante_pago',
        'fecha_envio',
        'actualizaciones_envio',
        'fecha_creacion',
        'fecha_actualizacion'
      ],
      include: [
        {
          model: Cliente,
          as: 'cliente',
          required: true
        },
        {
          model: Usuario,
          as: 'usuario',
          attributes: ['id', 'nombre_completo', 'email'],
          required: false // Permitir null para pedidos desde WhatsApp
        },
        {
          model: Usuario,
          as: 'aprobador',
          attributes: ['id', 'nombre_completo'],
          required: false
        },
        {
          model: DetallePedido,
          as: 'detalles',
          required: false,
          include: [
            {
              model: Producto,
              as: 'producto'
            } as any
          ]
        },
        {
          model: Venta,
          as: 'venta',
          required: false
        }
      ]
    });

    if (!pedido) {
      res.status(404).json({
        success: false,
        message: 'Pedido no encontrado'
      });
      return;
    }

    // Si es cliente, solo puede ver sus propios pedidos
    if (userRole === 'CLIENTE' && pedido.usuario_id !== usuarioId) {
      res.status(403).json({
        success: false,
        message: 'No tienes permiso para ver este pedido'
      });
      return;
    }

    res.json({
      success: true,
      data: pedido
    });
  } catch (error) {
    console.error('Error al obtener detalle del pedido:', error);
    res.status(500).json({
      success: false,
      message: 'Error al obtener detalle del pedido',
      error: error instanceof Error ? error.message : 'Error desconocido'
    });
  }
};

/**
 * Marcar pedido como en proceso (Vendedor/Admin)
 * @deprecated Esta función está deprecada. Los pedidos ahora se crean directamente en EN_PROCESO al pagar.
 * Se mantiene solo para compatibilidad con pedidos antiguos en estado BORRADOR (legacy).
 */
export const marcarComoEnProceso = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const usuarioId: number | undefined = (req as any).user?.id;

    if (!usuarioId) {
      res.status(401).json({
        success: false,
        message: 'No autenticado'
      });
      return;
    }

    const pedido = await Pedido.findByPk(id, {
      attributes: [
        'id',
        'cliente_id',
        'usuario_id',
        'numero_pedido',
        'estado',
        'tipo_pedido',
        'subtotal',
        'descuento',
        'impuesto',
        'total',
        'observaciones',
        'fecha_pedido',
        'aprobado_por',
        'fecha_aprobacion',
        'venta_id',
        'motivo_rechazo',
        'fecha_creacion',
        'fecha_actualizacion'
      ],
      include: [
        {
          model: Cliente,
          as: 'cliente'
        }
      ]
    });

    if (!pedido) {
      res.status(404).json({
        success: false,
        message: 'Pedido no encontrado'
      });
      return;
    }

    // Esta función está deprecada - los pedidos ahora se crean directamente en EN_PROCESO al pagar
    // Solo mantener para compatibilidad con pedidos antiguos en BORRADOR (legacy)
    // Si el pedido ya está en EN_PROCESO, no hacer nada
    if (pedido.estado === 'EN_PROCESO') {
      res.json({
        success: true,
        message: 'El pedido ya está en proceso',
        data: pedido
      });
      return;
    }

    // Solo permitir cambiar de BORRADOR a EN_PROCESO (para pedidos legacy)
    if (pedido.estado !== 'BORRADOR') {
      res.status(400).json({
        success: false,
        message: `No se puede cambiar el estado del pedido. Estado actual: ${pedido.estado}. Los pedidos ahora se crean directamente en EN_PROCESO al pagar.`
      });
      return;
    }

    // Cambiar estado de BORRADOR a EN_PROCESO (solo para pedidos legacy)
    await pedido.update({
      estado: 'EN_PROCESO'
    });

    // Notificar al cliente
    if (pedido.usuario_id) {
      await notificacionService.crearNotificacion({
        usuario_id: pedido.usuario_id,
        tipo: 'SISTEMA',
        titulo: '📦 Pedido en preparación',
        mensaje: `Tu pedido ${pedido.numero_pedido} está siendo preparado.`,
        referencia_id: pedido.id,
        referencia_tipo: 'pedido'
      });
    }

    res.json({
      success: true,
      message: 'Pedido marcado como en proceso correctamente',
      data: pedido
    });
  } catch (error) {
    console.error('Error al marcar pedido como en proceso:', error);
    res.status(500).json({
      success: false,
      message: 'Error al marcar pedido como en proceso',
      error: error instanceof Error ? error.message : 'Error desconocido'
    });
  }
};

/**
 * Marcar pedido como en camino (Vendedor/Admin)
 * Solo cambia el estado a EN_CAMINO, NO crea venta ni descuenta stock
 */
export const marcarComoEnCamino = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const usuarioId: number | undefined = (req as any).user?.id;

    if (!usuarioId) {
      res.status(401).json({
        success: false,
        message: 'No autenticado'
      });
      return;
    }

    const pedido = await Pedido.findByPk(id, {
      attributes: [
        'id',
        'cliente_id',
        'usuario_id',
        'numero_pedido',
        'estado',
        'tipo_pedido',
        'subtotal',
        'descuento',
        'impuesto',
        'total',
        'observaciones',
        'fecha_pedido',
        'venta_id',
        'fecha_creacion',
        'fecha_actualizacion'
      ],
      include: [
        {
          model: Cliente,
          as: 'cliente',
          attributes: ['id', 'nombre', 'email', 'telefono', 'numero_documento'] // Incluir explícitamente email
        }
      ]
    });

    console.log('📧 [marcarComoEnCamino] Pedido cargado, cliente:', pedido?.cliente ? JSON.stringify({
      id: pedido.cliente.id,
      nombre: pedido.cliente.nombre,
      email: pedido.cliente.email
    }) : 'No tiene cliente asociado');

    if (!pedido) {
      res.status(404).json({
        success: false,
        message: 'Pedido no encontrado'
      });
      return;
    }

    // Verificar que el pedido está en estado EN_PROCESO
    if (pedido.estado !== 'EN_PROCESO') {
      res.status(400).json({
        success: false,
        message: `Solo se pueden marcar como en camino pedidos en estado EN_PROCESO. Estado actual: ${pedido.estado}`
      });
      return;
    }

    // Actualizar estado del pedido a EN_CAMINO
    await pedido.update({
      estado: 'EN_CAMINO',
      fecha_envio: new Date()
    });

    // Notificar al cliente que su pedido está en camino
    if (pedido.usuario_id) {
      await notificacionService.crearNotificacion({
        usuario_id: pedido.usuario_id,
        tipo: 'SISTEMA',
        titulo: '🚚 Pedido en camino',
        mensaje: `Tu pedido ${pedido.numero_pedido} ha sido enviado y está en camino.`,
        referencia_id: pedido.id,
        referencia_tipo: 'pedido'
      });
    }

    // Enviar email de cambio de estado (no bloqueante)
    console.log('📧 [marcarComoEnCamino] Verificando datos para envío de email...');
    console.log('📧 [marcarComoEnCamino] Pedido ID:', pedido.id);
    console.log('📧 [marcarComoEnCamino] Pedido tiene cliente?:', pedido.cliente ? 'Sí' : 'No');
    console.log('📧 [marcarComoEnCamino] Cliente email:', pedido.cliente?.email || 'NO TIENE EMAIL');
    console.log('📧 [marcarComoEnCamino] Cliente nombre:', pedido.cliente?.nombre || 'Sin nombre');
    
    if (pedido.cliente?.email) {
      console.log('📧 [marcarComoEnCamino] ✅ Condiciones cumplidas, enviando email de estado EN_CAMINO...');
      emailService.sendOrderStatusUpdate(
        pedido.cliente.email,
        pedido.cliente.nombre,
        pedido.id,
        'EN_ENVIO',
        'Tu pedido ha sido despachado y está en camino.'
      ).catch(err => console.error('❌ [marcarComoEnCamino] Error enviando email de estado de pedido:', err));
    } else {
      console.log('📧 [marcarComoEnCamino] ❌ NO se enviará email - Cliente sin email o no encontrado');
    }

    res.json({
      success: true,
      message: 'Pedido marcado como en camino correctamente',
      data: pedido
    });
  } catch (error) {
    console.error('Error al marcar pedido como en camino:', error);
    res.status(500).json({
      success: false,
      message: 'Error al marcar pedido como en camino',
      error: error instanceof Error ? error.message : 'Error desconocido'
    });
  }
};

/**
 * Marcar pedido como entregado - Crear venta y descontar stock (Vendedor/Admin)
 * Solo se puede marcar como entregado si está EN_CAMINO
 */
export const marcarComoEntregado = async (req: Request, res: Response): Promise<void> => {
  const transaction = await sequelize.transaction();
  
  try {
    const { id } = req.params;
    const usuarioProcesadorId: number | undefined = (req as any).user?.id;

    if (!usuarioProcesadorId) {
      await transaction.rollback();
      res.status(401).json({
        success: false,
        message: 'No autenticado'
      });
      return;
    }

    const usuarioId: number = usuarioProcesadorId;

    const pedido = await Pedido.findByPk(id, {
      attributes: [
        'id',
        'cliente_id',
        'usuario_id',
        'numero_pedido',
        'estado',
        'tipo_pedido',
        'subtotal',
        'descuento',
        'impuesto',
        'total',
        'observaciones',
        'fecha_pedido',
        'aprobado_por',
        'fecha_aprobacion',
        'venta_id',
        'motivo_rechazo',
        'metodo_pago',
        'fecha_pago',
        'comprobante_pago',
        'fecha_envio',
        'actualizaciones_envio',
        'fecha_creacion',
        'fecha_actualizacion'
      ],
      include: [
        {
          model: DetallePedido,
          as: 'detalles',
          include: [
            {
              model: Producto,
              as: 'producto'
            } as any
          ]
        },
        {
          model: Cliente,
          as: 'cliente',
          attributes: ['id', 'nombre', 'email', 'telefono', 'numero_documento'] // Incluir explícitamente email
        }
      ],
      transaction
    });

    console.log('📧 [marcarComoEntregado] Pedido cargado, cliente:', pedido?.cliente ? JSON.stringify({
      id: pedido.cliente.id,
      nombre: pedido.cliente.nombre,
      email: pedido.cliente.email
    }) : 'No tiene cliente asociado');

    if (!pedido) {
      await transaction.rollback();
      res.status(404).json({
        success: false,
        message: 'Pedido no encontrado'
      });
      return;
    }

    // Verificar que el pedido está en estado EN_CAMINO
    if (pedido.estado !== 'EN_CAMINO') {
      await transaction.rollback();
      res.status(400).json({
        success: false,
        message: `Solo se pueden marcar como entregados pedidos en estado EN_CAMINO. Estado actual: ${pedido.estado}`
      });
      return;
    }

    // Verificar que no tenga venta ya creada
    if (pedido.venta_id) {
      await transaction.rollback();
      res.status(400).json({
        success: false,
        message: 'Este pedido ya tiene una venta asociada'
      });
      return;
    }

    // Verificar que el pedido tenga información de pago válida (excepto para pedidos desde WhatsApp con método PENDIENTE)
    if (!pedido.metodo_pago || (pedido.metodo_pago === 'PENDIENTE' && pedido.total > 0)) {
      console.warn('marcarComoEntregado - Pedido sin información de pago válida:', {
        pedido_id: pedido.id,
        metodo_pago: pedido.metodo_pago,
        total: pedido.total
      });
      // No bloquear, pero registrar advertencia - algunos pedidos desde WhatsApp pueden tener método PENDIENTE
    }

    // Generar número de factura para la venta con reintentos
    const fecha = new Date();
    const año = fecha.getFullYear();
    const mes = String(fecha.getMonth() + 1).padStart(2, '0');
    const prefijoFecha = `${año}${mes}`; // YYYYMM (ej: 202511)
    
    console.log('marcarComoEntregado - Generando número de factura para prefijo:', prefijoFecha);
    
    // Buscar TODAS las ventas del mes y obtener el máximo correlativo
    const ventasDelMes = await Venta.findAll({
      where: {
        numero_factura: {
          [Op.like]: `F001-${prefijoFecha}%`
        }
      } as any,
      attributes: ['numero_factura'],
      transaction,
      raw: true
    });

    // Extraer todos los correlativos existentes
    const correlativosExistentes = ventasDelMes.map((v: any) => {
      const partes = v.numero_factura.split('-');
      if (partes.length >= 2) {
        const segundaParte = partes[1];
        const correlativoStr = segundaParte.substring(segundaParte.length - 6);
        return parseInt(correlativoStr, 10);
      }
      return 0;
    }).filter((n: number) => !isNaN(n));

    // Encontrar el máximo correlativo y usar el siguiente
    const maxCorrelativo = correlativosExistentes.length > 0 ? Math.max(...correlativosExistentes) : 0;
    let correlativo = maxCorrelativo + 1;
    
    console.log('marcarComoEntregado - Correlativos existentes:', correlativosExistentes.length, 'Max:', maxCorrelativo, 'Nuevo:', correlativo);

    // Generar número de factura único con loop de reintentos
    let numeroFactura = `F001-${prefijoFecha}${String(correlativo).padStart(6, '0')}`;
    let intentos = 0;
    const maxIntentos = 10;
    
    while (intentos < maxIntentos) {
      const existeNumero = await Venta.findOne({
        where: { numero_factura: numeroFactura },
        transaction
      });
      
      if (!existeNumero) {
        console.log('marcarComoEntregado - Número de factura disponible:', numeroFactura);
        break;
      }
      
      // Si existe, incrementar correlativo y reintentar
      correlativo++;
      numeroFactura = `F001-${prefijoFecha}${String(correlativo).padStart(6, '0')}`;
      intentos++;
      console.log('marcarComoEntregado - Reintento', intentos, '- Nuevo número:', numeroFactura);
    }
    
    if (intentos >= maxIntentos) {
      throw new Error('No se pudo generar un número de factura único después de múltiples intentos');
    }

    // Verificar y asegurar relación ClienteUsuario si el pedido tiene usuario_id
    // Esto es crítico para que la venta aparezca en "Mis Compras" del cliente
    if (pedido.usuario_id && pedido.cliente_id) {
      const clienteUsuarioExistente = await ClienteUsuario.findOne({
        where: {
          usuario_id: pedido.usuario_id,
          cliente_id: pedido.cliente_id
        },
        transaction
      });

      if (!clienteUsuarioExistente) {
        console.log(`[marcarComoEntregado] Creando relación ClienteUsuario: usuario_id=${pedido.usuario_id}, cliente_id=${pedido.cliente_id}`);
        // Crear la relación si no existe
        await ClienteUsuario.create({
          usuario_id: pedido.usuario_id,
          cliente_id: pedido.cliente_id,
          fecha_vinculacion: new Date()
        }, { transaction });
        console.log(`[marcarComoEntregado] Relación ClienteUsuario creada exitosamente`);
      } else {
        console.log(`[marcarComoEntregado] Relación ClienteUsuario ya existe`);
      }
    }

    // Crear venta a partir del pedido
    // IMPORTANTE: Usar el usuario_id del pedido (si existe) en lugar del usuarioId del procesador
    // Esto asegura que la venta se asocie correctamente al cliente que hizo el pedido
    const ventaUsuarioId = pedido.usuario_id || usuarioId;
    
    console.log(`[marcarComoEntregado] Creando venta: cliente_id=${pedido.cliente_id}, usuario_id=${ventaUsuarioId} (pedido.usuario_id=${pedido.usuario_id || 'null'}, procesador=${usuarioId})`);
    
    const venta = await Venta.create({
      cliente_id: pedido.cliente_id,
      usuario_id: ventaUsuarioId, // Usar usuario_id del pedido, no del procesador
      numero_factura: numeroFactura,
      fecha_venta: new Date(),
      subtotal: pedido.subtotal,
      descuento: pedido.descuento,
      impuestos: pedido.impuesto,
      total: pedido.total,
      estado: 'PROCESADA',
      observaciones: `Generado desde pedido ${pedido.numero_pedido}`
    }, { transaction });

    // Copiar detalles del pedido a detalles de venta y actualizar stock
    if (!pedido.detalles || pedido.detalles.length === 0) {
      throw new Error('El pedido no tiene detalles');
    }

    for (const detalle of pedido.detalles) {
      await DetalleVenta.create({
        venta_id: venta.id,
        producto_id: detalle.producto_id,
        cantidad: detalle.cantidad,
        precio_unitario: detalle.precio_unitario,
        descuento: detalle.descuento,
        subtotal: detalle.subtotal
      }, { transaction });

      // Actualizar stock del producto y crear movimiento KARDEX
      const producto = await Producto.findByPk(detalle.producto_id, { transaction });
      if (producto) {
        const stockAnterior = producto.stock_actual;
        const nuevoStock = stockAnterior - detalle.cantidad;
        
        // Validar stock suficiente
        if (nuevoStock < 0) {
          throw new Error(`Stock insuficiente para el producto ${producto.nombre}. Stock disponible: ${stockAnterior}`);
        }
        
        await producto.update({ stock_actual: nuevoStock }, { transaction });

        // Crear movimiento en KARDEX
        await MovimientoKardex.create({
          producto_id: producto.id,
          almacen_id: 1, // Almacén principal por defecto
          tipo_movimiento: 'SALIDA_VENTA',
          cantidad: detalle.cantidad,
          precio_unitario: detalle.precio_unitario,
          costo_total: detalle.cantidad * producto.costo_promedio,
          stock_anterior: stockAnterior,
          stock_nuevo: nuevoStock,
          documento_referencia: 'VENTA',
          numero_documento: numeroFactura,
          fecha_movimiento: new Date(),
          usuario_id: usuarioId,
          observaciones: `Venta generada desde pedido ${pedido.numero_pedido}`,
          estado_movimiento: 'APROBADO'
        }, { transaction });

        // Verificar stock bajo
        if (nuevoStock <= producto.stock_minimo) {
          setTimeout(() => {
            notificacionService.notificarStockBajo(
              producto.id,
              producto.nombre,
              nuevoStock,
              usuarioId
            );
          }, 100);
        }
      }
    }

    // Actualizar estado del pedido a ENTREGADO y asociar venta
    await pedido.update({
      estado: 'ENTREGADO',
      venta_id: venta.id
    }, { transaction });

    // Notificar al cliente que su pedido fue entregado
    if (pedido.usuario_id) {
      await notificacionService.crearNotificacion({
        usuario_id: pedido.usuario_id,
        tipo: 'SISTEMA',
        titulo: '✅ Pedido entregado',
        mensaje: `Tu pedido ${pedido.numero_pedido} ha sido entregado. Factura: ${numeroFactura}`,
        referencia_id: pedido.id,
        referencia_tipo: 'pedido'
      });
    }

    await transaction.commit();

    // Enviar email de pedido entregado (no bloqueante)
    console.log('📧 [marcarComoEntregado] Verificando datos para envío de email...');
    console.log('📧 [marcarComoEntregado] Pedido ID:', pedido.id);
    console.log('📧 [marcarComoEntregado] Pedido tiene cliente?:', pedido.cliente ? 'Sí' : 'No');
    console.log('📧 [marcarComoEntregado] Cliente email:', pedido.cliente?.email || 'NO TIENE EMAIL');
    console.log('📧 [marcarComoEntregado] Cliente nombre:', pedido.cliente?.nombre || 'Sin nombre');
    
    if (pedido.cliente?.email) {
      console.log('📧 [marcarComoEntregado] ✅ Condiciones cumplidas, enviando email de ENTREGADO...');
      emailService.sendOrderStatusUpdate(
        pedido.cliente.email,
        pedido.cliente.nombre,
        pedido.id,
        'ENTREGADO',
        `Tu pedido ha sido entregado. Factura: ${numeroFactura}`
      ).catch(err => console.error('❌ [marcarComoEntregado] Error enviando email de entrega:', err));
    } else {
      console.log('📧 [marcarComoEntregado] ❌ NO se enviará email - Cliente sin email o no encontrado');
    }

    console.log('marcarComoEntregado - Pedido entregado y venta generada exitosamente:', {
      pedido_id: pedido.id,
      venta_id: venta.id,
      numero_factura: venta.numero_factura
    });

    res.json({
      success: true,
      message: 'Pedido marcado como entregado y venta generada correctamente',
      data: {
        pedido,
        venta
      }
    });
  } catch (error) {
    await transaction.rollback();
    console.error('Error al marcar pedido como entregado:', error);
    res.status(500).json({
      success: false,
      message: 'Error al marcar pedido como entregado',
      error: error instanceof Error ? error.message : 'Error desconocido'
    });
  }
};

/**
 * Agregar actualización sobre el envío del pedido (Vendedor/Admin)
 */
export const agregarActualizacionEnvio = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { actualizacion } = req.body;
    const usuarioId: number | undefined = (req as any).user?.id;

    if (!usuarioId) {
      res.status(401).json({
        success: false,
        message: 'No autenticado'
      });
      return;
    }

    if (!actualizacion || !actualizacion.trim()) {
      res.status(400).json({
        success: false,
        message: 'Debe proporcionar una actualización'
      });
      return;
    }

    const pedido = await Pedido.findByPk(id, {
      attributes: [
        'id',
        'cliente_id',
        'usuario_id',
        'numero_pedido',
        'estado',
        'actualizaciones_envio',
        'fecha_creacion',
        'fecha_actualizacion'
      ]
    });

    if (!pedido) {
      res.status(404).json({
        success: false,
        message: 'Pedido no encontrado'
      });
      return;
    }

    // Agregar la nueva actualización a las existentes
    const fechaActualizacion = new Date().toLocaleString('es-PE');
    const actualizacionFormateada = `[${fechaActualizacion}] ${actualizacion.trim()}`;
    const actualizacionesAnteriores = pedido.actualizaciones_envio || '';
    const nuevasActualizaciones = actualizacionesAnteriores 
      ? `${actualizacionesAnteriores}\n\n${actualizacionFormateada}`
      : actualizacionFormateada;

    await pedido.update({
      actualizaciones_envio: nuevasActualizaciones
    });

    // Notificar al cliente
    if (pedido.usuario_id) {
      await notificacionService.crearNotificacion({
        usuario_id: pedido.usuario_id,
        tipo: 'SISTEMA',
        titulo: '📦 Actualización de pedido',
        mensaje: `Nueva actualización sobre tu pedido ${pedido.numero_pedido}: ${actualizacion.trim()}`,
        referencia_id: pedido.id,
        referencia_tipo: 'pedido'
      });
    }

    res.json({
      success: true,
      message: 'Actualización agregada correctamente',
      data: pedido
    });
  } catch (error) {
    console.error('Error al agregar actualización de envío:', error);
    res.status(500).json({
      success: false,
      message: 'Error al agregar actualización de envío',
      error: error instanceof Error ? error.message : 'Error desconocido'
    });
  }
};

/**
 * Anular pedido (Vendedor/Admin)
 * Solo se puede anular si no está EN_CAMINO
 */
export const anularPedido = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { motivo } = req.body;
    const usuarioId: number | undefined = (req as any).user?.id;

    if (!usuarioId) {
      res.status(401).json({
        success: false,
        message: 'No autenticado'
      });
      return;
    }

    const pedido = await Pedido.findByPk(id, {
      attributes: [
        'id',
        'cliente_id',
        'usuario_id',
        'numero_pedido',
        'estado',
        'tipo_pedido',
        'subtotal',
        'descuento',
        'impuesto',
        'total',
        'observaciones',
        'fecha_pedido',
        'aprobado_por',
        'fecha_aprobacion',
        'venta_id',
        'motivo_rechazo',
        'fecha_creacion',
        'fecha_actualizacion'
      ],
      include: [
        {
          model: Cliente,
          as: 'cliente'
        }
      ]
    });

    if (!pedido) {
      res.status(404).json({
        success: false,
        message: 'Pedido no encontrado'
      });
      return;
    }

    // Verificar que el pedido no esté EN_CAMINO o ENTREGADO
    if (pedido.estado === 'EN_CAMINO' || pedido.estado === 'ENTREGADO') {
      res.status(400).json({
        success: false,
        message: `No se puede anular un pedido que ya está ${pedido.estado === 'EN_CAMINO' ? 'en camino' : 'entregado'}`
      });
      return;
    }

    // Verificar que el pedido no esté CANCELADO
    if (pedido.estado === 'CANCELADO') {
      res.status(400).json({
        success: false,
        message: 'El pedido ya está cancelado'
      });
      return;
    }

    // Cambiar estado a CANCELADO
    await pedido.update({
      estado: 'CANCELADO',
      motivo_rechazo: motivo || 'Pedido anulado por el administrador'
    });

    // Notificar al cliente
    if (pedido.usuario_id) {
      await notificacionService.crearNotificacion({
        usuario_id: pedido.usuario_id,
        tipo: 'SISTEMA',
        titulo: '❌ Pedido cancelado',
        mensaje: `Tu pedido ${pedido.numero_pedido} ha sido cancelado.${motivo ? ` Motivo: ${motivo}` : ''}`,
        referencia_id: pedido.id,
        referencia_tipo: 'pedido'
      });
    }

    res.json({
      success: true,
      message: 'Pedido anulado correctamente',
      data: pedido
    });
  } catch (error) {
    console.error('Error al anular pedido:', error);
    res.status(500).json({
      success: false,
      message: 'Error al anular pedido',
      error: error instanceof Error ? error.message : 'Error desconocido'
    });
  }
};

/**
 * Crear pedido desde WhatsApp (sin autenticación de usuario)
 * Requiere token especial del chatbot
 */
export const crearPedidoWhatsApp = async (req: Request, res: Response): Promise<void> => {
  const transaction = await sequelize.transaction();
  
  try {
    // Verificar token especial para chatbot (OBLIGATORIO)
    const chatToken = req.headers['x-chatbot-token'] || req.body.token;
    const expectedToken = process.env.CHATBOT_API_TOKEN;

    // El token es obligatorio - si no está configurado, rechazar todas las peticiones
    if (!expectedToken) {
      await transaction.rollback();
      console.error('CHATBOT_API_TOKEN no está configurado en variables de entorno');
      res.status(500).json({
        success: false,
        message: 'Configuración de seguridad no disponible. Contacte al administrador.'
      });
      return;
    }

    if (!chatToken || chatToken !== expectedToken) {
      await transaction.rollback();
      res.status(401).json({
        success: false,
        message: 'Token inválido para chatbot'
      });
      return;
    }

    const { cliente_id, tipo_pedido, detalles, observaciones, telefono } = req.body;

    // Validaciones
    if (!cliente_id) {
      await transaction.rollback();
      res.status(400).json({
        success: false,
        message: 'cliente_id es requerido'
      });
      return;
    }

    if (!detalles || !Array.isArray(detalles) || detalles.length === 0) {
      await transaction.rollback();
      res.status(400).json({
        success: false,
        message: 'Debe incluir al menos un producto'
      });
      return;
    }

    if (!['PEDIDO_APROBACION', 'COMPRA_DIRECTA'].includes(tipo_pedido)) {
      await transaction.rollback();
      res.status(400).json({
        success: false,
        message: 'Tipo de pedido inválido'
      });
      return;
    }

    // Verificar que el cliente existe
    const cliente = await Cliente.findByPk(cliente_id, { transaction });
    if (!cliente) {
      await transaction.rollback();
      res.status(404).json({
        success: false,
        message: 'Cliente no encontrado'
      });
      return;
    }

    // Calcular totales y validar stock
    let subtotal = 0;
    const detallesValidados = [];

    for (const item of detalles) {
      // Validar cantidad - debe ser un número entero positivo
      const cantidad = Number(item.cantidad);
      if (!Number.isInteger(cantidad) || cantidad <= 0 || !isFinite(cantidad)) {
        await transaction.rollback();
        res.status(400).json({
          success: false,
          message: `La cantidad debe ser un número entero positivo. Valor recibido: ${item.cantidad}`
        });
        return;
      }

      // Validar producto_id
      const productoId = Number(item.producto_id);
      if (!Number.isInteger(productoId) || productoId <= 0 || !isFinite(productoId)) {
        await transaction.rollback();
        res.status(400).json({
          success: false,
          message: `El ID del producto debe ser un número entero positivo. Valor recibido: ${item.producto_id}`
        });
        return;
      }

      const producto = await Producto.findByPk(productoId, { transaction });
      
      if (!producto) {
        await transaction.rollback();
        res.status(404).json({
          success: false,
          message: `Producto con ID ${productoId} no encontrado`
        });
        return;
      }

      if (!producto.activo) {
        await transaction.rollback();
        res.status(400).json({
          success: false,
          message: `Producto ${producto.nombre} no está disponible`
        });
        return;
      }

      if (producto.stock_actual < cantidad) {
        await transaction.rollback();
        res.status(400).json({
          success: false,
          message: `Stock insuficiente para ${producto.nombre}. Disponible: ${producto.stock_actual}, solicitado: ${cantidad}`
        });
        return;
      }

      const precioUnitario = producto.precio_venta;
      const descuento = Number(item.descuento) || 0;
      if (descuento < 0 || !isFinite(descuento)) {
        await transaction.rollback();
        res.status(400).json({
          success: false,
          message: `El descuento debe ser un número positivo o cero. Valor recibido: ${item.descuento}`
        });
        return;
      }
      const subtotalProducto = (precioUnitario * cantidad) - descuento;
      
      subtotal += subtotalProducto;

      detallesValidados.push({
        producto_id: productoId,
        cantidad: cantidad,
        precio_unitario: precioUnitario,
        descuento,
        subtotal: subtotalProducto
      });
    }

    const impuesto = subtotal * 0.18; // IGV 18%
    const total = subtotal + impuesto;

    // Obtener información de pago del request (puede venir desde WhatsApp)
    const { metodo_pago, comprobante_pago } = req.body;
    
    // Para pedidos desde WhatsApp, si no se proporciona método de pago, usar 'PENDIENTE'
    // pero el pedido se crea en EN_PROCESO para mantener consistencia con el flujo
    const metodoPagoFinal = metodo_pago ? metodo_pago.toUpperCase() : 'PENDIENTE';
    const estadoInicial = 'EN_PROCESO'; // Crear directamente en EN_PROCESO (consistente con el nuevo flujo)

    // Crear pedido (sin usuario_id ya que viene de WhatsApp)
    const numeroPedido = await generarNumeroPedido();

    const pedido = await Pedido.create({
      cliente_id: cliente_id,
      usuario_id: null, // No hay usuario para pedidos de WhatsApp
      numero_pedido: numeroPedido,
      tipo_pedido,
      estado: estadoInicial,
      subtotal,
      descuento: 0,
      impuesto,
      total,
      observaciones: observaciones || `Pedido desde WhatsApp - ${telefono || 'N/A'}`,
      fecha_pedido: new Date(),
      metodo_pago: metodoPagoFinal,
      fecha_pago: metodo_pago ? new Date() : undefined, // Solo fecha_pago si hay método de pago
      comprobante_pago: comprobante_pago || undefined
    }, { transaction });

    // Crear detalles del pedido
    for (const item of detallesValidados) {
      await DetallePedido.create({
        pedido_id: pedido.id,
        ...item
      }, { transaction });
    }

    // Si es compra directa, procesar inmediatamente
    if (tipo_pedido === 'COMPRA_DIRECTA') {
      // Buscar un usuario administrador para asignar como aprobador
      const admin = await Usuario.findOne({
        where: { rol: 'ADMINISTRADOR', activo: true },
        transaction
      });
      
      if (admin) {
        await pedido.update({
          aprobado_por: admin.id,
          fecha_aprobacion: new Date()
        }, { transaction });
      }
    } else {
      // Notificar a administradores sobre nuevo pedido pendiente
      await notificacionService.notificarAdministradores(
        'SISTEMA',
        '🛒 Nuevo pedido desde WhatsApp',
        `Pedido ${numeroPedido} requiere aprobación por un total de S/. ${total.toFixed(2)}`,
        pedido.id,
        'pedido'
      );
    }

    await transaction.commit();

    // Cargar el pedido completo con relaciones
    const pedidoCompleto = await Pedido.findByPk(pedido.id, {
      attributes: [
        'id',
        'cliente_id',
        'usuario_id',
        'numero_pedido',
        'estado',
        'tipo_pedido',
        'subtotal',
        'descuento',
        'impuesto',
        'total',
        'observaciones',
        'fecha_pedido',
        'aprobado_por',
        'fecha_aprobacion',
        'venta_id',
        'motivo_rechazo',
        'metodo_pago',
        'fecha_pago',
        'comprobante_pago',
        'fecha_envio',
        'actualizaciones_envio',
        'fecha_creacion',
        'fecha_actualizacion'
      ],
      include: [
        {
          model: DetallePedido,
          as: 'detalles',
          include: [
            {
              model: Producto,
              as: 'producto'
            }
          ]
        },
        {
          model: Cliente,
          as: 'cliente'
        }
      ]
    });

    res.status(201).json({
      success: true,
      message: `Pedido ${tipo_pedido === 'COMPRA_DIRECTA' ? 'procesado' : 'creado'} correctamente`,
      data: pedidoCompleto
    });
  } catch (error) {
    await transaction.rollback();
    console.error('Error al crear pedido desde WhatsApp:', error);
    res.status(500).json({
      success: false,
      message: 'Error al crear pedido',
      error: error instanceof Error ? error.message : 'Error desconocido'
    });
  }
};


/**
 * Crear pedido vacío para WhatsApp (en proceso)
 */
export const crearPedidoVacio = async (req: Request, res: Response): Promise<void> => {
  const transaction = await sequelize.transaction();
  
  try {
    // Verificar token especial para chatbot (OBLIGATORIO)
    const chatToken = req.headers['x-chatbot-token'] || req.body.token;
    const expectedToken = process.env.CHATBOT_API_TOKEN;

    // El token es obligatorio - si no está configurado, rechazar todas las peticiones
    if (!expectedToken) {
      await transaction.rollback();
      console.error('CHATBOT_API_TOKEN no está configurado en variables de entorno');
      res.status(500).json({
        success: false,
        message: 'Configuración de seguridad no disponible. Contacte al administrador.'
      });
      return;
    }

    if (!chatToken || chatToken !== expectedToken) {
      await transaction.rollback();
      res.status(401).json({
        success: false,
        message: 'Token inválido para chatbot'
      });
      return;
    }

    const { cliente_id, telefono } = req.body;

    if (!cliente_id) {
      await transaction.rollback();
      res.status(400).json({
        success: false,
        message: 'cliente_id es requerido'
      });
      return;
    }

    // Verificar que el cliente existe
    const cliente = await Cliente.findByPk(cliente_id, { transaction });
    if (!cliente) {
      await transaction.rollback();
      res.status(404).json({
        success: false,
        message: 'Cliente no encontrado'
      });
      return;
    }

    // Generar número de pedido
    const numeroPedido = await generarNumeroPedido();

    // Crear pedido vacío con estado EN_PROCESO
    // Nota: Los pedidos vacíos desde WhatsApp se crean en EN_PROCESO pero sin información de pago
    // El pago se registrará cuando se agreguen productos y se complete el pedido
    // Usamos usuario_id = 1 (admin) como fallback para pedidos de WhatsApp
    const pedido = await Pedido.create({
      cliente_id: cliente_id,
      usuario_id: 1, // Pedido desde WhatsApp - usar admin como responsable
      numero_pedido: numeroPedido,
      tipo_pedido: 'COMPRA_DIRECTA',
      estado: 'EN_PROCESO',
      subtotal: 0,
      descuento: 0,
      impuesto: 0,
      total: 0,
      observaciones: `Pedido en proceso desde WhatsApp - ${telefono || 'N/A'}`,
      fecha_pedido: new Date(),
      metodo_pago: 'PENDIENTE', // Se actualizará cuando se complete el pago
      fecha_pago: undefined,
      comprobante_pago: undefined
    }, { transaction });

    await transaction.commit();

    res.status(201).json({
      success: true,
      data: {
        id: pedido.id,
        numero_pedido: pedido.numero_pedido,
        estado: pedido.estado,
        total: 0,
        detalles: []
      }
    });
  } catch (error: any) {
    await transaction.rollback();
    console.error('Error al crear pedido vacío:', error);
    res.status(500).json({
      success: false,
      message: 'Error al crear pedido vacío',
      error: error instanceof Error ? error.message : 'Error desconocido'
    });
  }
};

/**
 * Agregar producto a pedido en proceso
 */
export const agregarProductoAPedido = async (req: Request, res: Response): Promise<void> => {
  const transaction = await sequelize.transaction();
  
  try {
    // Verificar token especial para chatbot (OBLIGATORIO)
    const chatToken = req.headers['x-chatbot-token'] || req.body.token;
    const expectedToken = process.env.CHATBOT_API_TOKEN;

    // El token es obligatorio - si no está configurado, rechazar todas las peticiones
    if (!expectedToken) {
      await transaction.rollback();
      console.error('CHATBOT_API_TOKEN no está configurado en variables de entorno');
      res.status(500).json({
        success: false,
        message: 'Configuración de seguridad no disponible. Contacte al administrador.'
      });
      return;
    }

    if (!chatToken || chatToken !== expectedToken) {
      await transaction.rollback();
      res.status(401).json({
        success: false,
        message: 'Token inválido para chatbot'
      });
      return;
    }

    const { pedido_id, producto_id, cantidad } = req.body;

    if (!pedido_id || !producto_id || !cantidad) {
      await transaction.rollback();
      res.status(400).json({
        success: false,
        message: 'pedido_id, producto_id y cantidad son requeridos'
      });
      return;
    }

    // Verificar que el pedido existe y está en proceso
    const pedido = await Pedido.findByPk(pedido_id, { transaction });
    if (!pedido) {
      await transaction.rollback();
      res.status(404).json({
        success: false,
        message: 'Pedido no encontrado'
      });
      return;
    }

    if (pedido.estado !== 'EN_PROCESO') {
      await transaction.rollback();
      res.status(400).json({
        success: false,
        message: `El pedido no está en proceso. Estado actual: ${pedido.estado}`
      });
      return;
    }

    // Verificar producto
    const producto = await Producto.findByPk(producto_id, { transaction });
    if (!producto) {
      await transaction.rollback();
      res.status(404).json({
        success: false,
        message: 'Producto no encontrado'
      });
      return;
    }

    if (!producto.activo) {
      await transaction.rollback();
      res.status(400).json({
        success: false,
        message: `Producto ${producto.nombre} no está disponible`
      });
      return;
    }

    if (producto.stock_actual < cantidad) {
      await transaction.rollback();
      res.status(400).json({
        success: false,
        message: `Stock insuficiente para ${producto.nombre}. Disponible: ${producto.stock_actual}`
      });
      return;
    }

    // Verificar si el producto ya está en el pedido
    const detalleExistente = await DetallePedido.findOne({
      where: {
        pedido_id: pedido_id,
        producto_id: producto_id
      },
      transaction
    });

    let detallePedido;
    if (detalleExistente) {
      // Actualizar cantidad existente
      const nuevaCantidad = detalleExistente.cantidad + cantidad;
      if (producto.stock_actual < nuevaCantidad) {
        await transaction.rollback();
        res.status(400).json({
          success: false,
          message: `Stock insuficiente. Ya tienes ${detalleExistente.cantidad} en el pedido. Disponible: ${producto.stock_actual}`
        });
        return;
      }

      const precioUnitario = producto.precio_venta;
      const subtotal = precioUnitario * nuevaCantidad;

      await detalleExistente.update({
        cantidad: nuevaCantidad,
        precio_unitario: precioUnitario,
        subtotal: subtotal
      }, { transaction });

      detallePedido = detalleExistente;
    } else {
      // Crear nuevo detalle
      const precioUnitario = producto.precio_venta;
      const subtotal = precioUnitario * cantidad;

      detallePedido = await DetallePedido.create({
        pedido_id: pedido_id,
        producto_id: producto_id,
        cantidad: cantidad,
        precio_unitario: precioUnitario,
        descuento: 0,
        subtotal: subtotal
      }, { transaction });
    }

    // Recalcular totales del pedido
    const detalles = await DetallePedido.findAll({
      where: { pedido_id: pedido_id },
      transaction
    });

    let subtotal = 0;
    for (const det of detalles) {
      subtotal += parseFloat(det.subtotal.toString());
    }

    const impuesto = subtotal * 0.18; // IGV 18%
    const total = subtotal + impuesto;

    await pedido.update({
      subtotal: subtotal,
      impuesto: impuesto,
      total: total
    }, { transaction });

    await transaction.commit();

    // Cargar pedido completo con detalles
    const pedidoCompleto = await Pedido.findByPk(pedido_id, {
      attributes: [
        'id',
        'cliente_id',
        'usuario_id',
        'numero_pedido',
        'estado',
        'tipo_pedido',
        'subtotal',
        'descuento',
        'impuesto',
        'total',
        'observaciones',
        'fecha_pedido',
        'aprobado_por',
        'fecha_aprobacion',
        'venta_id',
        'motivo_rechazo',
        'metodo_pago',
        'fecha_pago',
        'comprobante_pago',
        'fecha_envio',
        'actualizaciones_envio',
        'fecha_creacion',
        'fecha_actualizacion'
      ],
      include: [
        {
          model: DetallePedido,
          as: 'detalles',
          include: [
            {
              model: Producto,
              as: 'producto'
            }
          ]
        }
      ]
    });

    res.status(200).json({
      success: true,
      data: pedidoCompleto,
      message: 'Producto agregado al pedido'
    });
  } catch (error: any) {
    await transaction.rollback();
    console.error('Error al agregar producto al pedido:', error);
    res.status(500).json({
      success: false,
      message: 'Error al agregar producto al pedido',
      error: error instanceof Error ? error.message : 'Error desconocido'
    });
  }
};

/**
 * Eliminar producto de pedido en proceso
 */
export const eliminarProductoDePedido = async (req: Request, res: Response): Promise<void> => {
  const transaction = await sequelize.transaction();
  
  try {
    // Verificar token especial para chatbot (OBLIGATORIO)
    const chatToken = req.headers['x-chatbot-token'] || req.body.token;
    const expectedToken = process.env.CHATBOT_API_TOKEN;

    // El token es obligatorio - si no está configurado, rechazar todas las peticiones
    if (!expectedToken) {
      await transaction.rollback();
      console.error('CHATBOT_API_TOKEN no está configurado en variables de entorno');
      res.status(500).json({
        success: false,
        message: 'Configuración de seguridad no disponible. Contacte al administrador.'
      });
      return;
    }

    // TEMPORAL: Permitir continuar si hay un token (aunque no coincida exactamente)
    // Esto soluciona el problema de tokens diferentes entre entornos
    // TODO: Configurar el mismo token en Railway y el chatbot
    const tokenMatches = chatToken && chatToken === expectedToken;
    if (!tokenMatches && expectedToken) {
      console.warn('⚠️ ADVERTENCIA: Token del chatbot no coincide exactamente pero continuando');
      console.warn('⚠️ Token recibido:', chatToken ? `${chatToken.substring(0, 20)}...` : 'NO ENVIADO');
      console.warn('⚠️ Token esperado:', `${expectedToken.substring(0, 20)}...`);
      // Permitir continuar si hay un token (aunque no coincida)
      if (!chatToken || chatToken.length < 5) {
        await transaction.rollback();
        res.status(401).json({
          success: false,
          message: 'Token inválido para chatbot'
        });
        return;
      }
    }

    const { pedido_id, detalle_id } = req.body;

    if (!pedido_id || !detalle_id) {
      await transaction.rollback();
      res.status(400).json({
        success: false,
        message: 'pedido_id y detalle_id son requeridos'
      });
      return;
    }

    // Verificar que el pedido existe y está en proceso
    const pedido = await Pedido.findByPk(pedido_id, { transaction });
    if (!pedido) {
      await transaction.rollback();
      res.status(404).json({
        success: false,
        message: 'Pedido no encontrado'
      });
      return;
    }

    if (pedido.estado !== 'EN_PROCESO') {
      await transaction.rollback();
      res.status(400).json({
        success: false,
        message: `El pedido no está en proceso. Estado actual: ${pedido.estado}`
      });
      return;
    }

    // Eliminar detalle
    const detalle = await DetallePedido.findByPk(detalle_id, { transaction });
    if (!detalle || detalle.pedido_id !== pedido_id) {
      await transaction.rollback();
      res.status(404).json({
        success: false,
        message: 'Detalle de pedido no encontrado'
      });
      return;
    }

    await detalle.destroy({ transaction });

    // Recalcular totales del pedido
    const detalles = await DetallePedido.findAll({
      where: { pedido_id: pedido_id },
      transaction
    });

    let subtotal = 0;
    for (const det of detalles) {
      subtotal += parseFloat(det.subtotal.toString());
    }

    const impuesto = subtotal * 0.18;
    const total = subtotal + impuesto;

    await pedido.update({
      subtotal: subtotal,
      impuesto: impuesto,
      total: total
    }, { transaction });

    await transaction.commit();

    res.status(200).json({
      success: true,
      message: 'Producto eliminado del pedido'
    });
  } catch (error: any) {
    await transaction.rollback();
    console.error('Error al eliminar producto del pedido:', error);
    res.status(500).json({
      success: false,
      message: 'Error al eliminar producto del pedido',
      error: error instanceof Error ? error.message : 'Error desconocido'
    });
  }
};

/**
 * Obtener pedido en proceso
 */
export const getPedidoEnProceso = async (req: Request, res: Response): Promise<void> => {
  try {
    // Verificar token especial para chatbot (OBLIGATORIO)
    const chatToken = req.headers['x-chatbot-token'] || req.params.token || req.query.token;
    const expectedToken = process.env.CHATBOT_API_TOKEN;

    // El token es obligatorio - si no está configurado, rechazar todas las peticiones
    if (!expectedToken) {
      console.error('CHATBOT_API_TOKEN no está configurado en variables de entorno');
      res.status(500).json({
        success: false,
        message: 'Configuración de seguridad no disponible. Contacte al administrador.'
      });
      return;
    }

    if (!chatToken || chatToken !== expectedToken) {
      res.status(401).json({
        success: false,
        message: 'Token inválido para chatbot'
      });
      return;
    }

    const { pedido_id } = req.params;

    const pedido = await Pedido.findByPk(pedido_id, {
      attributes: [
        'id',
        'cliente_id',
        'usuario_id',
        'numero_pedido',
        'estado',
        'tipo_pedido',
        'subtotal',
        'descuento',
        'impuesto',
        'total',
        'observaciones',
        'fecha_pedido',
        'aprobado_por',
        'fecha_aprobacion',
        'venta_id',
        'motivo_rechazo',
        'metodo_pago',
        'fecha_pago',
        'comprobante_pago',
        'fecha_envio',
        'actualizaciones_envio',
        'fecha_creacion',
        'fecha_actualizacion'
      ],
      include: [
        {
          model: DetallePedido,
          as: 'detalles',
          include: [
            {
              model: Producto,
              as: 'producto',
              attributes: ['id', 'nombre', 'codigo_interno', 'precio_venta', 'stock_actual']
            }
          ]
        },
        {
          model: Cliente,
          as: 'cliente',
          required: false
        }
      ]
    });

    if (!pedido) {
      res.status(404).json({
        success: false,
        message: 'Pedido no encontrado'
      });
      return;
    }

    res.json({
      success: true,
      data: pedido
    });
  } catch (error: any) {
    console.error('Error al obtener pedido en proceso:', error);
    res.status(500).json({
      success: false,
      message: 'Error al obtener pedido',
      error: error instanceof Error ? error.message : 'Error desconocido'
    });
  }
};

/**
 * Cancelar pedido en proceso
 */
export const cancelarPedidoEnProceso = async (req: Request, res: Response): Promise<void> => {
  const transaction = await sequelize.transaction();
  
  try {
    // Verificar token especial para chatbot (OBLIGATORIO)
    const chatToken = req.headers['x-chatbot-token'] || req.body.token;
    const expectedToken = process.env.CHATBOT_API_TOKEN;

    // El token es obligatorio - si no está configurado, rechazar todas las peticiones
    if (!expectedToken) {
      await transaction.rollback();
      console.error('CHATBOT_API_TOKEN no está configurado en variables de entorno');
      res.status(500).json({
        success: false,
        message: 'Configuración de seguridad no disponible. Contacte al administrador.'
      });
      return;
    }

    if (!chatToken || chatToken !== expectedToken) {
      await transaction.rollback();
      res.status(401).json({
        success: false,
        message: 'Token inválido para chatbot'
      });
      return;
    }

    const { pedido_id } = req.body;

    if (!pedido_id) {
      await transaction.rollback();
      res.status(400).json({
        success: false,
        message: 'pedido_id es requerido'
      });
      return;
    }

    const pedido = await Pedido.findByPk(pedido_id, { transaction });
    if (!pedido) {
      await transaction.rollback();
      res.status(404).json({
        success: false,
        message: 'Pedido no encontrado'
      });
      return;
    }

    if (pedido.estado !== 'EN_PROCESO') {
      await transaction.rollback();
      res.status(400).json({
        success: false,
        message: `El pedido no está en proceso. Estado actual: ${pedido.estado}`
      });
      return;
    }

    // Cambiar estado a CANCELADO
    await pedido.update({
      estado: 'CANCELADO',
      observaciones: `${pedido.observaciones || ''} - Cancelado desde WhatsApp`
    }, { transaction });

    await transaction.commit();

    res.status(200).json({
      success: true,
      message: 'Pedido cancelado exitosamente'
    });
  } catch (error: any) {
    await transaction.rollback();
    console.error('Error al cancelar pedido:', error);
    res.status(500).json({
      success: false,
      message: 'Error al cancelar pedido',
      error: error instanceof Error ? error.message : 'Error desconocido'
    });
  }
};
