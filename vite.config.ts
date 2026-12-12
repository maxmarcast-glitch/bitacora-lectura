import { loadEnv, type Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// En desarrollo (`npm run dev`) sirve /api/subir-foto y /api/vista-previa con el mismo handler que corre en Vercel,
// así no hace falta `vercel dev`. Solo se usa en el servidor de desarrollo; el build no lo incluye.
function apiLocal(): Plugin {
  return {
    name: 'api-local',
    configureServer(server) {
      Object.assign(process.env, { ...loadEnv('development', process.cwd(), ''), ...process.env })
      for (const ruta of ['subir-foto', 'vista-previa', 'auth']) server.middlewares.use(`/api/${ruta}`, async (req, res) => {
        try {
          const chunks: Buffer[] = []
          for await (const c of req) chunks.push(c as Buffer)
          const headers = new Headers()
          for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v)
          const cuerpo = req.method === 'GET' || req.method === 'HEAD' ? undefined : Buffer.concat(chunks)
          const { default: handler } = await server.ssrLoadModule(`/api/${ruta}.ts`)
          const r: Response = await handler.fetch(new Request(`http://localhost${ruta === 'auth' ? req.originalUrl : req.url}`, { method: req.method, headers, body: cuerpo }))
          res.statusCode = r.status
          r.headers.forEach((v, k) => { if (k !== 'set-cookie') res.setHeader(k, v) })
          if (r.headers.getSetCookie().length) res.setHeader('set-cookie', r.headers.getSetCookie())
          res.end(Buffer.from(await r.arrayBuffer()))
        } catch (e) {
          res.statusCode = 500
          res.end(String(e))
        }
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), apiLocal()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./tests/setup.ts'],
    exclude: ['node_modules/**'],
  },
})
