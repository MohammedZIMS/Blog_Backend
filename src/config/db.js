import mongoose from 'mongoose';
import { env } from './env.js';

// NoSQL-injection defence is handled by the `mongoSanitize` middleware
// (strips "$"/"." keys from input) plus strict Zod validation on every route.
mongoose.set('strictQuery', true);

export async function connectDB() {
  mongoose.connection.on('error', (err) => {
    console.error('❌ MongoDB connection error:', err.message);
  });
  mongoose.connection.on('disconnected', () => {
    console.warn('⚠️  MongoDB disconnected');
  });

  const conn = await mongoose.connect(env.MONGODB_URI, {
    serverSelectionTimeoutMS: 10000,
    autoIndex: !env.isProduction,
  });

  console.log(`✅ MongoDB connected: ${conn.connection.host}/${conn.connection.name}`);
  return conn;
}

export async function disconnectDB() {
  await mongoose.connection.close();
  console.log('🔌 MongoDB connection closed');
}
