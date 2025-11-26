import { Router } from 'express';
import {
  crearResena,
  getResenasPorProducto,
  getMiResena,
  eliminarResena
} from '../controllers/resenaController';
import { authenticateToken as authMiddleware } from '../middleware/auth';

const router = Router();

// Rutas públicas
router.get('/producto/:productoId', getResenasPorProducto);

// Rutas protegidas
router.post('/', authMiddleware, crearResena);
router.get('/mi-resena/:productoId', authMiddleware, getMiResena);
router.delete('/:id', authMiddleware, eliminarResena);

export default router;

