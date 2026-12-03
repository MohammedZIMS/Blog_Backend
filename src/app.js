import compression from 'compression';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env.js';
import { errorHandler } from './middleware/errorHandler.js';
import { notFound } from './middleware/notFound.js';
import { mongoSanitize } from './middleware/mongoSanitize.js';
import { apiLimiter } from './middleware/rateLimiter.js';
import apiRoutes from './routes/index.js';
import { ApiError } from './utils/ApiError.js';

const app = express();

// Render / Vercel sit behind a proxy — needed for correct req.ip & secure cookies.
app.set('trust proxy', 1);
app.disable('x-powered-by');

// ─── Security ─────────────────────────────────────────────
app.use(helmet());
app.use(
  cors({
    origin(origin, callback) {
      // Allow server-to-server tools (Postman, curl) that send no Origin header.
      if (!origin || env.clientUrls.includes(origin)) return callback(null, true);
      return callback(ApiError.forbidden(`Origin ${origin} is not allowed by CORS`));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  }),
);

// ─── Performance ─────────────────────────────────────────
// gzip JSON responses (feeds and post bodies compress ~70–80%).
app.use(compression({ threshold: 1024 }));

// ─── Parsers ──────────────────────────────────────────────
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));
app.use(cookieParser());
app.use(mongoSanitize);

// ─── Logging ──────────────────────────────────────────────
if (!env.isTest) app.use(morgan(env.isProduction ? 'combined' : 'dev'));

// ─── Routes ───────────────────────────────────────────────
app.get('/', (req, res) => {
  res.json({ success: true, message: 'Welcome to the InfozaTech Blog API', docs: '/api/v1/health' });
});

app.use('/api/v1', apiLimiter, apiRoutes);

// ─── Errors ───────────────────────────────────────────────
app.use(notFound);
app.use(errorHandler);

export default app;
