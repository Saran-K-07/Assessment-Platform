# Enterprise Chrome Extension Deployment

This folder contains sample policy templates for force-installing the extension in managed environments.

## Prerequisites

- Hosted and reachable `chrome-extension.crx` at:
  - `https://<your-server>/download`
- Enterprise update manifest endpoint available at:
  - `https://<your-server>/enterprise/extension-updates.xml`
- Stable extension ID generated from your signed `.pem` key.
- Server env var set:
  - `ENTERPRISE_EXTENSION_APP_ID=<your-extension-id>`

Optional (recommended behind reverse proxy):
- `PUBLIC_BASE_URL=https://<your-server>`

## Files

- `windows/chrome-extension-force-install.reg`
- `macos/com.google.Chrome.plist`

Replace these placeholders before use:
- `YOUR_EXTENSION_ID`
- `YOUR_SERVER_URL`

## Notes

- Use HTTPS in production. Chrome managed distribution expects trusted TLS.
- The extension ID must match the CRX signing key.
