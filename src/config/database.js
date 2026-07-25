/**
 * MongoDB connection (Mongoose).
 *
 * MONGODB_URI is the ONLY hard requirement to boot the server. If it is
 * missing we throw immediately with a clear message — every other integration
 * (Firebase, email, sockets) degrades gracefully, but there is no app without
 * a database.
 */
const mongoose = require('mongoose');

async function connectDB() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error(
      'MONGODB_URI is not set. Copy .env.example to .env and add your ' +
        'MongoDB Atlas connection string.'
    );
  }

  // Fail fast instead of buffering queries forever when Atlas is unreachable.
  mongoose.set('strictQuery', true);

  const conn = await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000,
    // Explicit default so a URI missing the db-name segment (`.../?opts`)
    // still lands in a named DB instead of silently writing to `test`.
    dbName: process.env.MONGODB_DB || 'finwise',
  });

  // eslint-disable-next-line no-console
  console.log(`✅ MongoDB connected: ${conn.connection.host}/${conn.connection.name}`);
  if (conn.connection.name === 'test') {
    // eslint-disable-next-line no-console
    console.warn(
      '⚠️  Connected to the default "test" database. Add a db name to MONGODB_URI ' +
        '(e.g. mongodb+srv://.../finwise?...) or set MONGODB_DB.'
    );
  }

  mongoose.connection.on('error', (err) => {
    // eslint-disable-next-line no-console
    console.error('MongoDB connection error:', err.message);
  });
  mongoose.connection.on('disconnected', () => {
    // eslint-disable-next-line no-console
    console.warn('⚠️  MongoDB disconnected.');
  });

  return conn;
}

module.exports = { connectDB };
