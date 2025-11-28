import passport from 'passport';
import { Strategy as GoogleStrategy } from 'passport-google-oauth20';
import { config } from './index';
import { Usuario, Cliente, ClienteUsuario } from '../models';
import crypto from 'crypto';

// Configurar estrategia de Google
const googleClientId = config.oauth?.google?.clientId;
const googleClientSecret = config.oauth?.google?.clientSecret;

if (googleClientId && googleClientSecret) {
  // Construir callbackURL completo si no está completo
  let callbackURL = config.oauth.google.callbackURL || '/api/oauth/google/callback';
  
  // Si el callbackURL no es una URL completa, construirla
  if (!callbackURL.startsWith('http')) {
    // En Railway, usar la URL pública del servicio
    const railwayUrl = process.env.RAILWAY_PUBLIC_DOMAIN 
      ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`
      : process.env.BACKEND_URL || 'http://localhost:4001';
    callbackURL = `${railwayUrl}${callbackURL.startsWith('/') ? callbackURL : '/' + callbackURL}`;
  }

  console.log('🔐 Configurando estrategia de Google OAuth...');
  console.log(`   ClientID: ${googleClientId.substring(0, 10)}...`);
  console.log(`   CallbackURL: ${callbackURL}`);

  passport.use('google', new GoogleStrategy({
    clientID: googleClientId,
    clientSecret: googleClientSecret,
    callbackURL: callbackURL,
    scope: ['profile', 'email']
  }, async (accessToken, refreshToken, profile, done) => {
    try {
      const email = profile.emails?.[0]?.value;
      const nombreCompleto = profile.displayName || `${profile.name?.givenName} ${profile.name?.familyName}`.trim();
      const fotoPerfil = profile.photos?.[0]?.value;

      if (!email) {
        return done(new Error('No se pudo obtener el email de Google'), undefined);
      }

      // Buscar usuario existente por email
      let usuario = await Usuario.findOne({ where: { email } });

      if (usuario) {
        // Actualizar foto de perfil si no tiene una
        if (!usuario.foto_perfil && fotoPerfil) {
          await usuario.update({ foto_perfil: fotoPerfil });
        }
        return done(null, usuario);
      }

      // Crear nuevo usuario
      const nombreUsuario = email.split('@')[0] + '_' + Date.now().toString(36);
      const randomPassword = crypto.randomBytes(32).toString('hex');
      const hashedPassword = crypto.createHash('sha256').update(randomPassword).digest('hex');

      usuario = await Usuario.create({
        nombre_usuario: nombreUsuario,
        contrasena: hashedPassword,
        nombre_completo: nombreCompleto,
        email: email,
        foto_perfil: fotoPerfil,
        rol: 'CLIENTE',
        activo: true,
        es_cliente_publico: true,
        proveedor_oauth: 'google',
        oauth_id: profile.id
      });

      // Crear cliente asociado
      const cliente = await Cliente.create({
        codigo: `CLI-${Date.now()}`,
        nombre: nombreCompleto,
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

      console.log(`✅ Nuevo usuario registrado via Google: ${email}`);
      return done(null, usuario);
    } catch (error) {
      console.error('Error en autenticación Google:', error);
      return done(error as Error, undefined);
    }
  }));
  
  console.log('✅ Estrategia de Google OAuth configurada correctamente');
} else {
  console.warn('⚠️ Google OAuth no configurado: GOOGLE_CLIENT_ID o GOOGLE_CLIENT_SECRET no están configurados');
  console.warn('💡 Para habilitar login con Google, configura estas variables de entorno:');
  console.warn('   - GOOGLE_CLIENT_ID');
  console.warn('   - GOOGLE_CLIENT_SECRET');
  console.warn('   - GOOGLE_CALLBACK_URL (opcional)');
}

// Serialización de usuario
passport.serializeUser((user: any, done) => {
  done(null, user.id);
});

passport.deserializeUser(async (id: number, done) => {
  try {
    const usuario = await Usuario.findByPk(id);
    done(null, usuario);
  } catch (error) {
    done(error, null);
  }
});

export default passport;

