import { Router, Request, Response, NextFunction } from 'express';
import { 
  login, 
  register, 
  getProfile, 
  requestPasswordReset, 
  resetPassword, 
  changePassword, 
  actualizarPerfil, 
  uploadFotoPerfil,
  eliminarFotoPerfil, 
  actualizarPreferencias,
  registerCliente,
  getPermissions
} from '../controllers/authController';
import { authenticateToken } from '../middleware/auth';
import { validate } from '../middleware/validation';
import upload from '../middleware/upload';
import Joi from 'joi';

const router = Router();

// Esquemas de validación
const loginSchema = Joi.object({
  nombre_usuario: Joi.string().min(3).max(50).required(),
  contrasena: Joi.string().min(6).required()
});

const registerSchema = Joi.object({
  nombre_usuario: Joi.string().min(3).max(50).required(),
  nombre_completo: Joi.string().min(2).max(200).required(),
  email: Joi.string().email().required(),
  contrasena: Joi.string().min(6).required(),
  rol: Joi.string().valid('ADMINISTRADOR', 'VENDEDOR', 'ALMACENERO', 'CONTADOR').optional()
});

const requestPasswordResetSchema = Joi.object({
  email: Joi.string().email().optional(),
  nombre_usuario: Joi.string().min(3).max(50).optional()
}).or('email', 'nombre_usuario');

const resetPasswordSchema = Joi.object({
  token: Joi.string().required(),
  nueva_contrasena: Joi.string().min(6).required()
});

const changePasswordSchema = Joi.object({
  contrasena_actual: Joi.string().min(6).required(),
  nueva_contrasena: Joi.string().min(6).required()
});

const actualizarPerfilSchema = Joi.object({
  nombre_completo: Joi.string().min(2).max(200).required(),
  email: Joi.string().email().optional().allow(''),
  telefono: Joi.string().max(20).optional().allow('')
});

const actualizarPreferenciasSchema = Joi.object({
  preferencias: Joi.object().required()
});

const registerClienteSchema = Joi.object({
  nombre: Joi.string().min(2).max(200).required(),
  email: Joi.string().email().required(),
  telefono: Joi.string().max(20).optional(),
  tipo_documento: Joi.string().valid('RUC', 'DNI', 'CE', 'PASAPORTE').optional(),
  numero_documento: Joi.string().min(8).max(11).required(),
  direccion: Joi.string().max(500).optional(),
  contrasena: Joi.string().min(6).required()
});

// Rutas
router.post('/login', validate(loginSchema), login);
router.post('/register', validate(registerSchema), register);
router.get('/profile', authenticateToken, getProfile);
router.post('/forgot-password', validate(requestPasswordResetSchema), requestPasswordReset);
router.post('/reset-password', validate(resetPasswordSchema), resetPassword);
router.post('/change-password', authenticateToken, validate(changePasswordSchema), changePassword);

// Nuevas rutas de perfil
router.put('/perfil', authenticateToken, validate(actualizarPerfilSchema), actualizarPerfil);
router.post('/upload-foto', authenticateToken, upload.single('foto'), (req, res, next): void => {
  // Manejar errores de multer
  const multerError = (req as any).fileValidationError || (req as any).multerError;
  if (multerError) {
    if (multerError.code === 'LIMIT_FILE_SIZE') {
      res.status(400).json({
        success: false,
        message: 'El archivo es demasiado grande. El tamaño máximo es 5MB'
      });
      return;
    }
    if (multerError.code === 'LIMIT_UNEXPECTED_FILE') {
      res.status(400).json({
        success: false,
        message: 'Campo de archivo inesperado'
      });
      return;
    }
    if (multerError.message && multerError.message.includes('Solo se permiten archivos de imagen')) {
      res.status(400).json({
        success: false,
        message: 'Solo se permiten archivos de imagen (jpeg, jpg, png, gif, webp)'
      });
      return;
    }
    res.status(400).json({
      success: false,
      message: multerError.message || 'Error al procesar el archivo'
    });
    return;
  }
  next();
}, uploadFotoPerfil);
router.delete('/eliminar-foto', authenticateToken, eliminarFotoPerfil);
router.put('/preferencias', authenticateToken, validate(actualizarPreferenciasSchema), actualizarPreferencias);

// Registro público de cliente
router.post('/register-cliente', validate(registerClienteSchema), registerCliente);

// Obtener permisos del usuario
router.get('/permissions', authenticateToken, getPermissions);

export default router;

