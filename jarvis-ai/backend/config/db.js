import dns from 'dns';
import mongoose from 'mongoose';
import env from './env.js';

const connectDB = async () => {
  if (!env.mongodbUri) {
    throw new Error('MONGODB_URI environment variable is required to connect to MongoDB.');
  }

  mongoose.set('strictQuery', true);

  try {
    const conn = await mongoose.connect(env.mongodbUri, {
      serverSelectionTimeoutMS: 10000,
    });
    console.log(`[JARVIS DB] MongoDB connected: ${conn.connection.host}/${conn.connection.name}`);
    return conn;
  } catch (err) {
    // Windows ISP/local DNS resolvers often reject Node c-ares SRV lookups (querySrv ECONNREFUSED)
    if (
      env.mongodbUri.startsWith('mongodb+srv://') &&
      /querySrv|ECONNREFUSED|ETIMEOUT|ENOTFOUND/i.test(err.message || '')
    ) {
      console.warn(
        `[JARVIS DB] SRV DNS lookup failed (${err.message}); retrying via public DNS (8.8.8.8, 1.1.1.1)...`
      );
      dns.setServers(['8.8.8.8', '1.1.1.1', '8.8.4.4']);
      const conn = await mongoose.connect(env.mongodbUri, {
        serverSelectionTimeoutMS: 12000,
      });
      console.log(`[JARVIS DB] MongoDB connected: ${conn.connection.host}/${conn.connection.name}`);
      return conn;
    }
    throw err;
  }
};

export default connectDB;
