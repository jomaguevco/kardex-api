import { Request, Response } from 'express';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { Producto, Venta, DetalleVenta, Cliente, ClienteUsuario } from '../models';
import Pedido from '../models/Pedido';
import DetallePedido from '../models/DetallePedido';
import { Op } from 'sequelize';

// Inicializar Gemini
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || '');

interface ChatMessage {
  role: 'user' | 'model';
  parts: string;
}

/**
 * Chat con Gemini AI - Conectado a la base de datos del cliente
 */
export const chat = async (req: Request, res: Response): Promise<void> => {
  try {
    const { message, history = [] } = req.body;
    const usuarioId = (req as any).user?.id;

    if (!message) {
      res.status(400).json({
        success: false,
        message: 'El mensaje es requerido'
      });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        success: false,
        message: 'API Key de Gemini no configurada'
      });
      return;
    }

    // Obtener contexto del usuario
    let contexto = '';
    
    if (usuarioId) {
      // Buscar cliente asociado
      const clienteUsuario = await ClienteUsuario.findOne({
        where: { usuario_id: usuarioId },
        include: [{ model: Cliente, as: 'cliente' }]
      });

      if (clienteUsuario) {
        const clienteId = clienteUsuario.cliente_id;

        // Obtener productos disponibles (top 20)
        const productos = await Producto.findAll({
          where: { activo: true },
          attributes: ['id', 'nombre', 'codigo_interno', 'precio_venta', 'stock_actual'],
          limit: 20,
          order: [['nombre', 'ASC']]
        });

        // Obtener pedidos del cliente (últimos 5)
        const pedidos = await Pedido.findAll({
          where: { cliente_id: clienteId },
          include: [{
            model: DetallePedido,
            as: 'detalles',
            include: [{ model: Producto, as: 'producto', attributes: ['nombre'] }]
          }],
          order: [['fecha_pedido', 'DESC']],
          limit: 5
        });

        // Obtener compras/ventas del cliente (últimas 5)
        const compras = await Venta.findAll({
          where: { 
            cliente_id: clienteId,
            estado: 'PROCESADA'
          },
          include: [{
            model: DetalleVenta,
            as: 'detalles',
            include: [{ model: Producto, as: 'producto', attributes: ['nombre'] }]
          }],
          order: [['fecha_venta', 'DESC']],
          limit: 5
        });

        contexto = `
CONTEXTO DEL SISTEMA KARDEX:
Eres un asistente virtual de KARDEX, un sistema de gestión de ventas e inventario.
El cliente actual es: ${(clienteUsuario as any).cliente?.nombre || 'Cliente'}

PRODUCTOS DISPONIBLES (muestra de ${productos.length}):
${productos.map(p => `- ${p.nombre} (${p.codigo_interno}): S/ ${Number(p.precio_venta).toFixed(2)} - Stock: ${p.stock_actual}`).join('\n')}

PEDIDOS RECIENTES DEL CLIENTE:
${pedidos.length > 0 ? pedidos.map(p => 
  `- Pedido #${(p as any).numero_pedido} (${(p as any).estado}): S/ ${Number((p as any).total).toFixed(2)} - ${new Date((p as any).fecha_pedido).toLocaleDateString('es-PE')}`
).join('\n') : 'No hay pedidos recientes'}

HISTORIAL DE COMPRAS:
${compras.length > 0 ? compras.map(c => 
  `- Factura ${(c as any).numero_factura}: S/ ${Number((c as any).total).toFixed(2)} - ${new Date((c as any).fecha_venta).toLocaleDateString('es-PE')}`
).join('\n') : 'No hay compras registradas'}

INSTRUCCIONES:
- Responde siempre en español
- Sé amable y profesional
- Ayuda con consultas sobre productos, pedidos y compras
- Si preguntan por un producto específico, busca en la lista
- Si preguntan por el estado de un pedido, consulta los pedidos recientes
- Si no tienes información, sugiere contactar soporte
- Usa emojis para hacer la conversación más amigable
- Mantén respuestas concisas pero útiles
`;
      }
    }

    // Configurar el modelo
    const model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });

    // Preparar historial de chat
    const chatHistory = history.map((msg: ChatMessage) => ({
      role: msg.role,
      parts: [{ text: msg.parts }]
    }));

    // Iniciar chat con historial
    const chat = model.startChat({
      history: chatHistory,
      generationConfig: {
        maxOutputTokens: 500,
        temperature: 0.7,
      },
    });

    // Enviar mensaje con contexto
    const prompt = contexto ? `${contexto}\n\nPREGUNTA DEL CLIENTE: ${message}` : message;
    const result = await chat.sendMessage(prompt);
    const response = await result.response;
    const text = response.text();

    res.json({
      success: true,
      data: {
        message: text,
        role: 'model'
      }
    });
  } catch (error: any) {
    console.error('Error en chat con Gemini:', error);
    res.status(500).json({
      success: false,
      message: 'Error al procesar la consulta',
      error: error?.message
    });
  }
};

/**
 * Obtener sugerencias rápidas basadas en el contexto
 */
export const getSugerencias = async (req: Request, res: Response): Promise<void> => {
  try {
    const usuarioId = (req as any).user?.id;
    
    const sugerencias = [
      '¿Cuáles son los productos más vendidos?',
      '¿Cuál es el estado de mi último pedido?',
      '¿Tienen productos en oferta?',
      '¿Cómo puedo hacer un pedido?',
      '¿Cuál es mi historial de compras?'
    ];

    res.json({
      success: true,
      data: sugerencias
    });
  } catch (error: any) {
    console.error('Error al obtener sugerencias:', error);
    res.status(500).json({
      success: false,
      message: 'Error al obtener sugerencias'
    });
  }
};

