const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

function normalizeCliArgs(argv) {
  const args = {};
  for (let index = 2; index < argv.length; index += 1) {
    const raw = String(argv[index] || '');
    const [key, ...valueParts] = raw.split('=');
    const valueFromEquals = valueParts.length > 0 ? valueParts.join('=') : null;
    if (key === '--extension') {
      args.extension = valueFromEquals ?? argv[index + 1];
      if (valueFromEquals == null) index += 1;
    }
    if (key === '--key') {
      args.key = valueFromEquals ?? argv[index + 1];
      if (valueFromEquals == null) index += 1;
    }
    if (key === '--chrome') {
      args.chrome = valueFromEquals ?? argv[index + 1];
      if (valueFromEquals == null) index += 1;
    }
  }
  return args;
}

function findChromeBinary(customChromePath) {
  if (customChromePath) {
    return customChromePath;
  }

  if (process.env.CHROME_PATH) {
    return process.env.CHROME_PATH;
  }

  const platform = process.platform;
  if (platform === 'darwin') {
    const macCandidates = [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      path.join(os.homedir(), 'Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
    ];
    return macCandidates.find((candidate) => fs.existsSync(candidate)) || null;
  }

  if (platform === 'win32') {
    const windowsCandidates = [
      path.join(process.env.PROGRAMFILES || 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe')
    ].filter(Boolean);
    return windowsCandidates.find((candidate) => fs.existsSync(candidate)) || 'chrome.exe';
  }

  return null;
}

function packExtension() {
  const workspaceRoot = path.resolve(__dirname, '..');
  const cliArgs = normalizeCliArgs(process.argv);

  const extensionPath = path.resolve(workspaceRoot, cliArgs.extension || 'chrome-extension');
  const keyPath = path.resolve(workspaceRoot, cliArgs.key || 'chrome-extension.pem');
  const chromeBinary = findChromeBinary(cliArgs.chrome);

  if (!chromeBinary) {
    console.error('[pack-extension-crx] Unable to locate Chrome binary. Provide --chrome="<path>" or set CHROME_PATH.');
    process.exit(1);
  }

  if (!fs.existsSync(extensionPath)) {
    console.error(`[pack-extension-crx] Extension directory not found: ${extensionPath}`);
    process.exit(1);
  }

  if (!fs.existsSync(keyPath)) {
    console.error(`[pack-extension-crx] Key file not found: ${keyPath}`);
    process.exit(1);
  }

  const packArgs = [
    `--pack-extension=${extensionPath}`,
    `--pack-extension-key=${keyPath}`
  ];

  console.log(`[pack-extension-crx] Using Chrome binary: ${chromeBinary}`);
  console.log(`[pack-extension-crx] Packing extension: ${extensionPath}`);
  console.log(`[pack-extension-crx] Using key: ${keyPath}`);

  const processHandle = spawn(chromeBinary, packArgs, {
    stdio: 'inherit'
  });

  processHandle.on('error', (error) => {
    console.error(`[pack-extension-crx] Failed to launch Chrome pack command: ${error.message}`);
    process.exit(1);
  });

  processHandle.on('exit', (code) => {
    if (code !== 0) {
      console.error(`[pack-extension-crx] Chrome pack command failed with exit code ${code}.`);
      process.exit(code || 1);
    }

    const expectedCrxPath = `${extensionPath}.crx`;
    if (fs.existsSync(expectedCrxPath)) {
      console.log(`[pack-extension-crx] Created CRX: ${expectedCrxPath}`);
    } else {
      console.log('[pack-extension-crx] Chrome finished, but CRX path could not be confirmed automatically.');
    }
  });
}

packExtension();