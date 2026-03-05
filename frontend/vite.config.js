import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const readWorkspaceConfig = () => {
  const configPath = path.resolve(__dirname, '..', 'config.json')

  try {
    const rawConfig = fs.readFileSync(configPath, 'utf8')
    return JSON.parse(rawConfig)
  } catch {
    return {}
  }
}

const toValidPort = (value, fallbackPort) => {
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallbackPort
}

const workspaceConfig = readWorkspaceConfig()
const serverConfig = workspaceConfig.server || {}
const frontendConfig = workspaceConfig.frontend || {}

const frontendHost = String(frontendConfig.host || '0.0.0.0').trim() || '0.0.0.0'
const frontendPort = toValidPort(frontendConfig.port, 5173)
const serverIp = String(serverConfig.ip || '127.0.0.1').trim() || '127.0.0.1'
const apiHost = String(frontendConfig.api?.host || serverIp).trim() || serverIp
const apiProtocol = String(frontendConfig.api?.protocol || 'http').trim() || 'http'
const apiPort = toValidPort(frontendConfig.api?.port || serverConfig.port, 4300)
const defaultApiTarget = `${apiProtocol}://${apiHost}:${apiPort}`

export default defineConfig({
  plugins: [react()],
  define: {
    __IAMNEO_SERVER_API_PORT__: JSON.stringify(apiPort)
  },
  server: {
    host: frontendHost,
    port: frontendPort,
    proxy: {
      '/api': {
        target: process.env.VITE_API_TARGET || defaultApiTarget,
        changeOrigin: true
      }
    }
  }
})
