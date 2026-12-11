// Must stay first: other modules read process.env as soon as they are imported.
import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import path from 'path';
import swaggerUi from 'swagger-ui-express';
import { apiRouter } from './routes';
import { errorHandler } from './middleware/errorHandler';
import { generalApiLimiter } from './middleware/rateLimiter';
import { openApiSpec } from './docs/openapi';

const app = express();

// Behind Vercel (or any reverse proxy): use the real client address and https.
app.set('trust proxy', 1);

// Security Headers
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  })
);

// CORS configuration
const allowedOrigins = [
  'https://sicoinx.com',
  'https://www.sicoinx.com',
  ...(process.env.NODE_ENV === 'production' ? [] : ['http://localhost:3000', 'http://127.0.0.1:3000', 'http://localhost:8081']),
  ...(process.env.CORS_ORIGIN || '').split(',').map((o) => o.trim()),
].filter(Boolean);

// Other websites get no CORS headers, so browsers will not let them use a signed-in customer's session.
// The Android app and server-to-server partners send no Origin and are unaffected.
app.use(cors({ origin: allowedOrigins, credentials: true }));

// Body Parsing & Cookies
app.use(cookieParser(process.env.COOKIE_SECRET || 'cookie-secret'));
app.use(
  express.json({
    limit: '10mb',
    // The Razorpay webhook signature is checked against the exact bytes received.
    verify: (req, _res, buf) => {
      if ((req as express.Request).originalUrl.startsWith('/api/v1/payments/webhook')) {
        (req as express.Request & { rawBody?: Buffer }).rawBody = Buffer.from(buf);
      }
    },
  })
);
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Static uploads directory
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

// Swagger API Documentation
app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

// General rate limiter
app.use('/api/v1', generalApiLimiter);

// Mount core v1 routes
app.use('/api/v1', apiRouter);

// Centralized error handler
app.use(errorHandler);

// server.ts listens on a port; on Vercel, api/server.js uses this export directly.
export default app;
