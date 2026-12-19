import { generateVAPIDKeys, setVapidDetails, sendNotification } from 'web-push';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import User from '../models/User.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const VAPID_FILE_PATH = path.resolve(__dirname, '../config/vapid.json');

let cachedKeys = null;

export const ensureVapidKeys = () => {
  if (cachedKeys) return cachedKeys;

  const envPub = process.env.VAPID_PUBLIC_KEY || '';
  const envPriv = process.env.VAPID_PRIVATE_KEY || '';
  if (envPub && envPriv) {
    cachedKeys = { publicKey: envPub, privateKey: envPriv };
    setVapidDetails('mailto:assistant@localhost.local', envPub, envPriv);
    return cachedKeys;
  }

  try {
    if (fs.existsSync(VAPID_FILE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(VAPID_FILE_PATH, 'utf8'));
      if (parsed?.publicKey && parsed?.privateKey) {
        cachedKeys = parsed;
        setVapidDetails('mailto:assistant@localhost.local', parsed.publicKey, parsed.privateKey);
        return cachedKeys;
      }
    }
  } catch {
    // regenerate if corrupt
  }

  const generated = generateVAPIDKeys();
  try {
    fs.writeFileSync(VAPID_FILE_PATH, JSON.stringify(generated, null, 2), 'utf8');
  } catch {
    // ignore read-only disk in restricted envs
  }
  cachedKeys = generated;
  setVapidDetails('mailto:assistant@localhost.local', generated.publicKey, generated.privateKey);
  return cachedKeys;
};

export const getVapidPublicKey = () => {
  return ensureVapidKeys().publicKey;
};

export const sendWebPushToSubscriptions = async (
  subscriptions = [],
  payload = {},
  senderOverride = null
) => {
  if (!Array.isArray(subscriptions) || subscriptions.length === 0) {
    return { sent: 0, expiredEndpoints: [] };
  }

  ensureVapidKeys();
  const body = JSON.stringify(payload);
  let sent = 0;
  const expiredEndpoints = [];

  for (const sub of subscriptions) {
    if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) continue;
    try {
      if (senderOverride) {
        await senderOverride(sub, body);
      } else {
        await sendNotification(sub, body, { urgency: 'high', TTL: 120 });
      }
      sent += 1;
    } catch (err) {
      if (err?.statusCode === 404 || err?.statusCode === 410) {
        expiredEndpoints.push(sub.endpoint);
      }
    }
  }

  return { sent, expiredEndpoints };
};

export const sendWebPushToUser = async (userId, payload = {}) => {
  const user = await User.findById(userId).select('assistantSettings.phonePushSubscriptions').lean();
  const subs = user?.assistantSettings?.phonePushSubscriptions || [];
  if (subs.length === 0) return { sent: 0 };

  const { sent, expiredEndpoints } = await sendWebPushToSubscriptions(subs, payload);

  if (expiredEndpoints.length > 0) {
    await User.updateOne(
      { _id: userId },
      {
        $pull: {
          'assistantSettings.phonePushSubscriptions': {
            endpoint: { $in: expiredEndpoints },
          },
        },
      }
    );
  }

  return { sent };
};
