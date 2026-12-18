import mongoose from 'mongoose';
import env from './env.js';

const connectDB = async () => {
  if (!env.mongodbUri) {
    throw new Error('MONGODB_URI environment variable is required to connect to MongoDB.');
  }

  mongoose.set('strictQuery', true);

  const conn = await mongoose.connect(env.mongodbUri, {
    serverSelectionTimeoutMS: 10000,
  });

  console.log(`[JARVIS DB] MongoDB connected: ${conn.connection.host}/${conn.connection.name}`);
  return conn;
};

export default connectDB;
