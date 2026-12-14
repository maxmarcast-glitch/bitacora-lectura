import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'

const g = vi.hoisted(() => Object.fromEntries([
  'misGrupos', 'verGrupo', 'crearGrupo', 'editarGrupo', 'invitarAGrupo', 'responderInvitacion', 'quitarIntegrante', 'salirDeGrupo', 'pasarCoordinacion', 'borrarGrupo',
  'proponerLibro', 'borrarPropuesta', 'votar', 'elegirLibro', 'sumarmeALectura', 'cerrarLectura', 'dejarCierre', 'compartirAporte', 'responderAporte', 'borrarAporte', 'borrarRespuestaAporte',
].map((n) => [n, vi.fn()])))
vi.mock('../src/lib/grupos', async (original) => ({ ...(await original<typeof import('../src/lib/grupos')>()), ...g }))
const d = vi.hoisted(() => ({ listarEjemplares: vi.fn(), listarFrasesDeEjemplar: vi.fn(), actualizarEjemplar: vi.fn() }))
vi.mock('../src/lib/datos', () => d)
const l = vi.hoisted(() => ({ CAMBIO_AMIGOS: 'bitacora:amigos', misLectores: vi.fn() }))
vi.mock('../src/lib/lectores', () => l)
const c = vi.hoisted(() => ({ reportarContenido: vi.fn() }))
vi.mock('../src/lib/charlas', () => c)

import MisGrupos from '../src/componentes/MisGrupos'
import { citar } from '../src/lib/grupos'
import type { Aporte, Grupo as TGrupo, Integrante, Propuesta, Ronda } from '../src/lib/tipos'
import Grupo from '../src/vistas/Grupo'

const p = (id: string, nombre: string) => ({ id, nombre, foto_url: null })
const libro = { id: null, fuente: 'manual' as const, titulo: 'Rayuela', autor: 'Julio Cortázar', paginas: 600, tapa_url: null, sinopsis: null }
const yo: Integrante = { persona: p('u1', 'Ana'), soy_yo: true, coordina: false, estado: 'activo', avance: null, termino: false }
const bea: Integrante = { persona: p('u2', 'Bea'), soy_yo: false, coordina: true, estado: 'activo', avance: 40, termino: false }
const propuesta = (id: string, titulo: string, votos: number, extra: Partial<Propuesta> = {}): Propuesta => ({ id, libro: { ...libro, titulo }, mia: false, persona: p('u2', 'Bea'), motivo: '', votos, mi_voto: false, ...extra })
const aporte = (extra: Partial<Aporte> = {}): Aporte => ({ id: 'a1', tipo: 'frase', texto: 'Andábamos sin buscarnos', comentario: '', pagina: 50, creado: '2026-12-01T10:00:00Z', autor: p('u2', 'Bea'), mio: false, borrable: false, tapado: false, respuestas: [], ...extra })
const ronda = (extra: Partial<Ronda> = {}): Ronda => ({ id: 'r1', estado: 'votacion', elegida: null, terminada: null, libro: null, propuestas: [], mi_lectura: null, tengo: null, aportes: [], cierres: [], ...extra })
const leyendo = (extra: Partial<Ronda> = {}) => ronda({ estado: 'leyendo', libro, mi_lectura: { ejemplar_id: 'e1', pagina_actual: 10, paginas: 300, estado: 'leyendo', inicio: '2026-12-01' }, ...extra })
const grupo = (r: Ronda, extra: Partial<TGrupo> = {}): TGrupo => ({ id: 'g1', nombre: 'Los jueves', descripcion: '', coordino: false, integrantes: [bea, yo], ronda: r, historial: [], ...extra })
const coordino = { coordino: true, integrantes: [{ ...yo, coordina: true }, { ...bea, coordina: false }] }

async function montar(datos: TGrupo, rondaVista: string | null = null) {
  g.verGrupo.mockResolvedValue(datos)
  const vista = render(<Grupo id="g1" ronda={rondaVista} />)
  await screen.findByRole('heading', { name: datos.nombre })
  return vista
}
const boton = (name: string | RegExp) => screen.getByRole('button', { name })
const tocar = (name: string | RegExp) => userEvent.click(boton(name))

beforeEach(() => {
  ;[...Object.values(g), ...Object.values(d), l.misLectores, c.reportarContenido].forEach((f) => f.mockReset())
  d.listarFrasesDeEjemplar.mockResolvedValue([])
  window.location.hash = ''
})

describe('Mis grupos, dentro de Amigos', () => {
  const montarLista = async (datos: unknown) => {
    g.misGrupos.mockResolvedValue(datos)
    const avisar = vi.fn()
    render(<MisGrupos avisar={avisar} />)
    await waitFor(() => expect(g.misGrupos).toHaveBeenCalled())
    return avisar
  }
  const invitacion = { id: 'g2', nombre: 'Policiales', de: p('u2', 'Bea'), integrantes: [p('u2', 'Bea'), p('u3', 'Caro')] }

  it('muestra en qué anda cada grupo; una respuesta lleva al libro donde pasó', async () => {
    await montarLista({ invitaciones: [], grupos: [
      { id: 'g1', nombre: 'Los jueves', etapa: 'leyendo', titulo: 'Rayuela', integrantes: 2, novedad: 'respuesta', ronda: 'r0' },
      { id: 'g3', nombre: 'Otro', etapa: 'votacion', titulo: null, integrantes: 1, novedad: null, ronda: 'r3' },
    ] })
    const a = await screen.findByRole('link', { name: /Los jueves/ })
    expect(a).toHaveAttribute('href', '#grupo?id=g1&libro=r0')
    expect(a).toHaveTextContent('Leyendo Rayuela · 2 personas')
    expect(a).toHaveTextContent('Te respondieron')
    expect(screen.getByRole('link', { name: /Otro/ })).toHaveTextContent('Eligiendo libro · 1 persona')
  })

  it('la invitación dice quiénes están y qué van a ver; aceptar lleva al grupo', async () => {
    await montarLista({ invitaciones: [invitacion], grupos: [] })
    expect(await screen.findByText(/Están: Bea, Caro\. Si aceptás, van a ver tu nombre/)).toBeInTheDocument()
    g.responderInvitacion.mockResolvedValue(true)
    await tocar('Aceptar la invitación a Policiales')
    expect(g.responderInvitacion).toHaveBeenCalledWith('g2', true)
    expect(window.location.hash).toBe('#grupo?id=g2')
  })

  it('rechazar no entra al grupo y deja el foco en el título', async () => {
    const avisar = await montarLista({ invitaciones: [invitacion], grupos: [] })
    await screen.findByText('Policiales')
    g.misGrupos.mockResolvedValue({ invitaciones: [], grupos: [] })
    await tocar('Rechazar la invitación a Policiales')
    expect(g.responderInvitacion).toHaveBeenCalledWith('g2', false)
    expect(avisar).toHaveBeenCalledWith('Rechazaste la invitación a Policiales.')
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Grupos de lectura' })).toHaveFocus())
    expect(window.location.hash).toBe('')
  })

  it('crear pide nombre, explica el tope y lleva al grupo nuevo', async () => {
    await montarLista({ invitaciones: [], grupos: [] })
    await tocar('Crear grupo')
    await tocar('Crear')
    expect(screen.getByRole('alert')).toHaveTextContent('Ponele un nombre')
    expect(g.crearGrupo).not.toHaveBeenCalled()
    await userEvent.type(screen.getByLabelText('Nombre'), ' Los jueves ')
    g.crearGrupo.mockRejectedValueOnce(new Error('limite')).mockResolvedValue('g9')
    await tocar('Crear')
    expect(await screen.findByText(/Ya coordinás 10 grupos/)).toBeInTheDocument()
    await tocar('Crear')
    expect(g.crearGrupo).toHaveBeenLastCalledWith('Los jueves', '')
    await waitFor(() => expect(window.location.hash).toBe('#grupo?id=g9'))
  })
})

describe('Votación', () => {
  it('votar y quitar lo propio; sin coordinar no se puede cerrar', async () => {
    await montar(grupo(ronda({ propuestas: [propuesta('p1', 'Uno', 1), propuesta('p2', 'Dos', 1, { mia: true, mi_voto: true })] })))
    expect(screen.queryByRole('button', { name: 'Cerrar la votación' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Quitar la propuesta Uno' })).toBeNull()
    expect(boton('Quitar la propuesta Dos')).toBeInTheDocument()
    expect(boton('Tu voto: Dos')).toHaveAttribute('aria-pressed', 'true')
    await tocar('Votar por Uno')
    expect(g.votar).toHaveBeenCalledWith('p1')
    expect(g.verGrupo).toHaveBeenCalledTimes(2)
  })

  it('con empate, quien coordina elige entre las más votadas', async () => {
    await montar(grupo(ronda({ propuestas: [propuesta('p1', 'Uno', 2), propuesta('p2', 'Dos', 2), propuesta('p3', 'Tres', 1)] }), coordino))
    await tocar('Cerrar la votación')
    const dlg = screen.getByRole('dialog')
    expect(within(dlg).getAllByRole('radio')).toHaveLength(2)
    await tocar('Empezar a leerlo')
    expect(g.elegirLibro).not.toHaveBeenCalled()
    await userEvent.click(within(dlg).getByLabelText('Dos'))
    await tocar('Empezar a leerlo')
    expect(g.elegirLibro).toHaveBeenCalledWith('p2')
  })

  it('proponer un libro de la biblioteca; si está repetido lo dice y no cierra', async () => {
    d.listarEjemplares.mockResolvedValue([{ id: 'e1', libro_id: 'l1', libro: { titulo: 'Ficciones', autor: 'Borges' } }])
    await montar(grupo(ronda()))
    await tocar('Proponer un libro')
    await userEvent.selectOptions(await screen.findByLabelText('Libro'), 'l1')
    await userEvent.type(screen.getByLabelText('Por qué (opcional)'), 'Cuentos')
    g.proponerLibro.mockRejectedValueOnce(new Error('repetido'))
    await tocar('Proponer')
    expect(await screen.findByText('Ese libro ya está propuesto.')).toBeInTheDocument()
    await tocar('Proponer')
    expect(g.proponerLibro).toHaveBeenLastCalledWith('g1', 'l1', 'Cuentos')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })
})

describe('Lectura', () => {
  it('para sumarse pide las páginas de la edición propia', async () => {
    await montar(grupo(leyendo({ mi_lectura: null })))
    const campo = screen.getByLabelText('Páginas de tu edición')
    expect(campo).toHaveValue(600)
    await userEvent.clear(campo)
    await userEvent.type(campo, '300')
    await tocar('Sumarme a la lectura')
    expect(g.sumarmeALectura).toHaveBeenCalledWith('r1', 300)
    expect(screen.queryByLabelText('Compartir con el grupo')).toBeNull()
  })

  it('si ya tengo el libro con sus páginas, no las pide', async () => {
    await montar(grupo(leyendo({ mi_lectura: null, tengo: { paginas: 250 } })))
    expect(screen.queryByLabelText('Páginas de tu edición')).toBeNull()
    await tocar('Sumarme a la lectura')
    expect(g.sumarmeALectura).toHaveBeenCalledWith('r1', 0)
  })

  it('guarda el avance en la biblioteca y no acepta más páginas que las de la edición', async () => {
    await montar(grupo(leyendo()))
    const campo = screen.getByLabelText('¿Por qué página vas?')
    await userEvent.clear(campo)
    await userEvent.type(campo, '301')
    await userEvent.keyboard('{Enter}')
    expect(d.actualizarEjemplar).not.toHaveBeenCalled()
    await userEvent.clear(campo)
    await userEvent.type(campo, '120')
    await tocar('Guardar')
    expect(d.actualizarEjemplar).toHaveBeenCalledWith('e1', { pagina_actual: 120 })
    await tocar('Lo terminé')
    expect(d.actualizarEjemplar).toHaveBeenLastCalledWith('e1', expect.objectContaining({ estado: 'leido', pagina_actual: 300 }))
  })

  it('terminar es solo de quien coordina, se confirma y lleva al cierre', async () => {
    const { unmount } = await montar(grupo(leyendo()))
    expect(screen.queryByRole('button', { name: 'Terminar la lectura del grupo' })).toBeNull()
    unmount()
    await montar(grupo(leyendo(), coordino))
    await tocar('Terminar la lectura del grupo')
    expect(g.cerrarLectura).not.toHaveBeenCalled()
    await tocar('Terminar')
    expect(g.cerrarLectura).toHaveBeenCalledWith('r1')
    await waitFor(() => expect(window.location.hash).toBe('#grupo?id=g1&libro=r1'))
  })
})

describe('Aportes', () => {
  it('lo que está más adelante aparece tapado hasta tocar «Ver igual»', async () => {
    await montar(grupo(leyendo({ aportes: [aporte({ tapado: true })] })))
    expect(screen.queryByText('Andábamos sin buscarnos')).toBeNull()
    await tocar(/^Ver igual/)
    expect(screen.getByText('Andábamos sin buscarnos')).toBeInTheDocument()
    expect(screen.getByRole('article', { name: 'Frase de Bea' })).toHaveFocus()
  })

  it('trae una frase guardada con su página y la comparte con comentario', async () => {
    d.listarFrasesDeEjemplar.mockResolvedValue([{ id: 'f1', texto: 'Una frase mía', pagina: 33 }])
    await montar(grupo(leyendo()))
    await userEvent.selectOptions(await screen.findByLabelText('Traer una de mis frases'), 'f1')
    expect(screen.getByLabelText('Página de tu edición (opcional)')).toHaveValue(33)
    await userEvent.type(screen.getByLabelText('Tu comentario (opcional)'), 'Me quedó')
    await tocar('Compartir')
    expect(g.compartirAporte).toHaveBeenCalledWith('r1', { tipo: 'frase', texto: 'Una frase mía', comentario: 'Me quedó', pagina: 33 })
    await waitFor(() => expect(screen.getByLabelText(/La frase/)).toHaveValue(''))
  })

  it('si falla no se pierde lo escrito; la página de más se explica', async () => {
    await montar(grupo(leyendo()))
    await tocar('Idea')
    expect(screen.getByText(/ojo con contar partes/)).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Lo que querés decir'), 'Mi idea')
    await userEvent.type(screen.getByLabelText('Página de tu edición (opcional)'), '999')
    g.compartirAporte.mockRejectedValue(new Error('pagina'))
    await tocar('Compartir')
    expect(await screen.findByText(/Tu edición tiene 300 páginas/)).toBeInTheDocument()
    expect(screen.getByLabelText('Lo que querés decir')).toHaveValue('Mi idea')
  })

  it('si el grupo deja de estar disponible, queda a la vista lo que estaba escribiendo', async () => {
    await montar(grupo(leyendo()))
    await userEvent.type(screen.getByLabelText(/La frase/), 'A medio escribir')
    g.verGrupo.mockResolvedValue(null)
    await tocar('Guardar')
    expect(await screen.findByText('Este grupo ya no está disponible.')).toBeInTheDocument()
    expect(screen.getByLabelText('Lo que estabas escribiendo')).toHaveValue('A medio escribir')
  })

  it('responder, borrar y reportar según quién soy', async () => {
    await montar(grupo(leyendo({ aportes: [aporte(), aporte({ id: 'a2', tipo: 'idea', texto: 'Mía', mio: true, borrable: true, autor: p('u1', 'Ana') })] })))
    expect(screen.queryByRole('button', { name: 'Borrar frase de Bea' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Reportar idea de Vos' })).toBeNull()
    await tocar('Responder a frase de Bea')
    await userEvent.type(screen.getByLabelText('Escribí una respuesta'), 'Coincido')
    await tocar('Enviar')
    expect(g.responderAporte).toHaveBeenCalledWith('a1', 'Coincido')
    await tocar('Borrar idea de Vos')
    await tocar('Borrar')
    expect(g.borrarAporte).toHaveBeenCalledWith('a2')
  })

  it('la cita sale con autor, título y página, sin inventar lo que falta', () => {
    expect(citar('Hola', libro, 45)).toBe('«Hola» — Julio Cortázar, Rayuela, pág. 45')
    expect(citar('Hola', { titulo: 'Rayuela', autor: '' }, null)).toBe('«Hola» — Rayuela')
  })
})

describe('Integrantes y cierre', () => {
  it('muestra el avance de cada uno; sin coordinar solo se puede salir', async () => {
    await montar(grupo(leyendo()))
    expect(screen.getByText('Va por el 40%')).toBeInTheDocument()
    expect(screen.getByText('Todavía no te sumaste a la lectura')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Administrar' })).toBeNull()
    await tocar('Salir del grupo')
    await tocar('Salir')
    expect(g.salirDeGrupo).toHaveBeenCalledWith('g1')
    expect(window.location.hash).toBe('#amigos')
  })

  it('invitar ofrece solo amigos que no están', async () => {
    l.misLectores.mockResolvedValue([{ ...p('u2', 'Bea'), relacion: 'amigo' }, { ...p('u3', 'Caro'), relacion: 'amigo' }, { ...p('u4', 'Dani'), relacion: 'enviada' }])
    await montar(grupo(ronda(), coordino))
    await tocar('Invitar amigos')
    expect(await screen.findAllByRole('checkbox')).toHaveLength(1)
    await userEvent.click(screen.getByLabelText('Caro'))
    await tocar('Invitar')
    expect(g.invitarAGrupo).toHaveBeenCalledWith('g1', ['u3'])
  })

  it('quien coordina saca y borra, siempre con confirmación', async () => {
    await montar(grupo(ronda(), coordino))
    await tocar('Administrar')
    await tocar('Sacar a Bea')
    expect(g.quitarIntegrante).not.toHaveBeenCalled()
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sacar' }))
    expect(g.quitarIntegrante).toHaveBeenCalledWith('g1', 'u2')
    await tocar('Borrar grupo')
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Borrar grupo' }))
    expect(g.borrarGrupo).toHaveBeenCalledWith('g1')
    await waitFor(() => expect(window.location.hash).toBe('#amigos'))
  })

  it('un libro terminado: lo que pensó cada uno y lo mío', async () => {
    await montar(grupo(ronda({ estado: 'terminado', libro, terminada: '2026-12-10T10:00:00Z', cierres: [{ persona: p('u2', 'Bea'), mio: false, puntaje: 4, texto: 'Hermoso' }] })), 'r1')
    expect(screen.getByText('Hermoso')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Volver a Los jueves/ })).toHaveAttribute('href', '#grupo?id=g1')
    await tocar('5 estrellas')
    await userEvent.type(screen.getByLabelText('En una línea (opcional)'), 'Largo')
    await tocar('Guardar')
    expect(g.dejarCierre).toHaveBeenCalledWith('r1', 5, 'Largo')
    expect(screen.queryByLabelText('Compartir con el grupo')).toBeNull()
  })
})

describe('Cambios mientras estoy en la pantalla', () => {
  const alVolver = async (datos: TGrupo | null) => {
    g.verGrupo.mockResolvedValue(datos)
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
  }

  it('terminar desde el enlace directo a ese libro también actualiza la pantalla', async () => {
    window.location.hash = '#grupo?id=g1&libro=r1'
    await montar(grupo(leyendo(), coordino), 'r1')
    await tocar('Terminar la lectura del grupo')
    g.verGrupo.mockResolvedValue(grupo(leyendo({ estado: 'terminado' }), coordino))
    await tocar('Terminar')
    expect(await screen.findByText('Leído en el grupo')).toBeInTheDocument()
  })

  it('si terminan la lectura mientras escribo, mi texto y mi comentario siguen a la vista', async () => {
    await montar(grupo(leyendo()))
    await userEvent.type(screen.getByLabelText(/La frase/), 'A medias')
    await userEvent.type(screen.getByLabelText('Tu comentario (opcional)'), 'Y esto')
    await userEvent.type(screen.getByLabelText('Página de tu edición (opcional)'), '7')
    expect(screen.queryByLabelText('Lo que estabas escribiendo')).toBeNull()
    await alVolver(grupo(ronda({ id: 'r2' })))
    expect(await screen.findByLabelText('Lo que estabas escribiendo')).toHaveValue('A medias\n\nY esto')
    await alVolver(grupo(leyendo({ id: 'r2' })))
    expect(await screen.findByLabelText(/La frase/)).toHaveValue('')
  })

  it('si borran lo que estaba respondiendo, mi respuesta sigue a la vista', async () => {
    await montar(grupo(leyendo({ aportes: [aporte()] })))
    await tocar('Responder a frase de Bea')
    await userEvent.type(screen.getByLabelText('Escribí una respuesta'), 'Coincido')
    await alVolver(grupo(leyendo()))
    expect(await screen.findByLabelText('Lo que estabas escribiendo')).toHaveValue('Coincido')
  })

  it('si se quedan sin votos con el cierre abierto, no se rompe', async () => {
    await montar(grupo(ronda({ propuestas: [propuesta('p1', 'Uno', 1)] }), coordino))
    await tocar('Cerrar la votación')
    await alVolver(grupo(ronda({ propuestas: [propuesta('p1', 'Uno', 0)] }), coordino))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByText('Uno')).toBeInTheDocument()
  })

  it('si el empate se deshace con el cierre abierto, vale la que quedó primera', async () => {
    await montar(grupo(ronda({ propuestas: [propuesta('p1', 'Uno', 1), propuesta('p2', 'Dos', 1)] }), coordino))
    await tocar('Cerrar la votación')
    await alVolver(grupo(ronda({ propuestas: [propuesta('p1', 'Uno', 1), propuesta('p2', 'Dos', 2)] }), coordino))
    await screen.findByText(/Gana «Dos»/)
    await tocar('Empezar a leerlo')
    expect(g.elegirLibro).toHaveBeenCalledWith('p2')
  })
})

describe('Detalles al compartir y al avanzar', () => {
  it('una página inválida no se manda como si no tuviera página', async () => {
    await montar(grupo(leyendo()))
    await userEvent.type(screen.getByLabelText(/La frase/), 'Algo')
    await userEvent.type(screen.getByLabelText('Página de tu edición (opcional)'), '0')
    await tocar('Compartir')
    expect(screen.getByRole('alert')).toHaveTextContent('Revisá el número de página.')
    expect(g.compartirAporte).not.toHaveBeenCalled()
  })

  it('una frase de más de 2000 letras se explica y no se manda', async () => {
    d.listarFrasesDeEjemplar.mockResolvedValue([{ id: 'f1', texto: 'a'.repeat(2001), pagina: null }])
    await montar(grupo(leyendo()))
    await userEvent.selectOptions(await screen.findByLabelText('Traer una de mis frases'), 'f1')
    await tocar('Compartir')
    expect(screen.getByRole('alert')).toHaveTextContent('hasta 2000 letras')
    expect(g.compartirAporte).not.toHaveBeenCalled()
  })

  it('traer una frase no pisa lo que ya escribí', async () => {
    d.listarFrasesDeEjemplar.mockResolvedValue([{ id: 'f1', texto: 'Guardada', pagina: null }])
    await montar(grupo(leyendo()))
    await screen.findByLabelText('Traer una de mis frases')
    await userEvent.type(screen.getByLabelText(/La frase/), 'Mía')
    expect(screen.queryByLabelText('Traer una de mis frases')).toBeNull()
  })

  it('retomar un libro desde el grupo pone la fecha de inicio', async () => {
    await montar(grupo(leyendo({ mi_lectura: { ejemplar_id: 'e1', pagina_actual: 0, paginas: 300, estado: 'porleer', inicio: null } })))
    await userEvent.type(screen.getByLabelText('¿Por qué página vas?'), '5')
    await tocar('Guardar')
    expect(d.actualizarEjemplar).toHaveBeenCalledWith('e1', { pagina_actual: 5, estado: 'leyendo', inicio: expect.stringMatching(/^\d{4}-\d\d-\d\d$/) })
  })

  it('llegar a la última página no es haberlo terminado', async () => {
    await montar(grupo(leyendo(), { integrantes: [{ ...bea, avance: 100, termino: false }, { ...yo, avance: 99 }] }))
    expect(screen.getByText('Va por el 100%')).toBeInTheDocument()
    expect(screen.getByText(/De 300 \(99%\)/)).toBeInTheDocument()
  })
})

