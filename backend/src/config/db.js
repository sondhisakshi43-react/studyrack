import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';

let localServer = null;

/**
 * Local development without MongoDB installed: when MONGODB_URI is empty, start a
 * private mongod (from the mongodb-memory-server dev dependency) that keeps its data
 * in backend/.data/mongo, so accounts and documents survive restarts.
 * Production always requires a real MONGODB_URI (see config/env.js).
 */
async function startLocalMongo() {
  const { MongoMemoryServer } = await import('mongodb-memory-server');
  const dbPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../.data/mongo');
  await mkdir(dbPath, { recursive: true });
  localServer = await MongoMemoryServer.create({ instance: { dbPath, storageEngine: 'wiredTiger' } });
  console.log(`MONGODB_URI is empty: using a local MongoDB that stores data in ${dbPath}`);
  return localServer.getUri('studyrack');
}

export async function connectDB(uri) {
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri || (await startLocalMongo()));
  console.log(`MongoDB connected: ${mongoose.connection.host}/${mongoose.connection.name}`);
}

export async function disconnectDB() {
  await mongoose.disconnect();
  await localServer?.stop();
}
