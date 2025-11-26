import { v2 as cloudinary, UploadApiResponse } from 'cloudinary';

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
 * Sube un archivo a Cloudinary desde un buffer usando base64
 */
export const uploadToCloudinary = async (
  buffer: Buffer,
  folder: string = 'perfiles',
  mimetype: string = 'image/jpeg'
): Promise<UploadResult> => {
  try {
    // Convertir buffer a base64 data URI con el MIME type correcto
    const base64Image = `data:${mimetype};base64,${buffer.toString('base64')}`;
    
    console.log('Cloudinary upload: Iniciando subida', {
      folder,
      mimetype,
      bufferSize: buffer.length
    });

    const result: UploadApiResponse = await cloudinary.uploader.upload(base64Image, {
      folder: `kardex/${folder}`,
      resource_type: 'image', // Forzar tipo imagen
      format: 'jpg', // Forzar formato de salida
      transformation: [
        { width: 500, height: 500, crop: 'limit' },
        { quality: 'auto:good' }
      ]
    });

    console.log('Cloudinary upload: Éxito', {
      publicId: result.public_id,
      url: result.secure_url,
      format: result.format
    });

    return {
      url: result.secure_url,
      publicId: result.public_id,
      format: result.format,
      width: result.width,
      height: result.height
    };
  } catch (error: any) {
    console.error('Cloudinary upload error:', {
      message: error.message,
      error: error.error,
      http_code: error.http_code
    });
    throw new Error(`Error al subir imagen: ${error.message || 'Error desconocido'}`);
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

