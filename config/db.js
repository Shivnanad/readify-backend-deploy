import { syncEditions } from './editions.js';
import mongoose from 'mongoose';

const connectDB = async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/readify');
    await syncEditions();
    console.log('MongoDB connected');
  } catch (error) {
    console.error('MongoDB startup failed:', error.name);
    process.exit(1);
  }
};

export default connectDB;
