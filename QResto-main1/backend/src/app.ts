import cors from 'cors';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env.js';
import { getDbEngineName } from './db/index.js';
import { apiRateLimiter } from './middleware/rateLimit.js';
import analyticsRoutes from './routes/analytics.js';
import assistanceRoutes from './routes/assistance.js';
import authRoutes from './routes/auth.js';
import developerRoutes, { publicPlatformConfigHandler } from './routes/developer.js';
import menuRoutes from './routes/menu.js';
import orderRoutes from './routes/orders.js';
import paymentRoutes from './routes/payments.js';
import qrRoutes from './routes/qr.js';
import restaurantRoutes from './routes/restaurants.js';
import reviewRoutes from './routes/reviews.js';
import uploadRoutes from './routes/upload.js';
import { UPLOADS_DIR } from './services/upload.js';
import { AppError } from './utils/helpers.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );
  app.use(
    cors({
      origin: env.NODE_ENV === 'production' ? env.FRONTEND_URL : true,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true }));
  if (env.NODE_ENV !== 'test') {
    app.use(morgan('dev'));
  }

  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  app.use('/uploads', express.static(UPLOADS_DIR));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'SmartServe AI API',
      database: getDbEngineName(),
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api', apiRateLimiter);
  app.use('/api/auth', authRoutes);
  app.get('/api/platform-config', publicPlatformConfigHandler);
  app.use('/api/developer', developerRoutes);
  app.use('/api/restaurants', restaurantRoutes);
  app.use('/api/menu', menuRoutes);
  app.use('/api/qr', qrRoutes);
  app.use('/api/orders', orderRoutes);
  app.use('/api/payments', paymentRoutes);
  app.use('/api/analytics', analyticsRoutes);
  app.use('/api/assistance', assistanceRoutes);
  app.use('/api/reviews', reviewRoutes);
  app.use('/api/upload', uploadRoutes);

  const __appDir = path.dirname(fileURLToPath(import.meta.url));
  const frontendDist = path.resolve(__appDir, '../../../frontend/dist');
  const frontendIndex = path.join(frontendDist, 'index.html');
  if (fs.existsSync(frontendIndex)) {
    app.use(express.static(frontendDist));
    app.get(/^(?!\/api|\/uploads).*/, (_req, res) => {
      res.sendFile(frontendIndex);
    });
  }

  app.use((_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use(
    (
      err: Error | AppError,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      if (err instanceof AppError) {
        return res.status(err.statusCode).json({
          error: err.message,
          code: err.code,
        });
      }
      if ((err as any)?.name === 'MulterError') {
        return res.status(400).json({ error: err.message, code: 'UPLOAD_ERROR' });
      }
      if (env.NODE_ENV !== 'test') {
        console.error('Unhandled error:', err);
      }
      res.status(500).json({
        error: err.message || 'Internal server error.',
        code: 'INTERNAL_ERROR',
      });
    }
  );

  return app;
}
