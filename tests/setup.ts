import '@testing-library/jest-dom/vitest'
import { vi } from 'vitest'

// Las charlas aparecen dentro de muchas pantallas: por defecto no hay ninguna. Cada prueba que las usa las reemplaza.
vi.mock('../src/lib/charlas', () => ({
  estadoFrases: async () => [], paraVos: async () => ({ suspendida: false, items: [] }), meLlego: vi.fn(), recomendar: vi.fn(), moderar: vi.fn(),
}))
// Lo mismo con los grupos. Las funciones que no hablan con la base quedan como son.
vi.mock('../src/lib/grupos', async (original) => ({
  ...(await original<typeof import('../src/lib/grupos')>()), misGrupos: async () => ({ invitaciones: [], grupos: [] }),
}))
