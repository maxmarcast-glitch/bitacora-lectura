import { vi } from 'vitest'
vi.unmock('../src/lib/charlas')
const rpcs: [string, unknown][] = []
let respuesta: { data?: unknown; error?: unknown } = { data: null }
vi.mock('../src/lib/cliente', () => ({ cliente: { rpc: async (fn: string, args?: unknown) => { rpcs.push([fn, args]); return respuesta } } }))
import * as C from '../src/lib/charlas'
import { CAMBIO_AMIGOS } from '../src/lib/rpc'
import { imagenConfiable } from '../src/lib/imagenes'

beforeEach(() => { rpcs.length = 0; respuesta = { data: null } })

describe('charlas', () => {
  it('cada función llama a la suya', async () => {
    await C.verCharla('f'); await C.comentar('f', 'hola'); await C.borrarComentario('c'); await C.meLlego('f', true)
    await C.recomendar({ libro: 'l', personas: ['u2'], mensaje: 'm', fragmento: '', pagina: null })
    await C.verRecomendacion('r'); await C.responderRecomendacion('r', 't'); await C.borrarRespuesta('x'); await C.borrarRecomendacion('r')
    await C.paraVos(); await C.reportarContenido('comentario', 'c', 'spam', ''); await C.moderar('p', 'borrar')
    expect(rpcs).toEqual([
      ['ver_charla', { frase: 'f' }], ['comentar', { frase: 'f', texto: 'hola' }], ['borrar_comentario', { comentario: 'c' }], ['me_llego', { frase: 'f', si: true }],
      ['recomendar', { libro: 'l', personas: ['u2'], mensaje: 'm', fragmento: '', pagina: null }],
      ['ver_recomendacion', { recomendacion: 'r' }], ['responder_recomendacion', { recomendacion: 'r', texto: 't' }], ['borrar_respuesta', { respuesta: 'x' }],
      ['borrar_recomendacion', { recomendacion: 'r' }], ['para_vos', undefined],
      ['reportar_contenido', { tipo: 'comentario', ref: 'c', motivo: 'spam', texto: '' }], ['moderar', { reporte: 'p', accion: 'borrar' }],
    ])
  })

  it('estadoFrases sin frases no consulta; leer una charla avisa a la barra', async () => {
    expect(await C.estadoFrases([])).toEqual([])
    expect(rpcs).toEqual([])
    const oir = vi.fn()
    window.addEventListener(CAMBIO_AMIGOS, oir)
    await C.verCharla('f'); await C.verRecomendacion('r')
    window.removeEventListener(CAMBIO_AMIGOS, oir)
    expect(oir).toHaveBeenCalledTimes(2)
  })

  it('un error de la base se lanza', async () => {
    respuesta = { error: { message: 'limite' } }
    await expect(C.comentar('f', 'x')).rejects.toEqual({ message: 'limite' })
  })
})

describe('imagenConfiable', () => {
  it('deja pasar el storage de la app y los catálogos, nada más', () => {
    const si = ['https://br-patient-glitter-be7wezpl.storage.c-9.us-east-2.aws.neon.tech/fotos/u/perfil/a.webp', 'https://covers.openlibrary.org/b/id/1-M.jpg', 'https://books.google.com/x']
    for (const u of si) expect(imagenConfiable(u), u).toBe(u)
    for (const u of ['https://espia.test/a.jpg', 'http://covers.openlibrary.org/x', 'https://covers.openlibrary.org@espia.test/x', 'https://covers.openlibrary.org.espia.test/x', 'https://covers.openlibrary.org:8443/x', 'no es url', '', null]) expect(imagenConfiable(u), String(u)).toBeNull()
  })
})
