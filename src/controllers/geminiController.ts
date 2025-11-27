import { Request, Response } from 'express';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { Producto, Venta, DetalleVenta, Cliente, ClienteUsuario } from '../models';
import Pedido from '../models/Pedido';
import DetallePedido from '../models/DetallePedido';
import { Op, QueryTypes } from 'sequelize';
import sequelize from '../config/database';

// Inicializar Gemini
// Nota: El SDK puede usar v1beta por defecto, pero los modelos pueden estar en v1
// Si hay problemas, verifica la versión del SDK y los modelos disponibles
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

    // Validación de API key se hace más abajo para mejor manejo de errores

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

        // Obtener productos más vendidos (top 10) usando consulta SQL directa
        const productosMasVendidos = await sequelize.query(`
          SELECT 
            p.id,
            p.nombre,
            p.codigo_interno,
            p.precio_venta,
            SUM(dv.cantidad) as total_vendido
          FROM detalle_ventas dv
          INNER JOIN productos p ON dv.producto_id = p.id
          INNER JOIN ventas v ON dv.venta_id = v.id
          WHERE p.activo = true AND v.estado = 'PROCESADA'
          GROUP BY p.id, p.nombre, p.codigo_interno, p.precio_venta
          ORDER BY total_vendido DESC
          LIMIT 10
        `, {
          type: QueryTypes.SELECT
        }) as any[];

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

        // Construir lista de productos más vendidos
        let productosMasVendidosTexto = 'No hay datos de ventas disponibles';
        if (productosMasVendidos && productosMasVendidos.length > 0) {
          productosMasVendidosTexto = productosMasVendidos.map((pv: any, index: number) => {
            const nombre = pv.nombre || 'Producto';
            const codigo = pv.codigo_interno || 'N/A';
            const totalVendido = Number(pv.total_vendido || 0);
            const precio = Number(pv.precio_venta || 0).toFixed(2);
            return `${index + 1}. ${nombre} (${codigo}): ${totalVendido} unidades vendidas - Precio: S/ ${precio}`;
          }).join('\n');
        }

        contexto = `
CONTEXTO DEL SISTEMA KARDEX:
Eres un asistente virtual de KARDEX, un sistema de gestión de ventas e inventario.
El cliente actual es: ${(clienteUsuario as any).cliente?.nombre || 'Cliente'}

PRODUCTOS MÁS VENDIDOS (Top 10):
${productosMasVendidosTexto}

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
- Si preguntan por productos más vendidos, usa la lista de PRODUCTOS MÁS VENDIDOS
- Si preguntan por un producto específico, busca en la lista de PRODUCTOS DISPONIBLES
- Si preguntan por el estado de un pedido, consulta los pedidos recientes
- Si no tienes información, sugiere contactar soporte
- Usa emojis para hacer la conversación más amigable
- Mantén respuestas concisas pero útiles
- Cuando menciones productos más vendidos, incluye el número de unidades vendidas
`;
      }
    }

    // Validar API key
    if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY.trim() === '') {
      res.status(500).json({
        success: false,
        message: 'API Key de Gemini no configurada correctamente'
      });
      return;
    }

    // Configurar el modelo
    // El SDK @google/generative-ai v0.21.0 usa v1beta por defecto
    // Los modelos disponibles pueden variar. Intentamos con modelos comunes
    // Si todos fallan, puede ser necesario actualizar el SDK o verificar la API key
    const model = genAI.getGenerativeModel({ 
      model: 'gemini-1.5-flash',
      generationConfig: {
        maxOutputTokens: 1000,
        temperature: 0.7,
      },
    });

    // Preparar historial de chat en formato correcto para Gemini
    const chatHistory: any[] = [];
    if (history && Array.isArray(history) && history.length > 0) {
      for (const msg of history) {
        if (msg.role === 'user' || msg.role === 'model') {
          chatHistory.push({
            role: msg.role === 'user' ? 'user' : 'model',
            parts: [{ text: String(msg.parts || '') }]
          });
        }
      }
    }

    // Construir el prompt con contexto
    let prompt = message;
    if (contexto) {
      prompt = `${contexto}\n\nPREGUNTA DEL CLIENTE: ${message}`;
    }

    try {
      // Si hay historial, iniciar chat con historial
      let result;
      if (chatHistory.length > 0) {
        const chat = model.startChat({
          history: chatHistory,
        });
        result = await chat.sendMessage(prompt);
      } else {
        // Si no hay historial, enviar mensaje directo
        result = await model.generateContent(prompt);
      }

      const response = await result.response;
      const text = response.text();

      if (!text || text.trim() === '') {
        throw new Error('La respuesta de Gemini está vacía');
      }

      res.json({
        success: true,
        data: {
          message: text,
          role: 'model'
        }
      });
    } catch (geminiError: any) {
      console.error('Error específico de Gemini:', {
        message: geminiError?.message,
        status: geminiError?.status,
        statusText: geminiError?.statusText,
        error: geminiError
      });

      // Si el modelo no está disponible, el problema puede ser:
      // 1. El SDK está usando v1beta y los modelos no están disponibles ahí
      // 2. La API key no tiene acceso a esos modelos
      // 3. Necesita actualizar el SDK a una versión más reciente
      if (geminiError?.status === 404 && geminiError?.message?.includes('not found')) {
        console.error('❌ Modelo no disponible. Posibles causas:');
        console.error('1. El SDK está usando v1beta y los modelos no están disponibles');
        console.error('2. La API key no tiene acceso a los modelos');
        console.error('3. Necesita actualizar @google/generative-ai a una versión más reciente');
        console.error('Error completo:', geminiError?.message);
        
        // Intentar con modelo alternativo como último recurso
        try {
          console.log('Intentando con modelo alternativo: gemini-1.5-pro');
          const fallbackModel = genAI.getGenerativeModel({ 
            model: 'gemini-1.5-pro',
            generationConfig: {
              maxOutputTokens: 1000,
              temperature: 0.7,
            },
          });

          let fallbackResult;
          if (chatHistory.length > 0) {
            const chat = fallbackModel.startChat({
              history: chatHistory,
            });
            fallbackResult = await chat.sendMessage(prompt);
          } else {
            fallbackResult = await fallbackModel.generateContent(prompt);
          }

          const fallbackResponse = await fallbackResult.response;
          const fallbackText = fallbackResponse.text();

          if (fallbackText && fallbackText.trim() !== '') {
            console.log('✅ Modelo alternativo funcionó');
            res.json({
              success: true,
              data: {
                message: fallbackText,
                role: 'model'
              }
            });
            return;
          }
        } catch (fallbackError: any) {
          console.error('❌ Modelo alternativo también falló:', fallbackError?.message);
        }
      }

      // Mensajes de error más específicos
      let errorMessage = 'Error al procesar la consulta con el asistente';
      
      if (geminiError?.message?.includes('API key')) {
        errorMessage = 'Error de autenticación con Gemini. Por favor contacta a soporte.';
      } else if (geminiError?.message?.includes('quota') || geminiError?.message?.includes('limit')) {
        errorMessage = 'Límite de consultas alcanzado. Por favor intenta más tarde.';
      } else if (geminiError?.message?.includes('safety')) {
        errorMessage = 'La consulta fue bloqueada por filtros de seguridad. Por favor reformula tu pregunta.';
      } else if (geminiError?.status === 404) {
        errorMessage = 'El modelo de IA no está disponible. Por favor contacta a soporte para verificar la configuración.';
      }

      res.status(500).json({
        success: false,
        message: errorMessage,
        error: process.env.NODE_ENV === 'development' ? geminiError?.message : undefined
      });
    }
  } catch (error: any) {
    console.error('Error general en chat con Gemini:', {
      message: error?.message,
      stack: error?.stack,
      error
    });
    
    res.status(500).json({
      success: false,
      message: 'Error al procesar la consulta. Por favor intenta de nuevo.',
      error: process.env.NODE_ENV === 'development' ? error?.message : undefined
    });
  }
};

/**
 * Obtener sugerencias rápidas basadas en el contexto
 */
export const getSugerencias = async (req: Request, res: Response): Promise<void> => {
  try {
    const usuarioId = (req as any).user?.id;
    
    // Sugerencias personalizadas según el contexto del usuario
    let sugerencias = [
      '¿Cuáles son los productos más vendidos?',
      '¿Cuál es el estado de mi último pedido?',
      '¿Tienen productos en oferta?',
      '¿Cómo puedo hacer un pedido?',
      '¿Cuál es mi historial de compras?',
      '¿Qué productos tienen disponible?',
      '¿Cómo puedo contactar con soporte?'
    ];

    // Si el usuario tiene cliente asociado, agregar sugerencias personalizadas
    if (usuarioId) {
      try {
        const clienteUsuario = await ClienteUsuario.findOne({
          where: { usuario_id: usuarioId },
          include: [{ model: Cliente, as: 'cliente' }]
        });

        if (clienteUsuario) {
          // Agregar sugerencias específicas del cliente
          sugerencias = [
            '¿Cuáles son los productos más vendidos?',
            '¿Cuál es el estado de mi último pedido?',
            '¿Qué productos recomiendas?',
            '¿Cómo puedo hacer un pedido?',
            '¿Cuál es mi historial de compras?',
            '¿Tienen productos en stock?',
            '¿Cómo puedo pagar mi pedido?'
          ];
        }
      } catch (contextError) {
        console.error('Error al obtener contexto para sugerencias:', contextError);
        // Continuar con sugerencias por defecto
      }
    }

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

