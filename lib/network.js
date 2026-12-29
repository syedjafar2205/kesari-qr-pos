import os from 'node:os';

export function getLanAddresses() {
  const interfaces = os.networkInterfaces();
  const addresses = [];
  for (const name of Object.keys(interfaces)) {
    for (const info of interfaces[name] || []) {
      if (info.family === 'IPv4' && !info.internal) {
        addresses.push({ name, address: info.address });
      }
    }
  }
  // Prefer typical Wi-Fi / LAN subnets first
  addresses.sort((a, b) => {
    const score = (x) => {
      if (/wi-?fi|wlan|wireless/i.test(x.name)) return 0;
      if (x.address.startsWith('192.168.')) return 1;
      if (x.address.startsWith('10.')) return 2;
      return 3;
    };
    return score(a) - score(b);
  });
  return addresses;
}

export function getPrimaryBaseUrl(port) {
  const addrs = getLanAddresses();
  if (addrs.length > 0) return `http://${addrs[0].address}:${port}`;
  return `http://localhost:${port}`;
}
