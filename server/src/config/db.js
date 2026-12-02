import mongoose from 'mongoose';
import { env } from './env.js';
import { logger } from './logger.js';
import * as models from '../models/index.js';

let isConnected = false;
let memoryServer = null;

/**
 * Synchronize schema indexes across all registered models (non-test environments)
 */
export const syncAllIndexes = async () => {
  if (env.NODE_ENV === 'test') {
    return;
  }

  try {
    const modelList = Object.values(models).filter(
      (m) => m && typeof m.syncIndexes === 'function'
    );
    await Promise.all(
      modelList.map(async (Model) => {
        try {
          await Model.syncIndexes();
        } catch (err) {
          logger.warn(`syncIndexes warning for ${Model.modelName}: ${err.message}`);
        }
      })
    );
    logger.info('✅ Schema indexes synchronized across all models');
  } catch (err) {
    logger.warn(`Index synchronization error: ${err.message}`);
  }
};

/**
 * Connect to MongoDB with graceful error handling and retry logic
 * @returns {Promise<typeof mongoose>}
 */
export const connectDB = async () => {
  if (isConnected) {
    return mongoose;
  }

  let uri = env.NODE_ENV === 'test' ? env.MONGO_TEST_URI : env.MONGO_URI;

  try {
    if (process.env.USE_MEMORY_DB === 'true' && env.NODE_ENV !== 'test') {
      const { MongoMemoryServer } = await import('mongodb-memory-server');
      memoryServer = await MongoMemoryServer.create();
      uri = memoryServer.getUri();
      logger.info(`🧠 Started in-process MongoMemoryServer at ${uri}`);
    }

    const conn = await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 5000,
      maxPoolSize: 100,
      minPoolSize: 10,
      autoIndex: true
    });

    isConnected = conn.connections[0].readyState === 1;
    logger.info(`✅ MongoDB Connected: ${conn.connection.host}/${conn.connection.name}`);

    // Synchronize indexes on startup in non-test environments
    if (env.NODE_ENV !== 'test') {
      await syncAllIndexes();
    }

    // Auto-seed foundation + Demo Mode accounts/reports when DB is fresh in non-test environments
    if (env.NODE_ENV !== 'test' && process.env.AUTO_SEED_DEMO !== 'false') {
      const hasDemoUser = await models.User.exists({ email: 'candidate@adaptiq.ai' }).catch(() => null);
      const qCount = await models.Question.countDocuments().catch(() => 0);
      if (!hasDemoUser || qCount === 0) {
        const { seedDemoData } = await import('../seed/demoData.js');
        await seedDemoData().catch((err) => {
          logger.warn(`Auto demo seed skipped: ${err.message}`);
        });
      }
    }

    mongoose.connection.on('error', (err) => {
      logger.error('MongoDB connection error:', err);
    });

    mongoose.connection.on('disconnected', () => {
      logger.warn('MongoDB disconnected. Reconnecting...');
      isConnected = false;
    });

    return conn;
  } catch (error) {
    logger.error(`❌ MongoDB connection failed: ${error.message}`);
    // If not in test mode, we might want to log warning or let app continue if offline
    if (env.NODE_ENV === 'production') {
      process.exit(1);
    }
    throw error;
  }
};

/**
 * Disconnect from MongoDB (useful for test teardown)
 */
export const disconnectDB = async () => {
  if (isConnected) {
    await mongoose.disconnect();
    isConnected = false;
    logger.info('MongoDB disconnected cleanly');
  }
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
};

export default connectDB;
