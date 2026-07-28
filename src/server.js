require('dotenv').config();

const http = require('http');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');

const { connectDB } = require('./config/database');
const { initFirebase } = require('./config/firebase');
const { verifyEmailTransport } = require('./config/email');
const { apiLimiter } = require('./middleware/rateLimit');
const { notFound, errorHandler } = require('./middleware/error');
const { initSocket } = require('./socket');

// Routes
const authRoutes = require('./routes/auth');
const transactionRoutes = require('./routes/transactions');
const budgetRoutes = require('./routes/budgets');
const analyticsRoutes = require('./routes/analytics');
const userRoutes = require('./routes/user');
const goalRoutes = require('./routes/goals');

const app = express();
const PORT = process.env.PORT || 5000;
const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:3000';

// Normalise the allowed CORS origin(s) once so REST + Socket.io agree.
// FRONTEND_URL may be "*", a single origin, or a comma-separated list.
const CORS_ORIGIN =
  FRONTEND_URL === '*'
    ? true
    : FRONTEND_URL.split(',').map((o) => o.trim()).filter(Boolean);

app.set('trust proxy', 1);

/* ---------- Core middleware ---------- */
app.use(helmet());
app.use(
  cors({
    origin: CORS_ORIGIN,
    credentials: true,
  })
);
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));

/* ---------- Health check (unauthenticated) ---------- */
app.get('/api/health', (req, res) => {
  res.json({ ok: true, service: 'finwise-api', time: new Date().toISOString() });
});

/* ---------- Rate limiting on all /api routes ---------- */
app.use('/api', apiLimiter);

/* ---------- REST routes ---------- */
app.use('/api/auth', authRoutes);
app.use('/api/transactions', transactionRoutes);
app.use('/api/budgets', budgetRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/user', userRoutes);
app.use('/api/goals', goalRoutes);

/* ---------- 404 + global error handler (must be last) ---------- */
app.use(notFound);
app.use(errorHandler);

/* ---------- Bootstrap ---------- */
const server = http.createServer(app);

async function start() {
  // Firebase + email init are synchronous/best-effort and never block boot.
  initFirebase();
  verifyEmailTransport();

  // Socket.io attaches to the same HTTP server.
  initSocket(server, CORS_ORIGIN);

  // MongoDB is required; connectDB exits the process on failure.
  await connectDB();

  server.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 FINWISE API listening on http://0.0.0.0:${PORT}`);
});
}

start();

// Fail loudly on unhandled rejections rather than dying silently.
process.on('unhandledRejection', (reason) => {
  // eslint-disable-next-line no-console
  console.error('Unhandled rejection:', reason);
});

module.exports = app;
