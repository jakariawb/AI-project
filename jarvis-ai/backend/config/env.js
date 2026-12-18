import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const env = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  mongodbUri: process.env.MONGODB_URI || '',
  jwtSecret: process.env.JWT_SECRET || '',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  openaiApiKey: process.env.OPENAI_API_KEY || '',
  openaiModel: process.env.OPENAI_MODEL || 'gpt-4o-mini',
  openaiBaseUrl: process.env.OPENAI_BASE_URL || '',
  searchProvider: (process.env.SEARCH_PROVIDER || 'tavily').toLowerCase(),
  tavilyApiKey: process.env.TAVILY_API_KEY || '',
  serperApiKey: process.env.SERPER_API_KEY || '',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
};

export const validateCriticalEnv = () => {
  const warnings = [];
  if (!env.mongodbUri) warnings.push('MONGODB_URI is not set.');
  if (!env.jwtSecret || env.jwtSecret.includes('change_this')) {
    warnings.push('JWT_SECRET is missing or using an insecure default.');
  }
  if (!env.openaiApiKey) {
    warnings.push('OPENAI_API_KEY is not set. AI chat/coding endpoints will return a configuration error until provided.');
  }
  return warnings;
};

export default env;
