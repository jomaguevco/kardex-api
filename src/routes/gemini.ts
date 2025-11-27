import { Router } from 'express';
import { chat, getSugerencias } from '../controllers/geminiController';
import { authenticateToken } from '../middleware/auth';

const router = Router();

// Todas las rutas requieren autenticación
router.use(authenticateToken);

// POST /api/gemini/chat - Enviar mensaje al chat
router.post('/chat', chat);

// GET /api/gemini/sugerencias - Obtener sugerencias rápidas
router.get('/sugerencias', getSugerencias);

export default router;

