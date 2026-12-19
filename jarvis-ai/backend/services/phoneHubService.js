import os from 'os';

const phoneClients = new Map(); // userId -> Set<res>

export const registerPhoneClient = (userId, res) => {
  const key = String(userId);
  if (!phoneClients.has(key)) {
    phoneClients.set(key, new Set());
  }
  const set = phoneClients.get(key);
  set.add(res);

  return () => {
    set.delete(res);
    if (set.size === 0) {
      phoneClients.delete(key);
    }
  };
};

export const getConnectedPhoneCount = (userId) => {
  return phoneClients.get(String(userId))?.size || 0;
};

export const pushAlarmToPhoneClients = (userId, payload) => {
  const clients = phoneClients.get(String(userId));
  if (!clients || clients.size === 0) return 0;

  const data = `event: alarm\ndata: ${JSON.stringify(payload)}\n\n`;
  let delivered = 0;

  for (const res of clients) {
    if (!res.writableEnded) {
      res.write(data);
      delivered += 1;
    }
  }
  return delivered;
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
