import express from 'express';
import { authenticateToken } from '../middleware/auth';
import { requireRole } from '../middleware/permissions';
import {
  getMisCompras,
  getCatalogo,
  getMisFacturas,
  getEstadoCuenta,
  getDetalleCompra,
  verificarClienteActivo,
  getCategorias
} from '../controllers/clientePortalController';
import {
  getMisMetodosPago,
  agregarMetodoPago,
  actualizarMetodoPago,
  eliminarMetodoPago,
  getConfiguracionPagos
} from '../controllers/metodoPagoController';

const router = express.Router();

/**
 * @route   GET /api/cliente-portal/mis-compras
 * @desc    Obtener historial de compras del cliente
 * @access  Private (CLIENTE)
 */
router.get('/mis-compras', authenticateToken, requireRole('CLIENTE'), getMisCompras);

/**
 * @route   GET /api/cliente-portal/catalogo
 * @desc    Obtener catálogo de productos disponibles
 * @access  Private (CLIENTE) o Public (dependiendo de configuración)
 */
router.get('/catalogo', getCatalogo); // Catálogo público

/**
 * @route   GET /api/cliente-portal/categorias
 * @desc    Obtener categorías con conteo de productos
 * @access  Public
 */
router.get('/categorias', getCategorias); // Categorías públicas

/**
 * @route   GET /api/cliente-portal/mis-facturas
 * @desc    Obtener facturas del cliente
 * @access  Private (CLIENTE)
 */
router.get('/mis-facturas', authenticateToken, requireRole('CLIENTE'), getMisFacturas);

/**
 * @route   GET /api/cliente-portal/estado-cuenta
 * @desc    Obtener estado de cuenta del cliente
 * @access  Private (CLIENTE)
 */
router.get('/estado-cuenta', authenticateToken, requireRole('CLIENTE'), getEstadoCuenta);

/**
 * @route   GET /api/cliente-portal/compra/:id
 * @desc    Obtener detalle de una compra específica
 * @access  Private (CLIENTE)
 */
router.get('/compra/:id', authenticateToken, requireRole('CLIENTE'), getDetalleCompra);

/**
 * @route   GET /api/cliente-portal/verificar-activo
 * @desc    Verificar si el cliente está activo por DNI
 * @access  Private (CLIENTE)
 */
router.get('/verificar-activo', authenticateToken, requireRole('CLIENTE'), verificarClienteActivo);

// ============ MÉTODOS DE PAGO ============

/**
 * @route   GET /api/cliente-portal/metodos-pago
 * @desc    Obtener métodos de pago del cliente
 * @access  Private (CLIENTE)
 */
router.get('/metodos-pago', authenticateToken, requireRole('CLIENTE'), getMisMetodosPago);

/**
 * @route   POST /api/cliente-portal/metodos-pago
 * @desc    Agregar nuevo método de pago
 * @access  Private (CLIENTE)
 */
router.post('/metodos-pago', authenticateToken, requireRole('CLIENTE'), agregarMetodoPago);

/**
 * @route   PUT /api/cliente-portal/metodos-pago/:id
 * @desc    Actualizar método de pago
 * @access  Private (CLIENTE)
 */
router.put('/metodos-pago/:id', authenticateToken, requireRole('CLIENTE'), actualizarMetodoPago);

/**
 * @route   DELETE /api/cliente-portal/metodos-pago/:id
 * @desc    Eliminar método de pago
 * @access  Private (CLIENTE)
 */
router.delete('/metodos-pago/:id', authenticateToken, requireRole('CLIENTE'), eliminarMetodoPago);

/**
 * @route   GET /api/cliente-portal/configuracion-pagos
 * @desc    Obtener configuración de pagos de la empresa (QR, cuentas)
 * @access  Private (CLIENTE)
 */
router.get('/configuracion-pagos', authenticateToken, requireRole('CLIENTE'), getConfiguracionPagos);

export default router;
