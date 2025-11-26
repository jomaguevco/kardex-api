import { Request, Response } from 'express';
import { Resena, Usuario, Producto } from '../models';
import { Op } from 'sequelize';
import sequelize from '../config/database';

// Crear una nueva reseña
export const crearResena = async (req: Request, res: Response): Promise<void> => {
  try {
    const usuarioId = (req as any).user?.id;
    const { producto_id, puntuacion, comentario } = req.body;

    if (!usuarioId) {
      res.status(401).json({ message: 'No autorizado' });
      return;
    }

    if (!producto_id || !puntuacion) {
      res.status(400).json({ message: 'producto_id y puntuacion son requeridos' });
      return;
    }

    if (puntuacion < 1 || puntuacion > 5) {
      res.status(400).json({ message: 'La puntuación debe estar entre 1 y 5' });
      return;
    }

    // Verificar que el producto existe
    const producto = await Producto.findByPk(producto_id);
    if (!producto) {
      res.status(404).json({ message: 'Producto no encontrado' });
      return;
    }

    // Verificar si el usuario ya dejó una reseña para este producto
    const resenaExistente = await Resena.findOne({
      where: { usuario_id: usuarioId, producto_id }
    });

    if (resenaExistente) {
      // Actualizar la reseña existente
      await resenaExistente.update({ puntuacion, comentario });
      
      const resenaActualizada = await Resena.findByPk(resenaExistente.id, {
        include: [
          {
            model: Usuario,
            as: 'usuario',
            attributes: ['id', 'nombre_completo', 'foto_perfil']
          }
        ]
      });

      res.status(200).json({
        message: 'Reseña actualizada exitosamente',
        data: resenaActualizada
      });
      return;
    }

    // Crear nueva reseña
    const nuevaResena = await Resena.create({
      usuario_id: usuarioId,
      producto_id,
      puntuacion,
      comentario
    });

    const resenaConUsuario = await Resena.findByPk(nuevaResena.id, {
      include: [
        {
          model: Usuario,
          as: 'usuario',
          attributes: ['id', 'nombre_completo', 'foto_perfil']
        }
      ]
    });

    res.status(201).json({
      message: 'Reseña creada exitosamente',
      data: resenaConUsuario
    });
  } catch (error) {
    console.error('Error al crear reseña:', error);
    res.status(500).json({ message: 'Error al crear la reseña' });
  }
};

// Obtener reseñas de un producto
export const getResenasPorProducto = async (req: Request, res: Response): Promise<void> => {
  try {
    const { productoId } = req.params;
    const { page = '1', limit = '10' } = req.query;

    const offset = (parseInt(page as string) - 1) * parseInt(limit as string);

    const { count, rows: resenas } = await Resena.findAndCountAll({
      where: { producto_id: productoId },
      include: [
        {
          model: Usuario,
          as: 'usuario',
          attributes: ['id', 'nombre_completo', 'foto_perfil']
        }
      ],
      order: [['fecha_creacion', 'DESC']],
      limit: parseInt(limit as string),
      offset
    });

    // Calcular promedio de puntuación
    const promedioResult = await Resena.findOne({
      where: { producto_id: productoId },
      attributes: [
        [sequelize.fn('AVG', sequelize.col('puntuacion')), 'promedio'],
        [sequelize.fn('COUNT', sequelize.col('id')), 'total']
      ],
      raw: true
    }) as any;

    const promedio = promedioResult?.promedio ? parseFloat(promedioResult.promedio).toFixed(1) : '0';
    const totalResenas = promedioResult?.total || 0;

    // Distribución de puntuaciones
    const distribucion = await Resena.findAll({
      where: { producto_id: productoId },
      attributes: [
        'puntuacion',
        [sequelize.fn('COUNT', sequelize.col('id')), 'cantidad']
      ],
      group: ['puntuacion'],
      raw: true
    }) as any[];

    const distribucionMap: { [key: number]: number } = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    distribucion.forEach((d: any) => {
      distribucionMap[d.puntuacion] = parseInt(d.cantidad);
    });

    res.json({
      data: resenas,
      pagination: {
        total: count,
        page: parseInt(page as string),
        limit: parseInt(limit as string),
        totalPages: Math.ceil(count / parseInt(limit as string))
      },
      estadisticas: {
        promedio: parseFloat(promedio),
        totalResenas,
        distribucion: distribucionMap
      }
    });
  } catch (error) {
    console.error('Error al obtener reseñas:', error);
    res.status(500).json({ message: 'Error al obtener las reseñas' });
  }
};

// Obtener reseña del usuario actual para un producto
export const getMiResena = async (req: Request, res: Response): Promise<void> => {
  try {
    const usuarioId = (req as any).user?.id;
    const { productoId } = req.params;

    if (!usuarioId) {
      res.status(401).json({ message: 'No autorizado' });
      return;
    }

    const resena = await Resena.findOne({
      where: { usuario_id: usuarioId, producto_id: productoId }
    });

    res.json({ data: resena });
  } catch (error) {
    console.error('Error al obtener mi reseña:', error);
    res.status(500).json({ message: 'Error al obtener la reseña' });
  }
};

// Eliminar reseña
export const eliminarResena = async (req: Request, res: Response): Promise<void> => {
  try {
    const usuarioId = (req as any).user?.id;
    const { id } = req.params;

    if (!usuarioId) {
      res.status(401).json({ message: 'No autorizado' });
      return;
    }

    const resena = await Resena.findByPk(id);

    if (!resena) {
      res.status(404).json({ message: 'Reseña no encontrada' });
      return;
    }

    // Solo el autor puede eliminar su reseña
    if (resena.usuario_id !== usuarioId) {
      res.status(403).json({ message: 'No tienes permiso para eliminar esta reseña' });
      return;
    }

    await resena.destroy();

    res.json({ message: 'Reseña eliminada exitosamente' });
  } catch (error) {
    console.error('Error al eliminar reseña:', error);
    res.status(500).json({ message: 'Error al eliminar la reseña' });
  }
};

