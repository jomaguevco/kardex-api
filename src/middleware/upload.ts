import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';

// Crear directorios de uploads si no existen (para comprobantes que aún usan disco)
const uploadsComprobantesDir = path.join(__dirname, '../../uploads/comprobantes');

if (!fs.existsSync(uploadsComprobantesDir)) {
  fs.mkdirSync(uploadsComprobantesDir, { recursive: true });
}

// Filtro de archivos (solo imágenes)
const fileFilter = (req: any, file: Express.Multer.File, cb: multer.FileFilterCallback) => {
  const allowedTypes = /jpeg|jpg|png|gif|webp/;
  const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
  const mimetype = allowedTypes.test(file.mimetype);

  if (extname && mimetype) {
    cb(null, true);
  } else {
    const error = new Error('Solo se permiten archivos de imagen (jpeg, jpg, png, gif, webp)');
    (req as any).fileValidationError = error;
    cb(error);
  }
};

// Configurar multer para perfiles usando memoria (para Cloudinary)
const upload = multer({
  storage: multer.memoryStorage(), // Usar memoria para Cloudinary
  limits: {
    fileSize: 5 * 1024 * 1024 // 5MB
  },
  fileFilter
});

// Configuración de almacenamiento para comprobantes (mantener en disco local por ahora)
const storageComprobantes = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsComprobantesDir);
  },
  filename: (req, file, cb) => {
    // Generar nombre único usando timestamp y hash
    const uniqueSuffix = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
    const ext = path.extname(file.originalname);
    cb(null, `comprobante-${uniqueSuffix}${ext}`);
  }
});

// Configurar multer para comprobantes
export const uploadComprobante = multer({
  storage: storageComprobantes,
  limits: {
    fileSize: 5 * 1024 * 1024 // 5MB
  },
  fileFilter
});

export default upload;

