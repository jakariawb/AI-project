import os from 'os';

const phoneClients = new Map(); // userId -> Map<clientId, clientRecord>

export const registerPhoneClient = (userId, res, clientId, initialMeta = {}) => {
  const key = String(userId);
  if (!phoneClients.has(key)) {
    phoneClients.set(key, new Map());
  }
  const map = phoneClients.get(key);
  const id = String(clientId || `phone-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);

  map.set(id, {
    clientId: id,
    res,
    deviceName: initialMeta.deviceName || 'Phone Browser',
    battery: initialMeta.battery ?? null,
    charging: initialMeta.charging ?? null,
    micReady: Boolean(initialMeta.micReady),
    notifReady: Boolean(initialMeta.notifReady),
    location: initialMeta.location || null,
    lastPhoto: initialMeta.lastPhoto || null,
    torchOn: Boolean(initialMeta.torchOn),
    volume: initialMeta.volume ?? 100,
    connectedAt: new Date().toISOString(),
    lastSeenAt: new Date().toISOString(),
  });

  return {
    clientId: id,
    unregister: () => {
      map.delete(id);
      if (map.size === 0) {
        phoneClients.delete(key);
      }
    },
  };
};

export const updatePhoneClientStatus = (userId, clientId, status = {}) => {
  const map = phoneClients.get(String(userId));
  if (!map || !clientId) return false;
  const record = map.get(String(clientId));
  if (!record) return false;

  if (status.deviceName !== undefined) record.deviceName = String(status.deviceName).slice(0, 80);
  if (status.battery !== undefined) record.battery = status.battery;
  if (status.charging !== undefined) record.charging = status.charging;
  if (status.micReady !== undefined) record.micReady = Boolean(status.micReady);
  if (status.notifReady !== undefined) record.notifReady = Boolean(status.notifReady);
  if (status.location !== undefined) record.location = status.location;
  if (status.lastPhoto !== undefined) {
    record.lastPhoto = status.lastPhoto ? String(status.lastPhoto).slice(0, 350000) : null;
  }
  if (status.torchOn !== undefined) record.torchOn = Boolean(status.torchOn);
  if (status.volume !== undefined) record.volume = Number(status.volume);
  record.lastSeenAt = new Date().toISOString();
  return true;
};

export const getConnectedPhones = (userId) => {
  const map = phoneClients.get(String(userId));
  if (!map) return [];
  return Array.from(map.values()).map(({ res: _res, ...meta }) => meta);
};

export const getConnectedPhoneCount = (userId) => {
  return phoneClients.get(String(userId))?.size || 0;
};

export const pushEventToPhoneClients = (userId, eventName, payload) => {
  const map = phoneClients.get(String(userId));
  if (!map || map.size === 0) return 0;

  const data = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  let delivered = 0;

  for (const record of map.values()) {
    if (!record.res.writableEnded) {
      record.res.write(data);
      delivered += 1;
    }
  }
  return delivered;
};

export const pushAlarmToPhoneClients = (userId, payload) => {
  return pushEventToPhoneClients(userId, 'alarm', payload);
};

export const getLanIpv4Addresses = () => {
  const interfaces = os.networkInterfaces();
  const ips = [];

  for (const ifaceList of Object.values(interfaces)) {
    if (!Array.isArray(ifaceList)) continue;
    for (const info of ifaceList) {
      if (info.family === 'IPv4' && !info.internal) {
        ips.push(info.address);
      }
    }
  }
  return ips;
};
