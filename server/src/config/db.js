import mongoose from 'mongoose';

mongoose.set('strictQuery', true);

export const connectDB = async () => {
  const uri = process.env.MONGO_URI;

  if (!uri || uri.includes('<username>') || uri.includes('<password>')) {
    throw new Error(
      'MONGO_URI is missing or still uses placeholder values in server/.env'
    );
  }

  const conn = await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 8000,
  });

  console.log(
    `MongoDB connected: ${conn.connection.host}/${conn.connection.name}`
  );
  return conn;
};
