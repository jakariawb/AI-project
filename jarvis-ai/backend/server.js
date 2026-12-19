import app from './app.js';
import connectDB from './config/db.js';
import env, { validateCriticalEnv } from './config/env.js';
import { startAlarmScheduler, stopAlarmScheduler } from './services/alarmSchedulerService.js';

const startServer = async () => {
  const warnings = validateCriticalEnv();
  for (const warning of warnings) {
    console.warn(`[JARVIS ENV WARNING] ${warning}`);
  }

  try {
    await connectDB();
    startAlarmScheduler();
  } catch (err) {
    console.error('[JARVIS FATAL] Could not connect to MongoDB:', err.message);
    process.exit(1);
  }

  const server = app.listen(env.port, () => {
    console.log(`[JARVIS CORE] Server running on http://localhost:${env.port} (${env.nodeEnv})`);
  });

  const shutdown = () => {
    console.log('[JARVIS CORE] Shutting down gracefully...');
    stopAlarmScheduler();
    server.close(() => process.exit(0));
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
};

startServer();
