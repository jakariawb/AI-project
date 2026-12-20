import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const rawApiKey = process.env.OPENAI_API_KEY || '';
const isGroqKey = rawApiKey.startsWith('gsk_');
const rawModel = process.env.OPENAI_MODEL || (isGroqKey ? 'openai/gpt-oss-120b' : 'gpt-4o-mini');

const env = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  mongodbUri: process.env.MONGODB_URI || '',
  jwtSecret: process.env.JWT_SECRET || '',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  openaiApiKey: rawApiKey,
  openaiModel: isGroqKey && rawModel.startsWith('gpt-') ? 'openai/gpt-oss-120b' : rawModel,
  openaiBaseUrl: process.env.OPENAI_BASE_URL || (isGroqKey ? 'https://api.groq.com/openai/v1' : ''),
  sttModel: process.env.STT_MODEL || (isGroqKey ? 'whisper-large-v3-turbo' : 'whisper-1'),
  searchProvider: (process.env.SEARCH_PROVIDER || 'tavily').toLowerCase(),
  tavilyApiKey: process.env.TAVILY_API_KEY || '',
  serperApiKey: process.env.SERPER_API_KEY || '',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  serveFrontend: process.env.SERVE_FRONTEND !== 'false',
  twilioAccountSid: process.env.TWILIO_ACCOUNT_SID || '',
  twilioAuthToken: process.env.TWILIO_AUTH_TOKEN || '',
  twilioFromNumber: process.env.TWILIO_FROM_NUMBER || '',
  firebaseProjectId: process.env.FIREBASE_PROJECT_ID || 'ai-personal-assistant-ae127',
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
