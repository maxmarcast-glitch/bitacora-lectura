// Grupos de lectura. Todo pasa por funciones de la base, que comprueban en cada llamada si soy parte del grupo.
import { hoy } from './bitacora'
import { cambiar, llamar, motivoError } from './rpc'
import type { Grupo, MisGrupos, TipoAporte } from './tipos'

export const misGrupos = () => llamar<MisGrupos>('mis_grupos')
// Con ronda null, la actual. null: no existe o no soy parte. Verlo marca las novedades como leídas.
export const verGrupo = (grupo: string, ronda: string | null) => cambiar<Grupo | null>('ver_grupo', { grupo, ronda })

export const crearGrupo = (nombre: string, descripcion: string) => llamar<string>('crear_grupo', { nombre, descripcion })
export const editarGrupo = (grupo: string, nombre: string, descripcion: string) => llamar<void>('editar_grupo', { grupo, nombre, descripcion })
export const invitarAGrupo = (grupo: string, personas: string[]) => llamar<number>('invitar_a_grupo', { grupo, personas })
export const responderInvitacion = (grupo: string, aceptar: boolean) => cambiar<boolean>('responder_invitacion', { grupo, aceptar })
export const quitarIntegrante = (grupo: string, persona: string) => llamar<void>('quitar_integrante', { grupo, persona })
export const salirDeGrupo = (grupo: string) => cambiar<void>('salir_de_grupo', { grupo })
export const pasarCoordinacion = (grupo: string, persona: string) => llamar<void>('pasar_coordinacion', { grupo, persona })
export const borrarGrupo = (grupo: string) => cambiar<void>('borrar_grupo', { grupo })

export const proponerLibro = (grupo: string, libro: string, motivo: string) => llamar<string>('proponer_libro', { grupo, libro, motivo })
export const borrarPropuesta = (propuesta: string) => llamar<boolean>('borrar_propuesta', { propuesta })
export const votar = (propuesta: string) => llamar<void>('votar', { propuesta })
export const elegirLibro = (propuesta: string) => llamar<void>('elegir_libro', { propuesta })

export const sumarmeALectura = (ronda: string, paginas: number) => llamar<string>('sumarme_a_lectura', { ronda, paginas, dia: hoy() })
export const cerrarLectura = (ronda: string) => llamar<void>('cerrar_lectura', { ronda })
export const dejarCierre = (ronda: string, puntaje: number, texto: string) => llamar<void>('dejar_cierre', { ronda, puntaje, texto })

export interface DatosAporte { tipo: TipoAporte; texto: string; comentario: string; pagina: number | null }
export const compartirAporte = (ronda: string, d: DatosAporte) => llamar<string>('compartir_aporte', { ronda, ...d })
export const responderAporte = (aporte: string, texto: string) => llamar<string>('responder_aporte', { aporte, texto })
export const borrarAporte = (aporte: string) => llamar<boolean>('borrar_aporte', { aporte })
export const borrarRespuestaAporte = (respuesta: string) => llamar<boolean>('borrar_respuesta_aporte', { respuesta })

// «Texto» — Autor, Título, pág. 45
export function citar(texto: string, libro: { titulo: string; autor: string }, pagina: number | null): string {
  return `«${texto}» — ${[libro.autor, libro.titulo, pagina ? `pág. ${pagina}` : ''].filter(Boolean).join(', ')}`
}

const MENSAJES: Record<string, string> = {
  no_disponible: 'Ya no se puede: algo cambió en el grupo.',
  cambio: 'La votación cambió mientras tanto. Fijate cómo quedó.',
  repetido: 'Ese libro ya está propuesto.',
  lleno: 'El grupo puede tener hasta 30 personas.',
}
// Qué decir cuando falla una acción del grupo. `limite` depende de la acción.
export function mensajeError(e: unknown, limite = 'Escribiste mucho en poco tiempo. Esperá un rato.'): string {
  const m = motivoError(e)
  return m === 'limite' ? limite : MENSAJES[m] ?? 'No se pudo. Probá de nuevo.'
}
