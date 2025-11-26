import { Router } from 'express';
import {
  googleAuth,
  googleCallback,
  checkOAuthStatus,
  linkOAuthAccount,
  unlinkOAuthAccount,
  loginWithOAuthToken
} from '../controllers/oauthController';
import { authenticateToken as authMiddleware } from '../middleware/auth';

const router = Router();

// Verificar qué proveedores están habilitados
router.get('/status', checkOAuthStatus);

// Login con token OAuth del frontend (Google Sign-In del lado del cliente)
router.post('/token', loginWithOAuthToken);

// Rutas de Google OAuth (autenticación del lado del servidor)
router.get('/google', googleAuth);
router.get('/google/callback', googleCallback);

// Vincular/Desvincular cuentas OAuth (requiere autenticación)
router.post('/link', authMiddleware, linkOAuthAccount);
router.delete('/unlink', authMiddleware, unlinkOAuthAccount);

export default router;

