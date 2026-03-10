const fs = require('fs');
const os = require('os');
const path = require('path');

function isPrivateIpv4(ipAddress) {
  if (!ipAddress || ipAddress === '127.0.0.1') {
    return false;
  }

  if (ipAddress.startsWith('10.')) {
    return true;
  }

  if (ipAddress.startsWith('192.168.')) {
    return true;
  }

  const match172 = ipAddress.match(/^172\.(\d{1,3})\./);
  if (match172) {
    const secondOctet = Number(match172[1]);
    return secondOctet >= 16 && secondOctet <= 31;
  }

  return false;
}

function detectLanIpv4() {
  const interfaces = os.networkInterfaces();
  const preferredOrder = ['en0', 'en1', 'eth0', 'wlan0'];

  for (const interfaceName of preferredOrder) {
    const candidates = interfaces[interfaceName] || [];
    for (const iface of candidates) {
      const family = typeof iface.family === 'string' ? iface.family : String(iface.family);
      if (family === 'IPv4' && !iface.internal && isPrivateIpv4(iface.address)) {
        return iface.address;
      }
    }
  }

  for (const candidates of Object.values(interfaces)) {
    for (const iface of candidates || []) {
      const family = typeof iface.family === 'string' ? iface.family : String(iface.family);
      if (family === 'IPv4' && !iface.internal && isPrivateIpv4(iface.address)) {
        return iface.address;
      }
    }
  }

  return null;
}

function syncWorkspaceConfigIp(detectedIp) {
  const configPath = path.resolve(__dirname, '..', 'config.json');

  let config = {};
  try {
    const rawConfig = fs.readFileSync(configPath, 'utf8');
    config = JSON.parse(rawConfig);
  } catch {
    config = {};
  }

  const nextConfig = {
    ...config,
    server: {
      ...(config.server || {}),
      ip: detectedIp
    }
  };

  const prevIp = config.server?.ip;
  if (prevIp === detectedIp) {
    console.log(`[sync-server-ip] config.json server.ip already ${detectedIp}`);
    return false;
  }

  fs.writeFileSync(configPath, `${JSON.stringify(nextConfig, null, 2)}\n`, 'utf8');
  console.log(`[sync-server-ip] Updated config.json server.ip: ${String(prevIp || '(empty)')} -> ${detectedIp}`);
  return true;
}

function syncExtensionConfigIp(detectedIp) {
  const extensionConfigPath = path.resolve(__dirname, '..', 'chrome-extension', 'config.js');

  let extensionConfigContent = '';
  try {
    extensionConfigContent = fs.readFileSync(extensionConfigPath, 'utf8');
  } catch {
    console.warn('[sync-server-ip] Unable to read chrome-extension/config.js; skipping extension IP sync.');
    return false;
  }

  const serverIpPattern = /(serverIp\s*:\s*['"])([^'"]+)(['"])/;
  const existingMatch = extensionConfigContent.match(serverIpPattern);
  const previousIp = existingMatch?.[2] || null;

  if (!existingMatch) {
    console.warn('[sync-server-ip] serverIp field not found in chrome-extension/config.js; skipping extension IP sync.');
    return false;
  }

  if (previousIp === detectedIp) {
    console.log(`[sync-server-ip] chrome-extension/config.js serverIp already ${detectedIp}`);
    return false;
  }

  const updatedContent = extensionConfigContent.replace(serverIpPattern, `$1${detectedIp}$3`);
  fs.writeFileSync(extensionConfigPath, updatedContent, 'utf8');
  console.log(`[sync-server-ip] Updated chrome-extension/config.js serverIp: ${String(previousIp || '(empty)')} -> ${detectedIp}`);
  return true;
}

function syncServerIp() {
  const detectedIp = detectLanIpv4();

  if (!detectedIp) {
    console.warn('[sync-server-ip] No private IPv4 found; keeping existing IP values.');
    return;
  }

  const workspaceUpdated = syncWorkspaceConfigIp(detectedIp);
  const extensionUpdated = syncExtensionConfigIp(detectedIp);

  if (!workspaceUpdated && !extensionUpdated) {
    console.log(`[sync-server-ip] No updates needed. Active LAN IP: ${detectedIp}`);
  }
}

syncServerIp();