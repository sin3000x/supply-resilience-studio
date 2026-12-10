import { createHash, randomUUID } from 'node:crypto'
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Plugin } from 'vite'
import { validateLaneCatalog } from '../src/services/laneCatalogService'

const maxBytes = 4 * 1024 * 1024
const digest = (content: string) => `"${createHash('sha256').update(content).digest('hex')}"`

export function laneApi(): Plugin {
  let laneFile: string
  return {
    name: 'lane-catalog-api',
    apply: 'serve',
    configureServer(server) {
      const root = server.config.root
      laneFile = resolve(root, 'data/internal/lanes.json')
      server.middlewares.use('/api/lanes', async (req, res) => {
        const send = (status: number, body: string, etag?: string) => {
          res.statusCode = status
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          res.setHeader('Cache-Control', 'no-store')
          if (etag) res.setHeader('ETag', etag)
          res.end(body)
        }
        const error = (status: number, code: string) => send(status, JSON.stringify({ error: code }))
        try {
          if (req.method === 'GET') {
            const content = readFileSync(laneFile, 'utf8')
            return send(200, content, digest(content))
          }
          if (req.method !== 'POST') {
            res.setHeader('Allow', 'GET, POST')
            return error(405, 'method')
          }
          if (req.headers['content-type']?.split(';')[0]?.trim() !== 'application/json') {
            return error(415, 'content type')
          }
          // Browser requests to this file-writing endpoint must come from Studio's own origin.
          if (req.headers.origin) {
            let origin: URL
            try { origin = new URL(req.headers.origin) } catch { return error(403, 'origin') }
            const rawForwardedHost = req.headers['x-forwarded-host']
            const forwardedHost = (Array.isArray(rawForwardedHost) ? rawForwardedHost[0] : rawForwardedHost)?.split(',')[0]?.trim()
            const matchesHost = origin.host === req.headers.host || (Boolean(forwardedHost) && origin.host === forwardedHost)
            if (!matchesHost || req.headers['sec-fetch-site'] === 'cross-site') {
              return error(403, 'origin')
            }
          }
          const chunks: Buffer[] = []
          let size = 0
          for await (const chunk of req.iterator({ destroyOnReturn: false })) {
            const buffer = Buffer.from(chunk)
            size += buffer.length
            if (size > maxBytes) {
              req.resume()
              return error(413, 'size')
            }
            chunks.push(buffer)
          }
          const bundle = JSON.parse(readFileSync(resolve(root, 'src/data/generated/referenceBundle.json'), 'utf8'))
          const { nodes } = JSON.parse(readFileSync(resolve(root, 'public/data/graph/nodes.json'), 'utf8'))
          const anchors = new Set<string>(Object.keys(bundle.anchors))
          const endpoints = new Set<string>(bundle.sites.map((site: { id: string }) => site.id))
          for (const node of nodes) {
            for (const id of [node.id, node.refId, ...node.refIds ?? [], ...node.legacyIds ?? []]) {
              if (!id) continue
              anchors.add(id)
              endpoints.add(id)
            }
          }
          let lanes
          try {
            lanes = validateLaneCatalog(JSON.parse(Buffer.concat(chunks).toString('utf8')), { anchors, endpoints })
          } catch {
            return error(400, 'invalid catalog')
          }
          const current = readFileSync(laneFile, 'utf8')
          if (req.headers['if-match'] && req.headers['if-match'] !== digest(current)) return error(412, 'conflict')
          const content = JSON.stringify(lanes, null, 2) + '\n'
          const temp = `${laneFile}.${randomUUID()}.tmp`
          try {
            writeFileSync(temp, content, { flag: 'wx' })
            renameSync(temp, laneFile)
          } finally {
            rmSync(temp, { force: true })
          }
          // The POST response updates the live catalog. data:sync regenerates the derived snapshots.
          return send(200, content, digest(content))
        } catch {
          return error(500, 'file')
        }
      })
    },
    handleHotUpdate({ file }) {
      if (file === laneFile) return []
    },
  }
}
