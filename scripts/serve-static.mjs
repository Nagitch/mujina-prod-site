import fs from 'node:fs/promises'
import http from 'node:http'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'

const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.xml': 'application/xml', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2', '.txt': 'text/plain', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon' }

// Serve the actual adapter-static output, rather than the Vite development server.
export function serveStatic({ root, port = 0 }) {
  const server = http.createServer(async (req, res) => {
    try {
      const base = path.resolve(typeof root === 'function' ? root() : root)
      const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
      const target = path.resolve(base, `.${pathname}`)
      if (target !== base && !target.startsWith(`${base}${path.sep}`)) {
        res.writeHead(403).end()
        return
      }
      if (!['GET', 'HEAD'].includes(req.method)) {
        res.writeHead(405).end()
        return
      }
      let file = target
      if ((await fs.stat(file)).isDirectory()) {
        if (!pathname.endsWith('/')) {
          res.writeHead(308, { Location: `${pathname}/` }).end()
          return
        }
        file = path.join(file, 'index.html')
      }
      const body = await fs.readFile(file)
      res.writeHead(200, { 'Content-Type': mime[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' })
      res.end(req.method === 'HEAD' ? undefined : body)
    }
    catch {
      res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found')
    }
  })
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => resolve(server))
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await serveStatic({ root: process.argv[2] ?? 'build', port: Number(process.argv[3] ?? 4173) })
