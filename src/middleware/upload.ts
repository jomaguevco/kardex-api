import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';

// Crear directorios de uploads si no existen
const uploadsPerfilesDir = path.join(__dirname, '../../uploads/perfiles');
const uploadsComprobantesDir = path.join(__dirname, '../../uploads/comprobantes');

if (!fs.existsSync(uploadsPerfilesDir)) {
  fs.mkdirSync(uploadsPerfilesDir, { recursive: true });
}

if (!fs.existsSync(uploadsComprobantesDir)) {
  fs.mkdirSync(uploadsComprobantesDir, { recursive: true });
}

// Configuración de almacenamiento para perfiles
const storagePerfiles = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsPerfilesDir);
  },
  filename: (req, file, cb) => {
    // Generar nombre único usando timestamp y hash
    const uniqueSuffix = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
    const ext = path.extname(file.originalname);
    cb(null, `perfil-${uniqueSuffix}${ext}`);
  }
});

// Configuración de almacenamiento para comprobantes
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

// Configurar multer para perfiles
const upload = multer({
  storage: storagePerfiles,
  limits: {
    fileSize: 5 * 1024 * 1024 // 5MB
  },
  fileFilter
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

