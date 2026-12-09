import { createServer, preview } from 'vite'

const [mode, host, portText] = process.argv.slice(2)
const port = Number(portText)
if (!/^\d+$/.test(portText) || port < 1 || port > 65535) {
  throw new Error(`Invalid STUDIO_PORT='${portText}'. Expected a port from 1 to 65535.`)
}

const options = { host, port, strictPort: true }
const server = mode === 'preview'
  ? await preview({ preview: options })
  : await createServer({ server: options })

if (mode === 'dev') await server.listen()
server.printUrls()
console.log(`Vite is listening (PID ${process.pid}).`)
