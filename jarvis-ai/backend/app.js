import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import mongoSanitize from 'express-mongo-sanitize';
import mongoose from 'mongoose';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

import env from './config/env.js';
import { globalRateLimiter } from './middleware/rateLimitMiddleware.js';
import { notFoundHandler, errorHandler } from './middleware/errorMiddleware.js';
import { isSearchConfigured } from './services/searchService.js';

import authRoutes from './routes/authRoutes.js';
import aiRoutes from './routes/aiRoutes.js';
import conversationRoutes from './routes/conversationRoutes.js';
import memoryRoutes from './routes/memoryRoutes.js';
import taskRoutes from './routes/taskRoutes.js';
import noteRoutes from './routes/noteRoutes.js';
import fileRoutes from './routes/fileRoutes.js';
import settingsRoutes from './routes/settingsRoutes.js';
import phoneMessageRoutes from './routes/phoneMessageRoutes.js';
import emailRoutes from './routes/emailRoutes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_DIST_DIR = path.resolve(__dirname, '../frontend/dist');

const app = express();

app.set('trust proxy', 1);

app.use(
  helmet({
    hsts: env.nodeEnv === 'production',
    contentSecurityPolicy: env.serveFrontend
      ? {
          directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'", "'unsafe-inline'", 'https://apis.google.com', 'https://www.gstatic.com'],
            styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
            fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
            imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
            mediaSrc: ["'self'", 'blob:', 'data:'],
            connectSrc: [
              "'self'",
              'ws:',
              'wss:',
              'https://identitytoolkit.googleapis.com',
              'https://securetoken.googleapis.com',
              'https://www.googleapis.com',
              'https://firebaseinstallations.googleapis.com',
              'https://*.firebaseapp.com',
            ],
            frameSrc: ["'self'", 'https://*.firebaseapp.com', 'https://accounts.google.com'],
            upgradeInsecureRequests: null,
          },
        }
      : undefined,
  })
);
const allowedOrigins = env.clientUrl.split(',').map((o) => o.trim());

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      if (
        env.nodeEnv !== 'production' &&
        /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/.test(
          origin
        )
      ) {
        return callback(null, true);
      }
      return callback(new Error('Not allowed by CORS'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  })
);
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));
app.use(cookieParser());
app.use(mongoSanitize());

app.use('/api', globalRateLimiter);

app.get('/api/health', (_req, res) => {
  res.json({
    success: true,
    status: 'operational',
    service: 'J.A.R.V.I.S. AI Backend',
    databaseConnected: mongoose.connection.readyState === 1,
    openaiConfigured: Boolean(env.openaiApiKey),
    searchConfigured: isSearchConfigured(),
    model: env.openaiModel,
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/conversations', conversationRoutes);
app.use('/api/memories', memoryRoutes);
app.use('/api/tasks', taskRoutes);
app.use('/api/notes', noteRoutes);
app.use('/api/files', fileRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/phone-messaging', phoneMessageRoutes);
app.use('/api/email', emailRoutes);

if (env.serveFrontend && fs.existsSync(path.join(FRONTEND_DIST_DIR, 'index.html'))) {
  app.use(express.static(FRONTEND_DIST_DIR));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(FRONTEND_DIST_DIR, 'index.html'));
  });
}

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
