/**
 * socket/index.js
 * ---------------
 * Socket.io server initialization and Firebase-authenticated connection
 * handling. Each connected client joins a private room keyed by their
 * Firebase UID, so real-time events (new transaction, budget progress) are
 * delivered only to that user's own devices.
 *
 * Emitting is done through services/socketService.js so controllers never
 * touch the io instance directly.
 */
const { Server } = require('socket.io');
const { verifyIdToken, isFirebaseReady } = require('../config/firebase');
const socketService = require('../services/socketService');

/**
 * Attach Socket.io to an existing HTTP server.
 * @param {import('http').Server} httpServer
 * @param {string} frontendUrl  Allowed CORS origin.
 */
function initSocket(httpServer, frontendUrl) {
  const io = new Server(httpServer, {
    cors: {
      origin: frontendUrl || '*',
      methods: ['GET', 'POST'],
      credentials: true,
    },
  });

  /**
   * Auth handshake. The client passes its Firebase ID token via
   * `auth: { token }` in the io() options. If Firebase Admin isn't configured
   * (local dev without credentials), we fall back to a `uid` provided in the
   * handshake so real-time still works during development.
   */
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth && socket.handshake.auth.token;
      const devUid = socket.handshake.auth && socket.handshake.auth.uid;

      if (isFirebaseReady() && token) {
        const decoded = await verifyIdToken(token);
        socket.uid = decoded.uid;
        return next();
      }

      // Development fallback — no Firebase Admin configured.
      if (!isFirebaseReady() && devUid) {
        socket.uid = devUid;
        return next();
      }

      return next(new Error('Unauthorized socket connection'));
    } catch (err) {
      return next(new Error('Unauthorized socket connection'));
    }
  });

  io.on('connection', (socket) => {
    const { uid } = socket;
    // Private per-user room.
    socket.join(`user:${uid}`);

    // eslint-disable-next-line no-console
    console.log(`🔌 Socket connected: ${socket.id} (user ${uid})`);

    socket.on('disconnect', () => {
      // eslint-disable-next-line no-console
      console.log(`🔌 Socket disconnected: ${socket.id}`);
    });
  });

  // Hand the io instance to the emit helper.
  socketService.setIo(io);
  return io;
}

module.exports = { initSocket };
