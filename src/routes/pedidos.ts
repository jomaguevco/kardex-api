import express from 'express';
import { authenticateToken } from '../middleware/auth';
import { requireRole } from '../middleware/permissions';
import {
  crearPedido,
  crearPedidoYpagar,
  crearPedidoWhatsApp,
  crearPedidoVacio,
  agregarProductoAPedido,
  eliminarProductoDePedido,
  getPedidoEnProceso,
  cancelarPedidoEnProceso,
  getPedidosPendientes,
  getMisPedidos,
  uploadComprobante,
  marcarComoPagado,
  procesarEnvio,
  getDetallePedido,
  marcarComoEnProceso,
  marcarComoEnCamino,
  marcarComoEntregado,
  agregarActualizacionEnvio,
  anularPedido
} from '../controllers/pedidoController';
import { uploadComprobante as uploadComprobanteMiddleware } from '../middleware/upload';

const router = express.Router();

/**
 * @route   POST /api/pedidos/whatsapp
 * @desc    Crear pedido desde WhatsApp (sin autenticación de usuario, requiere token especial)
 * @access  Public (con token de chatbot)
 */
router.post('/whatsapp', crearPedidoWhatsApp);

/**
 * @route   POST /api/pedidos/whatsapp/vacio
 * @desc    Crear pedido vacío en proceso desde WhatsApp
 * @access  Public (con token de chatbot)
 */
router.post('/whatsapp/vacio', crearPedidoVacio);

/**
 * @route   POST /api/pedidos/whatsapp/agregar-producto
 * @desc    Agregar producto a pedido en proceso
 * @access  Public (con token de chatbot)
 */
router.post('/whatsapp/agregar-producto', agregarProductoAPedido);

/**
 * @route   POST /api/pedidos/whatsapp/eliminar-producto
 * @desc    Eliminar producto de pedido en proceso
 * @access  Public (con token de chatbot)
 */
router.post('/whatsapp/eliminar-producto', eliminarProductoDePedido);

/**
 * @route   GET /api/pedidos/whatsapp/:pedido_id
 * @desc    Obtener pedido en proceso
 * @access  Public (con token de chatbot)
 */
router.get('/whatsapp/:pedido_id', getPedidoEnProceso);

/**
 * @route   POST /api/pedidos/whatsapp/cancelar
 * @desc    Cancelar pedido en proceso
 * @access  Public (con token de chatbot)
 */
router.post('/whatsapp/cancelar', cancelarPedidoEnProceso);

/**
 * @route   POST /api/pedidos
 * @desc    Crear un nuevo pedido (DEPRECATED - usar /crear-y-pagar)
 * @access  Private (CLIENTE)
 */
router.post('/', authenticateToken, requireRole('CLIENTE'), crearPedido);

/**
 * @route   POST /api/pedidos/crear-y-pagar
 * @desc    Crear un nuevo pedido y pagarlo inmediatamente (obligatorio)
 * @access  Private (CLIENTE)
 */
router.post('/crear-y-pagar', authenticateToken, requireRole('CLIENTE'), uploadComprobanteMiddleware.single('comprobante'), crearPedidoYpagar);

/**
 * @route   GET /api/pedidos/mis-pedidos
 * @desc    Obtener pedidos del cliente autenticado
 * @access  Private (CLIENTE)
 */
router.get('/mis-pedidos', authenticateToken, requireRole('CLIENTE'), getMisPedidos);

/**
 * @route   GET /api/pedidos/pendientes
 * @desc    Obtener pedidos pendientes de aprobación
 * @access  Private (VENDEDOR, ADMINISTRADOR)
 */
router.get('/pendientes', authenticateToken, requireRole(['VENDEDOR', 'ADMINISTRADOR']), getPedidosPendientes);

/**
 * @route   GET /api/pedidos/:id
 * @desc    Obtener detalle de un pedido específico
 * @access  Private (CLIENTE, VENDEDOR, ADMINISTRADOR)
 */
router.get('/:id', authenticateToken, requireRole(['CLIENTE', 'VENDEDOR', 'ADMINISTRADOR']), getDetallePedido);


/**
 * @route   PUT /api/pedidos/:id/marcar-en-proceso
 * @desc    Marcar pedido como en proceso (Vendedor/Admin)
 * @access  Private (VENDEDOR, ADMINISTRADOR)
 */
router.put('/:id/marcar-en-proceso', authenticateToken, requireRole(['VENDEDOR', 'ADMINISTRADOR']), marcarComoEnProceso);

/**
 * @route   PUT /api/pedidos/:id/marcar-en-camino
 * @desc    Marcar pedido como en camino (Vendedor/Admin) - Solo cambia estado, NO crea venta
 * @access  Private (VENDEDOR, ADMINISTRADOR)
 */
router.put('/:id/marcar-en-camino', authenticateToken, requireRole(['VENDEDOR', 'ADMINISTRADOR']), marcarComoEnCamino);

/**
 * @route   PUT /api/pedidos/:id/marcar-entregado
 * @desc    Marcar pedido como entregado - Crear venta y descontar stock (Vendedor/Admin)
 * @access  Private (VENDEDOR, ADMINISTRADOR)
 */
router.put('/:id/marcar-entregado', authenticateToken, requireRole(['VENDEDOR', 'ADMINISTRADOR']), marcarComoEntregado);

/**
 * @route   POST /api/pedidos/:id/actualizacion-envio
 * @desc    Agregar actualización sobre el envío del pedido (Vendedor/Admin)
 * @access  Private (VENDEDOR, ADMINISTRADOR)
 */
router.post('/:id/actualizacion-envio', authenticateToken, requireRole(['VENDEDOR', 'ADMINISTRADOR']), agregarActualizacionEnvio);

/**
 * @route   PUT /api/pedidos/:id/anular
 * @desc    Anular pedido (Vendedor/Admin) - Solo si no está EN_CAMINO
 * @access  Private (VENDEDOR, ADMINISTRADOR)
 */
router.put('/:id/anular', authenticateToken, requireRole(['VENDEDOR', 'ADMINISTRADOR']), anularPedido);

/**
 * @route   POST /api/pedidos/:id/upload-comprobante
 * @desc    Subir comprobante de pago (Cliente)
 * @access  Private (CLIENTE)
 */
router.post('/:id/upload-comprobante', authenticateToken, requireRole('CLIENTE'), uploadComprobanteMiddleware.single('comprobante'), uploadComprobante);

/**
 * @route   POST /api/pedidos/:id/marcar-pagado
 * @desc    Marcar pedido como pagado (Cliente)
 * @access  Private (CLIENTE)
 */
router.post('/:id/marcar-pagado', authenticateToken, requireRole('CLIENTE'), marcarComoPagado);

/**
 * @route   POST /api/pedidos/:id/procesar-envio
 * @desc    Procesar envío de pedido - Crear venta y descontar stock (DEPRECATED - usar marcarComoEnviado)
 * @access  Private (VENDEDOR, ADMINISTRADOR)
 */
router.post('/:id/procesar-envio', authenticateToken, requireRole(['VENDEDOR', 'ADMINISTRADOR']), procesarEnvio);

export default router;

