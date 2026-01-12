import mongoose from 'mongoose';
import { ENV } from './env';
import Logger from '../utils/logger';

const uri = ENV.MONGO_URI || 'mongodb://localhost:27017/polymarket_copytrading';

const connectDB = async () => {
    try {
        await mongoose.connect(uri);
        Logger.success('MongoDB connected');
    } catch (error) {
        Logger.error(`MongoDB connection failed: ${error instanceof Error ? error.message : String(error)}`);
        process.exit(1);
    }
};

/**
 * Close MongoDB connection gracefully
 */
export const closeDB = async (): Promise<void> => {
    try {
        await mongoose.connection.close();
        Logger.success('MongoDB connection closed');
    } catch (error) {
        Logger.warning(
            `Error closing MongoDB connection: ${error instanceof Error ? error.message : String(error)}`
        );
    }
};

export default connectDB;
