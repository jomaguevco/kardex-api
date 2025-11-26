import { v2 as cloudinary, UploadApiResponse, UploadApiErrorResponse } from 'cloudinary';
import streamifier from 'streamifier';
import { config } from '../config';

// Configurar Cloudinary
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true
});

interface UploadResult {
  url: string;
  publicId: string;
  format: string;
  width: number;
  height: number;
}

/**
 * Sube un archivo a Cloudinary desde un buffer
 */
export const uploadToCloudinary = (
  buffer: Buffer,
  folder: string = 'perfiles'
): Promise<UploadResult> => {
  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder: `kardex/${folder}`,
        resource_type: 'image',
        transformation: [
          { width: 500, height: 500, crop: 'limit' }, // Limitar tamaño máximo
          { quality: 'auto' }, // Optimizar calidad automáticamente
          { fetch_format: 'auto' } // Formato automático (webp si el navegador lo soporta)
        ]
      },
      (error: UploadApiErrorResponse | undefined, result: UploadApiResponse | undefined) => {
        if (error) {
          console.error('Cloudinary upload error:', error);
          reject(new Error(`Error al subir imagen: ${error.message}`));
          return;
        }

        if (!result) {
          reject(new Error('No se recibió respuesta de Cloudinary'));
          return;
        }

        resolve({
          url: result.secure_url,
          publicId: result.public_id,
          format: result.format,
          width: result.width,
          height: result.height
        });
      }
    );

    // Convertir buffer a stream y enviarlo a Cloudinary
    streamifier.createReadStream(buffer).pipe(uploadStream);
  });
};

/**
 * Elimina una imagen de Cloudinary por su public_id
 */
export const deleteFromCloudinary = async (publicId: string): Promise<boolean> => {
  try {
    const result = await cloudinary.uploader.destroy(publicId);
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

