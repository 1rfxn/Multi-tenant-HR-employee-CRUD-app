import mongoose from 'mongoose';

/**
 * Establishes connection to MongoDB using MONGO_URI.
 * Exits the process on initial connection failure so orchestrators can restart cleanly.
 */
const connectDB = async () => {
  const mongoUri = process.env.MONGO_URI;

  if (!mongoUri) {
    throw new Error('MONGO_URI is not defined in environment variables.');
  }

  const conn = await mongoose.connect(mongoUri);
  console.log(`MongoDB connected: ${conn.connection.host}/${conn.connection.name}`);
  return conn;
};

export default connectDB;
