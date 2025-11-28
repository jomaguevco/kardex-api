import dotenv from 'dotenv';

dotenv.config();

export const config = {
  port: process.env.PORT || 4001,
  nodeEnv: process.env.NODE_ENV || 'development',
  
  database: {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '3306'),
    name: process.env.DB_NAME || 'sistema_ventas',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || ''
  },
  
  jwt: {
    secret: process.env.JWT_SECRET || 'tu_jwt_secret_muy_seguro_aqui',
    expiresIn: process.env.JWT_EXPIRES_IN || '24h'
  },
  
  cors: {
    origin: (() => {
      const origins = process.env.CORS_ORIGIN || 'http://localhost:3000';
      
      // Si es un wildcard, retornar directamente
      if (origins === '*') return '*';
      
      // Soportar múltiples orígenes separados por coma
      const originList = origins.split(',').map(o => {
        const trimmed = o.trim();
        return trimmed.endsWith('/') ? trimmed.slice(0, -1) : trimmed;
      });
      
      // Crear función de validación más robusta
      return (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
        // Permitir requests sin origin (como Postman, curl, etc.)
        if (!origin) {
          return callback(null, true);
        }
        
        // Normalizar el origin (remover trailing slash)
        const normalizedOrigin = origin.endsWith('/') ? origin.slice(0, -1) : origin;
        
        // Verificar si está en la lista explícita
        if (originList.includes(normalizedOrigin)) {
          return callback(null, true);
        }
        
        // Permitir localhost en desarrollo
        if (normalizedOrigin.includes('localhost') || normalizedOrigin.includes('127.0.0.1')) {
          return callback(null, true);
        }
        
        // Permitir todos los subdominios de vercel.app
        if (normalizedOrigin.includes('vercel.app')) {
          return callback(null, true);
        }
        
        // Permitir dominios de Railway
        if (normalizedOrigin.includes('railway.app') || normalizedOrigin.includes('railway.tech')) {
          return callback(null, true);
        }
        
        // En desarrollo, ser más permisivo
        if (process.env.NODE_ENV === 'development') {
          console.warn(`⚠️ CORS: Origin no permitido pero en desarrollo: ${normalizedOrigin}`);
          return callback(null, true);
        }
        
        // Rechazar en producción si no está en la lista
        console.error(`❌ CORS: Origin no permitido: ${normalizedOrigin}`);
        callback(new Error('Not allowed by CORS'));
      };
    })()
  },
  
  rateLimit: {
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000'),
    maxRequests: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '100')
  },
  
  upload: {
    maxFileSize: parseInt(process.env.MAX_FILE_SIZE || '10485760'),
    path: process.env.UPLOAD_PATH || 'uploads'
  },
  
  oauth: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID || '',
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
      callbackURL: process.env.GOOGLE_CALLBACK_URL || '/api/oauth/google/callback'
    },
    microsoft: {
      clientId: process.env.MICROSOFT_CLIENT_ID || '',
      clientSecret: process.env.MICROSOFT_CLIENT_SECRET || '',
      callbackURL: process.env.MICROSOFT_CALLBACK_URL || '/api/auth/microsoft/callback'
    },
    frontendURL: (() => {
      // En producción, intentar detectar la URL del frontend automáticamente
      if (process.env.FRONTEND_URL) {
        return process.env.FRONTEND_URL;
      }
      
      // Si estamos en Railway y hay una URL de Vercel configurada
      if (process.env.VERCEL_URL) {
        return `https://${process.env.VERCEL_URL}`;
      }
      
      // Si hay una variable de entorno de Vercel
      if (process.env.NEXT_PUBLIC_VERCEL_URL) {
        return `https://${process.env.NEXT_PUBLIC_VERCEL_URL}`;
      }
      
      // Por defecto, usar localhost en desarrollo
      return 'http://localhost:3000';
    })()
  }
};

