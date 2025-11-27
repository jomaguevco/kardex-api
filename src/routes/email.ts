import { Router } from 'express';
import { sendNewsletter, getEmailStats, sendTestEmail } from '../controllers/emailController';
import { authenticateToken } from '../middleware/auth';

const router = Router();

// Todas las rutas requieren autenticación
router.use(authenticateToken);

// GET /api/email/stats - Obtener estadísticas de destinatarios
router.get('/stats', getEmailStats);

// POST /api/email/newsletter - Enviar newsletter a clientes
router.post('/newsletter', sendNewsletter);

// POST /api/email/test - Enviar email de prueba
router.post('/test', sendTestEmail);

export default router;

