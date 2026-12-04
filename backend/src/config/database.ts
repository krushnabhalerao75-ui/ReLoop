import mongoose from 'mongoose';
import { logger } from './logger.ts';

export async function connectMongo(uri: string): Promise<void> {
  if (mongoose.connection.readyState === 1) return;
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 5000,
    maxPoolSize: 20,
  });
  logger.info('mongodb_connected', { dbName: mongoose.connection.name });
}

export async function disconnectMongo(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
