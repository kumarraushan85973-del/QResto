import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { v2 as cloudinary } from 'cloudinary';
import multer from 'multer';
import { env } from '../config/env.js';
import { AppError } from '../utils/helpers.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const UPLOADS_DIR = path.resolve(__dirname, '../../uploads');

const ALLOWED_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

function isCloudinaryConfigured(): boolean {
  return Boolean(
    env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET
  );
}

if (isCloudinaryConfigured()) {
  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
  });
}

export const imageUploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const mime = (file.mimetype || '').toLowerCase();
    if (!ALLOWED_MIME_TO_EXT[mime]) {
      cb(
        new AppError(
          'Only JPG, PNG, WebP, or GIF image files are allowed.',
          400,
          'INVALID_FILE_TYPE'
        )
      );
      return;
    }
    cb(null, true);
  },
});

export async function saveUploadedImage(file: Express.Multer.File): Promise<{
  url: string;
  provider: 'cloudinary' | 'local';
}> {
  if (isCloudinaryConfigured()) {
    const result = await new Promise<{ secure_url: string }>((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        { folder: 'smartserve-ai/dishes', resource_type: 'image' },
        (err, res) => {
          if (err || !res) return reject(err || new Error('Cloudinary upload failed'));
          resolve({ secure_url: res.secure_url });
        }
      );
      stream.end(file.buffer);
    });
    return { url: result.secure_url, provider: 'cloudinary' };
  }

  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  const mime = (file.mimetype || '').toLowerCase();
  const safeExt = ALLOWED_MIME_TO_EXT[mime] || '.jpg';
  const filename = `dish-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${safeExt}`;
  const fullPath = path.join(UPLOADS_DIR, filename);
  await fs.promises.writeFile(fullPath, file.buffer);
  return { url: `/uploads/${filename}`, provider: 'local' };
}
