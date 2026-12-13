import { imagenConfiable } from './imagenes'
import { cliente } from './cliente'
import type { CandidatoLibro, Ejemplar, Enlace, Frase, Libro, LibroRecomendado, Perfil, Visibilidad } from './tipos'

async function idUsuario(): Promise<string> {
  const { data } = await cliente.auth.getSession()
  const id = data?.user?.id
  if (!id) throw new Error('Sin sesión')
  return id
}

export async function obtenerPerfil(): Promise<Perfil | null> {
  const id = await idUsuario()
  const { data, error } = await cliente.from('perfiles').select('*').eq('id', id).maybeSingle()
  if (error) throw error
  return (data as Perfil | null) ?? null
}

export async function guardarPerfil(p: Partial<Perfil>): Promise<Perfil> {
  const existente = await obtenerPerfil()
  const consulta = existente
    ? cliente.from('perfiles').update(p).eq('id', existente.id)
    : cliente.from('perfiles').insert(p)
  const { data, error } = await consulta.select().single()
  if (error) throw error
  return data as Perfil
}

// ---------- Ejemplares ----------

export class YaEnBiblioteca extends Error {
  ejemplarId: string
  constructor(ejemplarId: string) {
    super('Ya está en la biblioteca')
    this.name = 'YaEnBiblioteca'
    this.ejemplarId = ejemplarId
  }
}

const SELECT_EJEMPLAR = '*, libro:libros(*), notas(texto,vis)'
const COLUMNAS = ['estado', 'formato', 'genero', 'paginas', 'pagina_actual', 'inicio', 'fin', 'motivo', 'puntaje', 'vis', 'vis_manual', 'enlaces', 'creado', 'actualizado'] as const

// La nota vive en su propia tabla; acá se aplana a notas / notas_vis.
// sin_nota: todavía no hay fila, así que notas_vis no es real (la base usaría la del perfil).
function aEjemplar(fila: Record<string, unknown>): Ejemplar {
  const { notas, ...resto } = fila
  const n = (Array.isArray(notas) ? notas[0] : notas) as { texto?: string; vis?: Visibilidad } | null | undefined
  return { ...resto, notas: n?.texto ?? '', notas_vis: n?.vis ?? 'privado', ...(!n && { sin_nota: true }) } as unknown as Ejemplar
}

async function leerEjemplar(id: string): Promise<Ejemplar> {
  const { data, error } = await cliente.from('ejemplares').select(SELECT_EJEMPLAR).eq('id', id).single()
  if (error) throw error
  return aEjemplar(data as Record<string, unknown>)
}

export async function listarEjemplares(): Promise<Ejemplar[]> {
  return ejemplaresDe(await idUsuario())
}

// Los de cualquier persona: la base devuelve solo los que puedo ver.
export async function ejemplaresDe(id: string): Promise<Ejemplar[]> {
  const { data, error } = await cliente.from('ejemplares').select(SELECT_EJEMPLAR).eq('usuario_id', id).order('actualizado', { ascending: false })
  if (error) throw error
  return (data as Record<string, unknown>[]).map(aEjemplar)
}

export async function crearLibroManual(d: { titulo: string; autor: string; paginas?: number | null; tapa_url?: string | null }): Promise<Libro> {
  const { data, error } = await cliente.from('libros')
    .insert({ fuente: 'manual', titulo: d.titulo, autor: d.autor, paginas: d.paginas ?? null, tapa_url: d.tapa_url ?? null })
    .select().single()
  if (error) throw error
  return data as Libro
}

// Borra un libro manual propio (la RLS solo deja borrar esos). Se usa para no dejar
// huérfano el libro recién creado si después falla el alta del ejemplar.
export async function borrarLibroManual(id: string): Promise<void> {
  const { error } = await cliente.from('libros').delete().eq('id', id).eq('fuente', 'manual')
  if (error) throw error
}

// Libro de Google u Open Library: se crea la primera vez y después lo comparten todos.
// El índice único (fuente, fuente_id) hace que dos altas a la vez den 23505; en ese caso se lee el que ganó.
export async function asegurarLibro(c: CandidatoLibro): Promise<Libro> {
  const fila = {
    fuente: c.fuente, fuente_id: c.fuente_id, isbn: c.isbn, titulo: c.titulo, autor: c.autor,
    paginas: c.paginas, tapa_url: c.tapa_url, sinopsis: c.sinopsis,
  }
  const { data, error } = await cliente.from('libros').insert(fila).select().single()
  if (!error) return data as Libro
  if ((error as { code?: string }).code !== '23505') throw error
  const { data: previo, error: e2 } = await cliente.from('libros').select().eq('fuente', c.fuente).eq('fuente_id', c.fuente_id).single()
  if (e2) throw e2
  return previo as Libro
}

async function guardarNota(ejemplarId: string, cambios: Partial<Ejemplar>) {
  const fila: Record<string, unknown> = { ejemplar_id: ejemplarId }
  if (cambios.notas !== undefined) fila.texto = cambios.notas
  if (cambios.notas_vis !== undefined) fila.vis = cambios.notas_vis
  if (Object.keys(fila).length === 1) return
  const { error } = await cliente.from('notas').upsert(fila, { onConflict: 'ejemplar_id' })
  if (error) throw error
}

function soloColumnas(cambios: Partial<Ejemplar>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const k of COLUMNAS) if (cambios[k] !== undefined) out[k] = cambios[k]
  return out
}

export async function agregarEjemplar(libroId: string, datos: Partial<Ejemplar>): Promise<Ejemplar> {
  const fila: Record<string, unknown> = { ...soloColumnas(datos), libro_id: libroId }
  // Sin vis_manual el trigger pisa la vis explícita con la del perfil.
  if (datos.vis !== undefined) fila.vis_manual = true
  const { data, error } = await cliente.from('ejemplares').insert(fila).select('id').single()
  if (error) {
    if ((error as { code?: string }).code === '23505') {
      const usuario = await idUsuario()
      const { data: previo } = await cliente.from('ejemplares').select('id').eq('libro_id', libroId).eq('usuario_id', usuario).maybeSingle()
      if (previo) throw new YaEnBiblioteca((previo as { id: string }).id)
    }
    throw error
  }
  const id = (data as { id: string }).id
  await guardarNota(id, datos)
  return leerEjemplar(id)
}

// notas y notas_vis van a la tabla notas; el resto, a ejemplares.
export async function actualizarEjemplar(id: string, cambios: Partial<Ejemplar>): Promise<Ejemplar> {
  const columnas = soloColumnas(cambios)
  if (Object.keys(columnas).length) {
    const { error } = await cliente.from('ejemplares').update(columnas).eq('id', id)
    if (error) throw error
  }
  await guardarNota(id, cambios)
  return leerEjemplar(id)
}

// Borra el ejemplar (las frases y la nota caen en cascada) y devuelve una función
// que lo vuelve a crear con el mismo id, sus frases y su nota (para "Deshacer").
export async function borrarEjemplar(id: string): Promise<() => Promise<void>> {
  const { data: fila, error: e1 } = await cliente.from('ejemplares').select('*').eq('id', id).single()
  if (e1) throw e1
  const { data: frases, error: e2 } = await cliente.from('frases').select('*').eq('ejemplar_id', id)
  if (e2) throw e2
  const { data: nota, error: e3 } = await cliente.from('notas').select('*').eq('ejemplar_id', id).maybeSingle()
  if (e3) throw e3
  const { error } = await cliente.from('ejemplares').delete().eq('id', id)
  if (error) throw error

  const e = fila as Record<string, unknown>
  const listaFrases = (frases ?? []) as Record<string, unknown>[]
  const n = nota as { texto: string; vis: Visibilidad } | null
  const restaurarHijos = async () => {
    if (listaFrases.length) {
      const { error: ef } = await cliente.from('frases').insert(listaFrases.map((f) => ({
        id: f.id, ejemplar_id: id, texto: f.texto, pagina: f.pagina, nota: f.nota, enlace: f.enlace, vis: f.vis, creada: f.creada,
      })))
      if (ef) throw ef
    }
    if (n) {
      const { error: en } = await cliente.from('notas').upsert({ ejemplar_id: id, texto: n.texto, vis: n.vis }, { onConflict: 'ejemplar_id' })
      if (en) throw en
    }
  }
  return async () => {
    const { error: ei } = await cliente.from('ejemplares').insert({
      id, libro_id: e.libro_id, ...soloColumnas(e as Partial<Ejemplar>), creado: e.creado,
    })
    // Se conserva vis_manual: con false el trigger recalcula la vis automática (la misma de antes).
    if (ei) {
      if ((ei as { code?: string }).code === '23505') throw new YaEnBiblioteca(id)
      throw ei
    }
    try {
      await restaurarHijos()
    } catch (err) {
      // Todo o nada: se quita el ejemplar recién creado para poder reintentar.
      await cliente.from('ejemplares').delete().eq('id', id)
      throw err
    }
  }
}

export async function actualizarLibroManual(id: string, d: { titulo: string; autor: string; paginas?: number | null; tapa_url?: string | null }): Promise<Libro> {
  const { data, error } = await cliente.from('libros')
    .update({ titulo: d.titulo, autor: d.autor, paginas: d.paginas ?? null, ...(d.tapa_url !== undefined && { tapa_url: d.tapa_url }) }).eq('id', id).select().single()
  if (error) throw error
  return data as Libro
}

// Suma a mi biblioteca («Por leer») un libro que vi en la de otra persona. Uno cargado a mano se copia:
// si no, quien lo creó podría seguir cambiándolo.
export async function sumarLibroDeOtro(e: { libro_id: string; paginas: number; libro: Omit<LibroRecomendado, 'id'> }): Promise<void> {
  const { libro } = e
  const datos = { estado: 'porleer' as const, paginas: libro.paginas ?? e.paginas }
  if (libro.fuente !== 'manual') {
    await agregarEjemplar(e.libro_id, datos)
    return
  }
  const clave = (l: Pick<Libro, 'titulo' | 'autor'>) => `${l.titulo.trim()}|${l.autor.trim()}`.toLocaleLowerCase()
  const previo = (await listarEjemplares()).find((x) => clave(x.libro) === clave(libro))
  if (previo) throw new YaEnBiblioteca(previo.id)
  const copia = await crearLibroManual({ titulo: libro.titulo, autor: libro.autor, paginas: libro.paginas, tapa_url: imagenConfiable(libro.tapa_url) })
  try {
    await agregarEjemplar(copia.id, datos)
  } catch (err) {
    try { await borrarLibroManual(copia.id) } catch { /* queda suelto, pero nadie más lo ve */ }
    throw err
  }
}

// ---------- Frases ----------

export type FraseConEjemplar = Frase & { ejemplar: Ejemplar }

export interface DatosFrase {
  ejemplar_id: string
  texto: string
  pagina?: number | null
  nota?: string
  enlace?: Enlace | null
  // Solo si el usuario eligió una: si no, la base aplica la de su perfil.
  vis?: Visibilidad
  // Solo al importar la Bitácora anterior: conserva la fecha original.
  creada?: string
}

export async function listarFrases(): Promise<FraseConEjemplar[]> {
  return frasesDe(await idUsuario())
}

export async function frasesDe(id: string): Promise<FraseConEjemplar[]> {
  const { data, error } = await cliente.from('frases')
    .select('*, ejemplar:ejemplares(*, libro:libros(*), notas(texto,vis))')
    .eq('usuario_id', id).order('creada', { ascending: false })
  if (error) throw error
  return (data as Record<string, unknown>[]).map((f) => ({ ...f, ejemplar: aEjemplar(f.ejemplar as Record<string, unknown>) }) as unknown as FraseConEjemplar)
}

export async function listarFrasesDeEjemplar(ejemplarId: string): Promise<Frase[]> {
  const { data, error } = await cliente.from('frases').select('*').eq('ejemplar_id', ejemplarId).order('creada', { ascending: true })
  if (error) throw error
  return data as Frase[]
}

export async function agregarFrase(d: DatosFrase): Promise<Frase> {
  const { data, error } = await cliente.from('frases').insert(d).select().single()
  if (error) throw error
  return data as Frase
}

export async function actualizarFrase(id: string, cambios: Partial<Pick<Frase, 'texto' | 'pagina' | 'nota' | 'enlace' | 'vis'>>): Promise<Frase> {
  const { data, error } = await cliente.from('frases').update(cambios).eq('id', id).select().single()
  if (error) throw error
  return data as Frase
}

// Borra la frase y devuelve una función que la vuelve a crear igual (mismo id y vis) para "Deshacer".
export async function borrarFrase(id: string): Promise<() => Promise<void>> {
  const { data, error: e1 } = await cliente.from('frases').select('*').eq('id', id).single()
  if (e1) throw e1
  const { error } = await cliente.from('frases').delete().eq('id', id)
  if (error) throw error
  const f = data as Frase
  return async () => {
    const { error: ei } = await cliente.from('frases').insert({
      id: f.id, ejemplar_id: f.ejemplar_id, texto: f.texto, pagina: f.pagina, nota: f.nota, enlace: f.enlace, vis: f.vis, creada: f.creada,
    })
    if (ei) throw ei
  }
}
