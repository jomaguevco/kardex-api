import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { config } from '../config';
import Usuario from '../models/Usuario';
import PasswordResetToken from '../models/PasswordResetToken';
import { Cliente, ClienteUsuario } from '../models';
import { getRolePermissions } from '../middleware/permissions';
import sequelize from '../config/database';
import { uploadToCloudinary, deleteFromCloudinary, extractPublicIdFromUrl, isCloudinaryConfigured } from '../services/cloudinaryService';
import emailService from '../services/emailService';

export const login = async (req: Request, res: Response): Promise<void> => {
  try {
    const { nombre_usuario, contrasena } = req.body;

    // Buscar usuario por nombre_usuario
    const usuario = await Usuario.findOne({ where: { nombre_usuario } });
    
    if (!usuario) {
      res.status(401).json({ message: 'Credenciales inválidas' });
      return;
    }

    // Verificar contraseña (en la BD está hasheada con SHA256)
    const hashedPassword = require('crypto').createHash('sha256').update(contrasena).digest('hex');
    const isPasswordValid = usuario.contrasena === hashedPassword;
    
    if (!isPasswordValid) {
      res.status(401).json({ message: 'Credenciales inválidas' });
      return;
    }

    // Verificar si el usuario está activo
    if (!usuario.activo) {
      res.status(401).json({ message: 'Usuario inactivo' });
      return;
    }

    // Actualizar último acceso
    await usuario.update({ fecha_ultimo_acceso: new Date() });

    // Generar token JWT
    const token = jwt.sign(
      {
        id: usuario.id,
        nombre_usuario: usuario.nombre_usuario,
        nombre: usuario.nombre_completo,
        rol: usuario.rol
      },
      config.jwt.secret,
      { expiresIn: '24h' }
    );

    // Obtener permisos del rol
    const permisos = getRolePermissions(usuario.rol as any);

    res.json({
      success: true,
      message: 'Login exitoso',
      data: {
        token,
        user: {
          id: usuario.id,
          nombre_completo: usuario.nombre_completo,
          nombre_usuario: usuario.nombre_usuario,
          email: usuario.email,
          telefono: usuario.telefono,
          rol: usuario.rol,
          es_cliente_publico: usuario.es_cliente_publico,
          foto_perfil: usuario.foto_perfil,
          preferencias: usuario.preferencias
        },
        permisos
      }
    });
  } catch (error) {
    console.error('Error en login:', error);
    res.status(500).json({ message: 'Error interno del servidor' });
  }
};

export const register = async (req: Request, res: Response): Promise<void> => {
  try {
    const { nombre_usuario, nombre_completo, email, contrasena, rol } = req.body;

    // Verificar si el usuario ya existe
    const existingUser = await Usuario.findOne({ where: { nombre_usuario } });
    
    if (existingUser) {
      res.status(400).json({ message: 'El usuario ya existe' });
      return;
    }

    // Hash de la contraseña con SHA2 (como en la BD)
    const hashedPassword = require('crypto').createHash('sha256').update(contrasena).digest('hex');

    // Crear nuevo usuario
    const usuario = await Usuario.create({
      nombre_usuario,
      nombre_completo,
      email,
      contrasena: hashedPassword,
      rol: rol || 'VENDEDOR'
    });

    res.status(201).json({
      success: true,
      message: 'Usuario creado exitosamente',
      data: {
        id: usuario.id,
        nombre: usuario.nombre_completo,
        email: usuario.email,
        rol: usuario.rol
      }
    });
  } catch (error) {
    console.error('Error en registro:', error);
    res.status(500).json({ message: 'Error interno del servidor' });
  }
};

export const getProfile = async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = (req as any).user.id;
    
    const usuario = await Usuario.findByPk(userId, {
      attributes: { exclude: ['contrasena'] }
    });

    if (!usuario) {
      res.status(404).json({ message: 'Usuario no encontrado' });
      return;
    }

    res.json({
      success: true,
      data: usuario
    });
  } catch (error) {
    console.error('Error al obtener perfil:', error);
    res.status(500).json({ message: 'Error interno del servidor' });
  }
};

export const requestPasswordReset = async (req: Request, res: Response): Promise<void> => {
  try {
    const { email, nombre_usuario } = req.body;

    // Buscar usuario por email o nombre_usuario
    const whereClause: any = {};
    if (email) {
      whereClause.email = email;
    } else if (nombre_usuario) {
      whereClause.nombre_usuario = nombre_usuario;
    } else {
      res.status(400).json({ 
        success: false,
        message: 'Debe proporcionar email o nombre de usuario' 
      });
      return;
    }

    const usuario = await Usuario.findOne({ where: whereClause });

    if (!usuario) {
      // Por seguridad, no revelamos si el usuario existe o no
      res.json({
        success: true,
        message: 'Si el usuario existe, se enviará un enlace de recuperación'
      });
      return;
    }

    // Invalidar tokens anteriores
    await PasswordResetToken.update(
      { used: true },
      { where: { usuario_id: usuario.id, used: false } }
    );

    // Generar nuevo token
    const token = uuidv4();
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 1); // Expira en 1 hora

    await PasswordResetToken.create({
      usuario_id: usuario.id,
      token,
      expires_at: expiresAt
    });

    const resetLink = `${config.cors.origin}/reset-password?token=${token}`;
    
    // Enviar email de recuperación de contraseña
    if (usuario.email) {
      emailService.sendPasswordReset(
        usuario.email, 
        usuario.nombre_completo || usuario.nombre_usuario, 
        token
      ).catch(err => {
        console.error('Error enviando email de recuperación:', err);
      });
    }

    console.log(`Password reset link for ${usuario.email || usuario.nombre_usuario}: ${resetLink}`);

    res.json({
      success: true,
      message: 'Si el usuario existe, se enviará un enlace de recuperación',
      // Solo en desarrollo - remover en producción
      ...(config.nodeEnv === 'development' && { resetLink, token })
    });
  } catch (error) {
    console.error('Error al solicitar recuperación de contraseña:', error);
    res.status(500).json({ 
      success: false,
      message: 'Error interno del servidor' 
    });
  }
};

export const resetPassword = async (req: Request, res: Response): Promise<void> => {
  try {
    const { token, nueva_contrasena } = req.body;

    if (!token || !nueva_contrasena) {
      res.status(400).json({ 
        success: false,
        message: 'Token y nueva contraseña son requeridos' 
      });
      return;
    }

    if (nueva_contrasena.length < 6) {
      res.status(400).json({ 
        success: false,
        message: 'La contraseña debe tener al menos 6 caracteres' 
      });
      return;
    }

    // Buscar token válido
    const resetToken = await PasswordResetToken.findOne({
      where: { 
        token,
        used: false
      }
    });

    if (!resetToken) {
      res.status(400).json({ 
        success: false,
        message: 'Token inválido o ya utilizado' 
      });
      return;
    }

    // Verificar si el token expiró
    if (new Date() > resetToken.expires_at) {
      res.status(400).json({ 
        success: false,
        message: 'El token ha expirado' 
      });
      return;
    }

    const usuario = await Usuario.findByPk(resetToken.usuario_id);

    if (!usuario) {
      res.status(404).json({ 
        success: false,
        message: 'Usuario no encontrado' 
      });
      return;
    }

    // Actualizar contraseña
    const hashedPassword = require('crypto').createHash('sha256').update(nueva_contrasena).digest('hex');
    await usuario.update({ contrasena: hashedPassword });

    // Marcar token como usado
    await resetToken.update({ used: true });

    res.json({
      success: true,
      message: 'Contraseña actualizada exitosamente'
    });
  } catch (error) {
    console.error('Error al restablecer contraseña:', error);
    res.status(500).json({ 
      success: false,
      message: 'Error interno del servidor' 
    });
  }
};

export const changePassword = async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = (req as any).user.id;
    const { contrasena_actual, nueva_contrasena } = req.body;

    if (!contrasena_actual || !nueva_contrasena) {
      res.status(400).json({ 
        success: false,
        message: 'Contraseña actual y nueva contraseña son requeridas' 
      });
      return;
    }

    if (nueva_contrasena.length < 6) {
      res.status(400).json({ 
        success: false,
        message: 'La nueva contraseña debe tener al menos 6 caracteres' 
      });
      return;
    }

    const usuario = await Usuario.findByPk(userId);

    if (!usuario) {
      res.status(404).json({ 
        success: false,
        message: 'Usuario no encontrado' 
      });
      return;
    }

    // Verificar contraseña actual
    const hashedCurrentPassword = require('crypto').createHash('sha256').update(contrasena_actual).digest('hex');
    if (usuario.contrasena !== hashedCurrentPassword) {
      res.status(400).json({ 
        success: false,
        message: 'Contraseña actual incorrecta' 
      });
      return;
    }

    // Actualizar contraseña
    const hashedNewPassword = require('crypto').createHash('sha256').update(nueva_contrasena).digest('hex');
    await usuario.update({ contrasena: hashedNewPassword });

    res.json({
      success: true,
      message: 'Contraseña actualizada exitosamente'
    });
  } catch (error) {
    console.error('Error al cambiar contraseña:', error);
    res.status(500).json({ 
      success: false,
      message: 'Error interno del servidor' 
    });
  }
};

export const actualizarPerfil = async (req: Request, res: Response): Promise<void> => {
  try {
    const usuarioId = (req as any).user?.id;
    if (!usuarioId) {
      res.status(401).json({
        success: false,
        message: 'No autenticado'
      });
      return;
    }

    const { nombre_completo, email, telefono } = req.body;

    const usuario = await Usuario.findByPk(usuarioId);
    if (!usuario) {
      res.status(404).json({
        success: false,
        message: 'Usuario no encontrado'
      });
      return;
    }

    // Actualizar datos del usuario
    await usuario.update({
      nombre_completo,
      email,
      telefono
    });

    // Sincronizar datos con el cliente asociado (si existe)
    if (usuario.rol === 'CLIENTE') {
      const clienteUsuario = await ClienteUsuario.findOne({
        where: { usuario_id: usuarioId }
      });

      if (clienteUsuario) {
        const cliente = await Cliente.findByPk(clienteUsuario.cliente_id);
        if (cliente) {
          await cliente.update({
            nombre: nombre_completo,
            email: email,
            telefono: telefono
          });
        }
      }
    }

    res.json({
      success: true,
      message: 'Perfil actualizado exitosamente',
      data: {
        id: usuario.id,
        nombre_usuario: usuario.nombre_usuario,
        nombre_completo: usuario.nombre_completo,
        email: usuario.email,
        telefono: usuario.telefono,
        foto_perfil: usuario.foto_perfil,
        rol: usuario.rol
      }
    });
  } catch (error) {
    console.error('Error al actualizar perfil:', error);
    res.status(500).json({
      success: false,
      message: 'Error interno del servidor'
    });
  }
};

export const uploadFotoPerfil = async (req: Request, res: Response): Promise<void> => {
  try {
    const usuarioId = (req as any).user?.id;
    if (!usuarioId) {
      console.warn('uploadFotoPerfil: Intento de subir foto sin autenticación');
      res.status(401).json({
        success: false,
        message: 'No autenticado'
      });
      return;
    }

    // Verificar si hay error de multer (tamaño de archivo, tipo no permitido, etc.)
    if ((req as any).fileValidationError) {
      console.error('uploadFotoPerfil: Error de validación de archivo:', (req as any).fileValidationError);
      res.status(400).json({
        success: false,
        message: (req as any).fileValidationError
      });
      return;
    }

    if (!req.file) {
      console.warn('uploadFotoPerfil: No se proporcionó archivo', { usuarioId, hasFile: !!req.file });
      res.status(400).json({
        success: false,
        message: 'No se ha proporcionado ningún archivo'
      });
      return;
    }

    console.log('uploadFotoPerfil: Procesando archivo', {
      usuarioId,
      originalname: req.file.originalname,
      mimetype: req.file.mimetype,
      size: req.file.size
    });

    const usuario = await Usuario.findByPk(usuarioId);
    if (!usuario) {
      console.error('uploadFotoPerfil: Usuario no encontrado', { usuarioId });
      res.status(404).json({
        success: false,
        message: 'Usuario no encontrado'
      });
      return;
    }

    // Verificar si Cloudinary está configurado
    if (!isCloudinaryConfigured()) {
      console.error('uploadFotoPerfil: Cloudinary no está configurado');
      res.status(500).json({
        success: false,
        message: 'El servicio de almacenamiento de imágenes no está configurado'
      });
      return;
    }

    // Eliminar foto anterior de Cloudinary si existe
    if (usuario.foto_perfil && usuario.foto_perfil.includes('cloudinary')) {
      const oldPublicId = extractPublicIdFromUrl(usuario.foto_perfil);
      if (oldPublicId) {
        await deleteFromCloudinary(oldPublicId);
        console.log('uploadFotoPerfil: Foto anterior eliminada de Cloudinary', { oldPublicId });
      }
    }

    // Subir nueva foto a Cloudinary
    const uploadResult = await uploadToCloudinary(req.file.buffer, 'perfiles', req.file.mimetype);
    const fotoUrl = uploadResult.url;

    // Actualizar foto de perfil
    await usuario.update({ foto_perfil: fotoUrl });

    console.log('uploadFotoPerfil: Foto actualizada exitosamente en Cloudinary', {
      usuarioId,
      fotoUrl,
      publicId: uploadResult.publicId
    });

    res.json({
      success: true,
      message: 'Foto de perfil actualizada exitosamente',
      data: {
        foto_perfil: fotoUrl
      }
    });
  } catch (error: any) {
    console.error('uploadFotoPerfil: Error al subir foto de perfil', {
      error: error?.message,
      stack: error?.stack,
      name: error?.name,
      usuarioId: (req as any).user?.id
    });
    res.status(500).json({
      success: false,
      message: error?.message || 'Error interno del servidor al procesar la foto'
    });
  }
};

export const eliminarFotoPerfil = async (req: Request, res: Response): Promise<void> => {
  try {
    const usuarioId = (req as any).user?.id;
    if (!usuarioId) {
      console.warn('eliminarFotoPerfil: Intento de eliminar foto sin autenticación');
      res.status(401).json({
        success: false,
        message: 'No autenticado'
      });
      return;
    }

    const usuario = await Usuario.findByPk(usuarioId);
    if (!usuario) {
      console.error('eliminarFotoPerfil: Usuario no encontrado', { usuarioId });
      res.status(404).json({
        success: false,
        message: 'Usuario no encontrado'
      });
      return;
    }

    // Si hay una foto anterior, intentar eliminarla
    if (usuario.foto_perfil) {
      // Si es una URL de Cloudinary, eliminar de Cloudinary
      if (usuario.foto_perfil.includes('cloudinary')) {
        const publicId = extractPublicIdFromUrl(usuario.foto_perfil);
        if (publicId) {
          const deleted = await deleteFromCloudinary(publicId);
          console.log('eliminarFotoPerfil: Foto eliminada de Cloudinary', { publicId, deleted });
        }
      } else {
        // Fallback: intentar eliminar del sistema de archivos local (para fotos antiguas)
        const fs = require('fs');
        const path = require('path');
        const fotoPath = path.join(__dirname, '../../uploads', usuario.foto_perfil.replace('/uploads/', ''));
        
        try {
          if (fs.existsSync(fotoPath)) {
            fs.unlinkSync(fotoPath);
            console.log('eliminarFotoPerfil: Archivo eliminado del sistema de archivos', { fotoPath });
          }
        } catch (fileError) {
          console.warn('eliminarFotoPerfil: Error al eliminar archivo físico (continuando)', fileError);
        }
      }
    }

    // Actualizar usuario para eliminar la referencia a la foto
    await usuario.update({ foto_perfil: undefined as any });

    console.log('eliminarFotoPerfil: Foto eliminada exitosamente', { usuarioId });

    res.json({
      success: true,
      message: 'Foto de perfil eliminada exitosamente',
      data: {
        foto_perfil: null
      }
    });
  } catch (error: any) {
    console.error('eliminarFotoPerfil: Error al eliminar foto de perfil', {
      error: error?.message,
      stack: error?.stack,
      name: error?.name,
      usuarioId: (req as any).user?.id
    });
    res.status(500).json({
      success: false,
      message: error?.message || 'Error interno del servidor al eliminar la foto'
    });
  }
};

export const actualizarPreferencias = async (req: Request, res: Response): Promise<void> => {
  try {
    const usuarioId = (req as any).user?.id;
    if (!usuarioId) {
      res.status(401).json({
        success: false,
        message: 'No autenticado'
      });
      return;
    }

    const { preferencias } = req.body;

    const usuario = await Usuario.findByPk(usuarioId);
    if (!usuario) {
      res.status(404).json({
        success: false,
        message: 'Usuario no encontrado'
      });
      return;
    }

    // Guardar preferencias como JSON string
    await usuario.update({
      preferencias: JSON.stringify(preferencias)
    });

    res.json({
      success: true,
      message: 'Preferencias actualizadas exitosamente',
      data: {
        preferencias
      }
    });
  } catch (error) {
    console.error('Error al actualizar preferencias:', error);
    res.status(500).json({
      success: false,
      message: 'Error interno del servidor'
    });
  }
};

/**
 * Registro público de clientes
 */
export const registerCliente = async (req: Request, res: Response): Promise<void> => {
  const transaction = await sequelize.transaction();
  
  try {
    const {
      nombre,
      email,
      telefono,
      tipo_documento,
      numero_documento,
      direccion,
      contrasena
    } = req.body;

    // Validaciones
    if (!nombre || !email || !contrasena || !numero_documento) {
      await transaction.rollback();
      res.status(400).json({
        success: false,
        message: 'Faltan campos obligatorios: nombre, email, contraseña, número de documento'
      });
      return;
    }

    // Verificar si el email ya está registrado
    const existingUsuario = await Usuario.findOne({
      where: { email },
      transaction
    });

    if (existingUsuario) {
      await transaction.rollback();
      res.status(400).json({
        success: false,
        message: 'Ya existe una cuenta registrada con este correo electrónico. Por favor, inicia sesión o recupera tu contraseña.',
        code: 'EMAIL_EXISTS'
      });
      return;
    }

    // Verificar si el documento ya está registrado
    const existingCliente = await Cliente.findOne({
      where: { numero_documento },
      transaction
    });

    if (existingCliente) {
      // Verificar si ya tiene usuario asociado
      const clienteUsuario = await ClienteUsuario.findOne({
        where: { cliente_id: existingCliente.id },
        transaction
      });

      if (clienteUsuario) {
        await transaction.rollback();
        res.status(400).json({
          success: false,
          message: 'Ya existe una cuenta registrada con este número de documento. Por favor, inicia sesión con tus credenciales.',
          code: 'DOCUMENT_EXISTS'
        });
        return;
      }
    }

    // Crear usuario con rol CLIENTE
    const hashedPassword = require('crypto').createHash('sha256').update(contrasena).digest('hex');
    const nombreUsuario = `cliente_${numero_documento}`;

    const usuario = await Usuario.create({
      nombre_usuario: nombreUsuario,
      nombre_completo: nombre,
      email,
      telefono,
      contrasena: hashedPassword,
      rol: 'CLIENTE',
      es_cliente_publico: true,
      activo: true
    }, { transaction });

    // Crear o vincular cliente
    let cliente;
    if (existingCliente) {
      cliente = existingCliente;
    } else {
      // Generar código de cliente
      const ultimoCliente = await Cliente.findOne({
        order: [['id', 'DESC']],
        transaction
      });
      const correlativo = ultimoCliente ? ultimoCliente.id + 1 : 1;
      const codigo = `CLI-${String(correlativo).padStart(6, '0')}`;

      cliente = await Cliente.create({
        codigo,
        nombre,
        tipo_documento: tipo_documento || 'DNI',
        numero_documento,
        direccion,
        telefono,
        email,
        tipo_cliente: 'NATURAL',
        activo: true
      }, { transaction });
    }

    // Crear relación cliente-usuario
    await ClienteUsuario.create({
      usuario_id: usuario.id,
      cliente_id: cliente.id,
      fecha_vinculacion: new Date()
    }, { transaction });

    await transaction.commit();

    // Generar token JWT
    const token = jwt.sign(
      {
        id: usuario.id,
        nombre_usuario: usuario.nombre_usuario,
        nombre: usuario.nombre_completo,
        rol: usuario.rol
      },
      config.jwt.secret,
      { expiresIn: '24h' }
    );

    // Obtener permisos
    const permisos = getRolePermissions('CLIENTE');

    // Enviar email de bienvenida (no bloqueante)
    emailService.sendWelcomeEmail(email, nombre).catch(err => {
      console.error('Error enviando email de bienvenida:', err);
    });

    res.status(201).json({
      success: true,
      message: 'Registro exitoso. ¡Bienvenido!',
      data: {
        token,
        user: {
          id: usuario.id,
          nombre: usuario.nombre_completo,
          email: usuario.email,
          rol: usuario.rol,
          es_cliente_publico: true
        },
        cliente: {
          id: cliente.id,
          codigo: cliente.codigo,
          numero_documento: cliente.numero_documento
        },
        permisos
      }
    });
  } catch (error) {
    await transaction.rollback();
    console.error('Error en registro de cliente:', error);
    res.status(500).json({
      success: false,
      message: 'Error al registrar cliente',
      error: error instanceof Error ? error.message : 'Error desconocido'
    });
  }
};

/**
 * Obtener permisos del usuario autenticado
 */
export const getPermissions = async (req: Request, res: Response): Promise<void> => {
  try {
    const usuarioId = (req as any).user?.id;

    if (!usuarioId) {
      res.status(401).json({
        success: false,
        message: 'No autenticado'
      });
      return;
    }

    const usuario = await Usuario.findByPk(usuarioId);

    if (!usuario) {
      res.status(404).json({
        success: false,
        message: 'Usuario no encontrado'
      });
      return;
    }

    const permisos = getRolePermissions(usuario.rol as any);

    res.json({
      success: true,
      data: {
        rol: usuario.rol,
        permisos
      }
    });
  } catch (error) {
    console.error('Error al obtener permisos:', error);
    res.status(500).json({
      success: false,
      message: 'Error al obtener permisos',
      error: error instanceof Error ? error.message : 'Error desconocido'
    });
  }
};