import { v2 as cloudinary } from 'cloudinary';
import fs from 'fs';
import path from 'path';
import os from 'os';

// Configurar Cloudinary
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true
});

interface UploadResult {
  url: string;
  secure_url: string;
  publicId: string;
  public_id: string;
  format: string;
  width: number;
  height: number;
}

/**
 * Verifica si un buffer es una imagen JPEG válida
 */
const isValidJpeg = (buffer: Buffer): boolean => {
  // JPEG empieza con FF D8 FF
  return buffer.length > 3 && 
         buffer[0] === 0xFF && 
         buffer[1] === 0xD8 && 
         buffer[2] === 0xFF;
};

/**
 * Verifica si un buffer es una imagen PNG válida
 */
const isValidPng = (buffer: Buffer): boolean => {
  // PNG empieza con 89 50 4E 47
  return buffer.length > 4 && 
         buffer[0] === 0x89 && 
         buffer[1] === 0x50 && 
         buffer[2] === 0x4E && 
         buffer[3] === 0x47;
};

/**
 * Verifica si un buffer es una imagen GIF válida
 */
const isValidGif = (buffer: Buffer): boolean => {
  // GIF empieza con "GIF8" (47 49 46 38)
  return buffer.length > 4 && 
         buffer[0] === 0x47 && 
         buffer[1] === 0x49 && 
         buffer[2] === 0x46 && 
         buffer[3] === 0x38;
};

/**
 * Verifica si un buffer es una imagen WebP válida
 */
const isValidWebp = (buffer: Buffer): boolean => {
  // WebP empieza con "RIFF" y contiene "WEBP"
  return buffer.length > 12 && 
         buffer[0] === 0x52 && // R
         buffer[1] === 0x49 && // I
         buffer[2] === 0x46 && // F
         buffer[3] === 0x46 && // F
         buffer[8] === 0x57 && // W
         buffer[9] === 0x45 && // E
         buffer[10] === 0x42 && // B
         buffer[11] === 0x50;   // P
};

/**
 * Detecta el formato de imagen del buffer
 */
const detectImageFormat = (buffer: Buffer): { valid: boolean; format: string; ext: string } => {
  if (isValidJpeg(buffer)) return { valid: true, format: 'JPEG', ext: 'jpg' };
  if (isValidPng(buffer)) return { valid: true, format: 'PNG', ext: 'png' };
  if (isValidGif(buffer)) return { valid: true, format: 'GIF', ext: 'gif' };
  if (isValidWebp(buffer)) return { valid: true, format: 'WEBP', ext: 'webp' };
  return { valid: false, format: 'unknown', ext: 'bin' };
};

/**
 * Sube un archivo a Cloudinary desde un buffer
 * Usa archivo temporal para mayor compatibilidad
 */
export const uploadToCloudinary = async (
  buffer: Buffer,
  folder: string = 'perfiles',
  mimetype: string = 'image/jpeg'
): Promise<UploadResult> => {
  // Detectar formato de imagen del buffer
  const imageInfo = detectImageFormat(buffer);
  const firstBytes = buffer.slice(0, 12).toString('hex');
  
  console.log('Cloudinary upload: Verificando buffer', {
    detected: imageInfo,
    firstBytes,
    bufferLength: buffer.length,
    mimetype
  });

  if (!imageInfo.valid) {
    console.error('Cloudinary upload: Buffer no contiene imagen válida', { firstBytes, mimetype });
    throw new Error('El archivo no es una imagen válida (JPEG/PNG/GIF/WEBP)');
  }

  // Crear archivo temporal con extensión correcta
  const tempDir = os.tmpdir();
  const tempFileName = `upload_${Date.now()}_${Math.random().toString(36).substring(7)}.${imageInfo.ext}`;
  const tempFilePath = path.join(tempDir, tempFileName);

  console.log('Cloudinary upload: Iniciando subida', {
    folder,
    mimetype,
    bufferSize: buffer.length,
    tempFilePath,
    detectedFormat: imageInfo.format
  });

  try {
    // Guardar buffer en archivo temporal
    fs.writeFileSync(tempFilePath, buffer);
    
    // Verificar que el archivo se escribió correctamente
    const stats = fs.statSync(tempFilePath);
    console.log('Cloudinary upload: Archivo temporal creado', { 
      fileSize: stats.size,
      bufferSize: buffer.length,
      match: stats.size === buffer.length
    });

    // Subir archivo a Cloudinary
    const result = await cloudinary.uploader.upload(tempFilePath, {
      folder: `kardex/${folder}`,
      resource_type: 'image'
    });

    console.log('Cloudinary upload: Éxito', {
      publicId: result.public_id,
      url: result.secure_url,
      format: result.format
    });

    return {
      url: result.secure_url,
      secure_url: result.secure_url,
      publicId: result.public_id,
      public_id: result.public_id,
      format: result.format,
      width: result.width,
      height: result.height
    };
  } catch (error: any) {
    console.error('Cloudinary upload error:', {
      message: error.message,
      http_code: error.http_code
    });
    throw new Error(`Error al subir imagen: ${error.message || 'Error desconocido'}`);
  } finally {
    // Limpiar archivo temporal
    try {
      if (fs.existsSync(tempFilePath)) {
        fs.unlinkSync(tempFilePath);
        console.log('Cloudinary upload: Archivo temporal eliminado');
      }
    } catch (cleanupError) {
      console.warn('Error al eliminar archivo temporal:', cleanupError);
    }
  }
};

/**
 * Elimina una imagen de Cloudinary por su public_id
 */
export const deleteFromCloudinary = async (publicId: string): Promise<boolean> => {
  try {
    // Intentar eliminar como imagen primero
    let result = await cloudinary.uploader.destroy(publicId, { resource_type: 'image' });
    
    // Si no se encontró como imagen, intentar como raw (para fotos antiguas)
    if (result.result !== 'ok') {
      result = await cloudinary.uploader.destroy(publicId, { resource_type: 'raw' });
    }
    
    return result.result === 'ok';
  } catch (error) {
    console.error('Error eliminando imagen de Cloudinary:', error);
    return false;
  }
};

/**
 * Extrae el public_id de una URL de Cloudinary
 */
export const extractPublicIdFromUrl = (url: string): string | null => {
  if (!url || !url.includes('cloudinary')) {
    return null;
  }

  try {
    // URL formato: https://res.cloudinary.com/cloud_name/image/upload/v1234567890/kardex/perfiles/abc123.jpg
    const urlParts = url.split('/');
    const uploadIndex = urlParts.indexOf('upload');
    
    if (uploadIndex === -1) return null;
    
    // Obtener todo después de 'upload/vXXX/' (incluyendo la carpeta)
    const pathParts = urlParts.slice(uploadIndex + 2); // +2 para saltar 'upload' y 'vXXX'
    const fullPath = pathParts.join('/');
    
    // Remover la extensión del archivo
    const publicId = fullPath.replace(/\.[^/.]+$/, '');
    
    return publicId;
  } catch (error) {
    console.error('Error extrayendo public_id:', error);
    return null;
  }
};

/**
 * Verifica si Cloudinary está configurado
 */
export const isCloudinaryConfigured = (): boolean => {
  return !!(
    process.env.CLOUDINARY_CLOUD_NAME &&
    process.env.CLOUDINARY_API_KEY &&
    process.env.CLOUDINARY_API_SECRET
  );
};

export default {
  uploadToCloudinary,
  deleteFromCloudinary,
  extractPublicIdFromUrl,
  isCloudinaryConfigured
};

