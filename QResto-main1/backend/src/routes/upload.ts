import { Router } from 'express';
import { authenticate, requireRoles } from '../middleware/auth.js';
import { imageUploadMiddleware, saveUploadedImage } from '../services/upload.js';
import { AppError, asyncHandler } from '../utils/helpers.js';

const router = Router();

// POST /api/upload
router.post(
  '/',
  authenticate,
  requireRoles('CHEF', 'DEVELOPER', 'MANAGER'),
  imageUploadMiddleware.single('image'),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new AppError('Please attach an image file under field name "image".', 400);
    }
    const uploaded = await saveUploadedImage(req.file);
    res.status(201).json(uploaded);
  })
);

export default router;
