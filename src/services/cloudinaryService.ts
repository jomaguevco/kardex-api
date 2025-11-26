import { v2 as cloudinary, UploadApiResponse } from 'cloudinary';
import { Readable } from 'stream';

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
 * Convierte un Buffer a un Stream legible
 */
const bufferToStream = (buffer: Buffer): Readable => {
  const readable = new Readable();
  readable.push(buffer);
  readable.push(null);
  return readable;
};

/**
 * Sube un archivo a Cloudinary desde un buffer usando upload_stream
 */
export const uploadToCloudinary = (
  buffer: Buffer,
  folder: string = 'perfiles',
  mimetype: string = 'image/jpeg'
): Promise<UploadResult> => {
  return new Promise((resolve, reject) => {
    console.log('Cloudinary upload: Iniciando subida', {
      folder,
      mimetype,
      bufferSize: buffer.length,
      bufferStart: buffer.slice(0, 20).toString('hex') // Primeros bytes para debug
    });

    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder: `kardex/${folder}`,
        resource_type: 'image'
        // Sin transformaciones por ahora para probar
      },
      (error, result) => {
        if (error) {
          console.error('Cloudinary upload error:', {
            message: error.message,
            http_code: error.http_code,
            name: error.name
          });
          reject(new Error(`Error al subir imagen: ${error.message || 'Error desconocido'}`));
          return;
        }

        if (!result) {
          reject(new Error('No se recibió respuesta de Cloudinary'));
          return;
        }

        console.log('Cloudinary upload: Éxito', {
          publicId: result.public_id,
          url: result.secure_url,
          format: result.format
        });

        resolve({
          url: result.secure_url,
          publicId: result.public_id,
          format: result.format,
          width: result.width,
          height: result.height
        });
      }
    );

    // Enviar el buffer directamente al stream
    uploadStream.end(buffer);
  });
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

