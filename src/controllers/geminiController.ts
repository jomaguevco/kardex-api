import { Request, Response } from 'express';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { Producto, Venta, DetalleVenta, Cliente, ClienteUsuario } from '../models';
import Pedido from '../models/Pedido';
import DetallePedido from '../models/DetallePedido';
import { Op, QueryTypes } from 'sequelize';
import sequelize from '../config/database';
import axios from 'axios';

// Inicializar Gemini
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || '');
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
const GEMINI_API_URL = 'https://generativelanguage.googleapis.com/v1';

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

INSTRUCCIONES IMPORTANTES DE FORMATO:
- Responde SIEMPRE en español
- NO uses markdown (NO uses asteriscos *, guiones -, ni otros símbolos de formato)
- NO uses listas con asteriscos o guiones
- Escribe el texto de forma natural y legible, usando saltos de línea simples
- Usa emojis de forma moderada para hacer la conversación más amigable
- Sé amable y profesional
- Responde de forma completa y detallada, sin cortar la respuesta
- Cuando menciones productos, usa este formato: "Nombre del Producto (Código): Precio - Stock disponible"
- Cuando hagas cálculos, muestra el total claramente al final
- Si mencionas múltiples productos, sepáralos con saltos de línea, NO uses listas con símbolos

INSTRUCCIONES DE CONTENIDO:
- Ayuda con consultas sobre productos, pedidos y compras
- Si preguntan por productos más vendidos, usa la lista de PRODUCTOS MÁS VENDIDOS
- Si preguntan por un producto específico, busca en la lista de PRODUCTOS DISPONIBLES
- Si preguntan por el estado de un pedido, consulta los pedidos recientes
- Si no tienes información, sugiere contactar soporte
- Mantén respuestas completas y útiles
- Cuando menciones productos más vendidos, incluye el número de unidades vendidas
- Si el cliente pide un presupuesto, calcula el total correctamente y muéstralo claramente al final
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

    // Usar API REST directamente para evitar problemas con v1beta del SDK
    // La API v1 tiene mejor soporte para los modelos actuales

    // Preparar historial de chat en formato correcto para Gemini API REST
    const contents: any[] = [];
    if (history && Array.isArray(history) && history.length > 0) {
      for (const msg of history) {
        if (msg.role === 'user' || msg.role === 'model') {
          contents.push({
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

    // Agregar el mensaje actual
    contents.push({
      role: 'user',
      parts: [{ text: prompt }]
    });

    try {
      // Usar API REST directamente con v1
      // Modelos actualizados: usar modelos más recientes disponibles
      // Orden: intentar primero los más recientes, luego fallbacks
      const modelsToTry = [
        'gemini-2.0-flash-exp',  // Modelo experimental más reciente
        'gemini-1.5-flash-latest', // Versión latest de flash
        'gemini-1.5-pro-latest',   // Versión latest de pro
        'gemini-1.5-flash',        // Fallback
        'gemini-1.5-pro',          // Fallback
        'gemini-pro'               // Último fallback
      ];
      
      let lastError: any = null;
      
      for (const modelName of modelsToTry) {
        try {
          console.log(`🔄 Intentando con modelo: ${modelName}`);
          
          const response = await axios.post(
            `${GEMINI_API_URL}/models/${modelName}:generateContent?key=${GEMINI_API_KEY}`,
            {
              contents: contents,
              generationConfig: {
                maxOutputTokens: 2048,
                temperature: 0.7,
              }
            },
            {
              headers: {
                'Content-Type': 'application/json',
              },
              timeout: 30000
            }
          );

          if (response.data && response.data.candidates && response.data.candidates[0]) {
            const text = response.data.candidates[0].content?.parts?.[0]?.text;
            
            if (text && text.trim() !== '') {
              console.log(`✅ Modelo ${modelName} funcionó correctamente`);
              res.json({
                success: true,
                data: {
                  message: text,
                  role: 'model'
                }
              });
              return;
            }
          }
        } catch (apiError: any) {
          const errorMsg = apiError?.response?.data?.error?.message || apiError?.message;
          console.warn(`❌ Modelo ${modelName} falló:`, apiError?.response?.status, errorMsg);
          lastError = apiError;
          
          // Si no es 404, no intentar otros modelos
          if (apiError?.response?.status !== 404) {
            throw apiError;
          }
          
          // Si es 404 y no es el último modelo, continuar
          if (modelName !== modelsToTry[modelsToTry.length - 1]) {
            continue;
          }
        }
      }
      
      // Si llegamos aquí, todos los modelos fallaron con 404
      // Intentar listar modelos disponibles para diagnóstico
      try {
        console.log('🔍 Intentando listar modelos disponibles...');
        const listResponse = await axios.get(
          `${GEMINI_API_URL}/models?key=${GEMINI_API_KEY}`,
          {
            headers: {
              'Content-Type': 'application/json',
            },
            timeout: 10000
          }
        );
        
        if (listResponse.data && listResponse.data.models) {
          const availableModels = listResponse.data.models
            .filter((m: any) => m.supportedGenerationMethods?.includes('generateContent'))
            .map((m: any) => m.name?.replace('models/', '') || m.name)
            .slice(0, 5);
          
          console.log('📋 Modelos disponibles:', availableModels);
          
          // Intentar con el primer modelo disponible
          if (availableModels.length > 0) {
            const firstAvailable = availableModels[0];
            console.log(`🔄 Intentando con modelo disponible: ${firstAvailable}`);
            
            const response = await axios.post(
              `${GEMINI_API_URL}/models/${firstAvailable}:generateContent?key=${GEMINI_API_KEY}`,
              {
                contents: contents,
                generationConfig: {
                  maxOutputTokens: 1000,
                  temperature: 0.7,
                }
              },
              {
                headers: {
                  'Content-Type': 'application/json',
                },
                timeout: 30000
              }
            );

            if (response.data && response.data.candidates && response.data.candidates[0]) {
              const text = response.data.candidates[0].content?.parts?.[0]?.text;
              
              if (text && text.trim() !== '') {
                console.log(`✅ Modelo ${firstAvailable} funcionó correctamente`);
                res.json({
                  success: true,
                  data: {
                    message: text,
                    role: 'model'
                  }
                });
                return;
              }
            }
          }
        }
      } catch (listError: any) {
        console.error('❌ Error al listar modelos:', listError?.message);
      }
      
      throw lastError || new Error('Todos los modelos fallaron');
    } catch (geminiError: any) {
      console.error('Error específico de Gemini:', {
        message: geminiError?.message,
        status: geminiError?.status,
        statusText: geminiError?.statusText,
        error: geminiError
      });

      // El error ya fue manejado en el loop de modelos
      // Si llegamos aquí, todos los modelos fallaron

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

