import { Request, Response, NextFunction } from 'express';
import passport from 'passport';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { Usuario, Cliente, ClienteUsuario } from '../models';
import crypto from 'crypto';
import emailService from '../services/emailService';

// Función para generar JWT
const generateToken = (usuario: any): string => {
  const payload = {
    id: usuario.id,
    nombre_usuario: usuario.nombre_usuario,
    rol: usuario.rol
  };
  return jwt.sign(payload, config.jwt.secret, { 
    expiresIn: config.jwt.expiresIn 
  } as jwt.SignOptions);
};

// Iniciar autenticación con Google
export const googleAuth = (req: Request, res: Response, next: NextFunction) => {
  // Verificar que las credenciales estén configuradas
  const googleClientId = process.env.GOOGLE_CLIENT_ID;
  const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET;
  
  if (!googleClientId || !googleClientSecret) {
    console.error('❌ Google OAuth no configurado: faltan GOOGLE_CLIENT_ID o GOOGLE_CLIENT_SECRET');
    return res.status(500).json({
      success: false,
      message: 'Google OAuth no está configurado. Por favor, configura GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET en las variables de entorno de Railway.'
    });
  }
  
  return passport.authenticate('google', {
    scope: ['profile', 'email']
  })(req, res, next);
};

// Callback de Google
export const googleCallback = (req: Request, res: Response, next: NextFunction) => {
  passport.authenticate('google', { session: false }, async (err: any, user: any) => {
    // Función helper para obtener la URL del frontend correcta
    const getFrontendUrl = () => {
      let frontendUrl = config.oauth.frontendURL;
      if (process.env.NODE_ENV === 'production' && frontendUrl === 'http://localhost:3000') {
        frontendUrl = 'https://kardex-com.vercel.app';
      }
      return frontendUrl;
    };
    
    if (err || !user) {
      console.error('Error en OAuth callback:', err);
      return res.redirect(`${getFrontendUrl()}/login?error=oauth_failed`);
    }

    try {
      // Actualizar último acceso
      await user.update({ fecha_ultimo_acceso: new Date() });

      // Generar token
      const token = generateToken(user);

      // Redirigir al frontend con el token
      const frontendUrl = getFrontendUrl();
      console.log(`🔐 Redirigiendo a frontend: ${frontendUrl}/oauth/callback`);
      
      const redirectUrl = new URL(`${frontendUrl}/oauth/callback`);
      redirectUrl.searchParams.set('token', token);
      redirectUrl.searchParams.set('user', JSON.stringify({
        id: user.id,
        nombre_usuario: user.nombre_usuario,
        nombre_completo: user.nombre_completo,
        email: user.email,
        rol: user.rol,
        foto_perfil: user.foto_perfil
      }));

      res.redirect(redirectUrl.toString());
    } catch (error) {
      console.error('Error procesando OAuth callback:', error);
      const frontendUrl = getFrontendUrl();
      res.redirect(`${frontendUrl}/login?error=oauth_failed`);
    }
  })(req, res, next);
};

// Verificar estado de OAuth
export const checkOAuthStatus = async (req: Request, res: Response): Promise<void> => {
  const providers = {
    google: {
      enabled: !!(config.oauth?.google?.clientId && config.oauth?.google?.clientSecret),
      name: 'Google'
    },
    microsoft: {
      enabled: !!(config.oauth?.microsoft?.clientId && config.oauth?.microsoft?.clientSecret),
      name: 'Microsoft'
    }
  };

  res.json({
    success: true,
    providers
  });
};

// Vincular cuenta OAuth a usuario existente
export const linkOAuthAccount = async (req: Request, res: Response): Promise<void> => {
  try {
    const usuarioId = (req as any).user?.id;
    const { provider, oauth_id, email, foto_perfil } = req.body;

    if (!usuarioId) {
      res.status(401).json({ message: 'No autorizado' });
      return;
    }

    const usuario = await Usuario.findByPk(usuarioId);
    if (!usuario) {
      res.status(404).json({ message: 'Usuario no encontrado' });
      return;
    }

    // Verificar que no esté ya vinculado a otro proveedor
    if (usuario.proveedor_oauth) {
      res.status(400).json({ message: 'La cuenta ya está vinculada a un proveedor OAuth' });
      return;
    }

    await usuario.update({
      proveedor_oauth: provider,
      oauth_id: oauth_id,
      foto_perfil: foto_perfil || usuario.foto_perfil
    });

    res.json({
      success: true,
      message: 'Cuenta vinculada exitosamente'
    });
  } catch (error) {
    console.error('Error al vincular cuenta OAuth:', error);
    res.status(500).json({ message: 'Error al vincular cuenta' });
  }
};

// Desvincular cuenta OAuth
export const unlinkOAuthAccount = async (req: Request, res: Response): Promise<void> => {
  try {
    const usuarioId = (req as any).user?.id;

    if (!usuarioId) {
      res.status(401).json({ message: 'No autorizado' });
      return;
    }

    const usuario = await Usuario.findByPk(usuarioId);
    if (!usuario) {
      res.status(404).json({ message: 'Usuario no encontrado' });
      return;
    }

    await usuario.update({
      proveedor_oauth: undefined,
      oauth_id: undefined
    });

    res.json({
      success: true,
      message: 'Cuenta desvinculada exitosamente'
    });
  } catch (error) {
    console.error('Error al desvincular cuenta OAuth:', error);
    res.status(500).json({ message: 'Error al desvincular cuenta' });
  }
};

// Login con token OAuth del frontend (para Google Sign-In del lado del cliente)
export const loginWithOAuthToken = async (req: Request, res: Response): Promise<void> => {
  try {
    const { provider, token, email, name, picture, oauth_id } = req.body;

    if (!provider || !email || !oauth_id) {
      res.status(400).json({ message: 'Datos incompletos' });
      return;
    }

    // Buscar usuario existente por email o oauth_id
    let usuario = await Usuario.findOne({
      where: { email }
    });

    if (!usuario) {
      // Crear nuevo usuario
      const nombreUsuario = email.split('@')[0] + '_' + Date.now().toString(36);
      const randomPassword = crypto.randomBytes(32).toString('hex');
      const hashedPassword = crypto.createHash('sha256').update(randomPassword).digest('hex');

      usuario = await Usuario.create({
        nombre_usuario: nombreUsuario,
        contrasena: hashedPassword,
        nombre_completo: name || email.split('@')[0],
        email: email,
        foto_perfil: picture,
        rol: 'CLIENTE',
        activo: true,
        es_cliente_publico: true,
        proveedor_oauth: provider,
        oauth_id: oauth_id
      });

      // Crear cliente asociado
      const cliente = await Cliente.create({
        codigo: `CLI-${Date.now()}`,
        nombre: name || email.split('@')[0],
        email: email,
        tipo_documento: 'DNI',
        tipo_cliente: 'NATURAL',
        numero_documento: '00000000',
        telefono: '',
        direccion: ''
      });

      // Crear relación cliente-usuario
      await ClienteUsuario.create({
        usuario_id: usuario.id,
        cliente_id: cliente.id
      });

      console.log(`✅ Nuevo usuario registrado via ${provider}: ${email}`);

      // Enviar email de bienvenida (no bloqueante)
      emailService.sendWelcomeEmail(email, name || email.split('@')[0]).catch(err => {
        console.error('Error enviando email de bienvenida (OAuth):', err);
      });
    } else {
      // Actualizar foto de perfil si no tiene
      if (!usuario.foto_perfil && picture) {
        await usuario.update({ foto_perfil: picture });
      }
      // Vincular OAuth si no está vinculado
      if (!usuario.proveedor_oauth) {
        await usuario.update({
          proveedor_oauth: provider,
          oauth_id: oauth_id
        });
      }
    }

    // Actualizar último acceso
    await usuario.update({ fecha_ultimo_acceso: new Date() });

    // Generar token JWT
    const jwtToken = generateToken(usuario);

    res.json({
      success: true,
      token: jwtToken,
      user: {
        id: usuario.id,
        nombre_usuario: usuario.nombre_usuario,
        nombre_completo: usuario.nombre_completo,
        email: usuario.email,
        telefono: usuario.telefono,
        rol: usuario.rol,
        foto_perfil: usuario.foto_perfil,
        proveedor_oauth: usuario.proveedor_oauth
      }
    });
  } catch (error) {
    console.error('Error en login con OAuth:', error);
    res.status(500).json({ message: 'Error en autenticación OAuth' });
  }
};

