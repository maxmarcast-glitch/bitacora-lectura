export type Visibilidad = 'privado' | 'amigos' | 'todos';
export type Estado = 'porleer' | 'leyendo' | 'leido' | 'abandonado';
export type Fuente = 'google' | 'openlibrary' | 'manual';
export interface Enlace { url: string; titulo?: string; imagen?: string }
export interface Libro { id: string; fuente: Fuente; fuente_id: string | null; isbn: string | null; titulo: string; autor: string; paginas: number | null; tapa_url: string | null; sinopsis: string | null; creado_por: string | null }
export interface Ejemplar { id: string; usuario_id: string; libro_id: string; libro: Libro; estado: Estado; formato: string; genero: string; paginas: number; pagina_actual: number; inicio: string | null; fin: string | null; motivo: string; puntaje: number; notas: string; notas_vis: Visibilidad; sin_nota?: boolean; vis: Visibilidad; vis_manual: boolean; enlaces: Enlace[]; creado: string; actualizado: string }
export interface Frase { id: string; usuario_id: string; ejemplar_id: string; texto: string; pagina: number | null; nota: string; enlace: Enlace | null; vis: Visibilidad; creada: string }
export interface Perfil { id: string; nombre: string; foto_url: string | null; bio: string; meta_anual: number; vis_defaults: Record<Estado | 'frases' | 'notas', Visibilidad> }
export interface CandidatoLibro { fuente: Exclude<Fuente, 'manual'>; fuente_id: string; isbn: string | null; titulo: string; autor: string; paginas: number | null; tapa_url: string | null; sinopsis: string | null }
export type Relacion = 'ninguna' | 'enviada' | 'recibida' | 'amigo'
export interface Lector { id: string; nombre: string; foto_url: string | null; bio: string; relacion: Relacion; leyendo: string[] }
export type Bloqueado = Pick<Lector, 'id' | 'nombre' | 'foto_url'>
export type MotivoReporte = 'spam' | 'ofensivo' | 'suplantacion' | 'otro'
export type TipoContenido = 'comentario' | 'recomendacion' | 'respuesta' | 'aporte' | 'respuesta_grupo'
export type AccionModerar = 'borrar' | 'suspender' | 'levantar' | 'archivar'
// sigue: el contenido reportado todavía existe (en un reporte sobre una persona, siempre false).
export interface Reporte { id: string; creado: string; motivo: MotivoReporte; texto: string; de_nombre: string; sobre_id: string; sobre_nombre: string; tipo: 'persona' | TipoContenido; contenido: string; sigue: boolean; suspendida: boolean }
export type Persona = Pick<Lector, 'id' | 'nombre' | 'foto_url'>
export interface Mensaje { id: string; autor: Persona; texto: string; creado: string; mio: boolean; borrable: boolean }
// llegaron: cuántas personas tocaron «Me llegó»; null si la frase no es mía.
export interface EstadoFrase { id: string; comentarios: number; me_llego: boolean; llegaron: number | null }
export interface CharlaFrase { id: string; texto: string; pagina: number | null; nota: string; mia: boolean; compartida: boolean; vis: Visibilidad; dueno: Persona; titulo: string; autor: string; me_llego: boolean; llegaron: Persona[] | null; comentarios: Mensaje[] }
export interface LibroRecomendado { id: string | null; fuente: Fuente; titulo: string; autor: string; paginas: number | null; tapa_url: string | null; sinopsis: string | null }
export interface Recomendacion { id: string; mia: boolean; persona: Persona; creada: string; libro: LibroRecomendado; mensaje: string; fragmento: string; pagina: number | null; puede_responder: boolean; respuestas: Mensaje[] }
export interface Novedad { tipo: 'recomendacion' | 'comentario'; id: string; mia: boolean; respuesta: boolean; nuevo: boolean; fecha: string; titulo: string; texto: string; persona: Persona }
export interface ParaVos { suspendida: boolean; items: Novedad[] }

export interface InvitacionGrupo { id: string; nombre: string; de: Persona; integrantes: Persona[] }
// ronda: dónde pasó la novedad (o la ronda actual).
export interface GrupoEnLista { id: string; nombre: string; etapa: 'votacion' | 'leyendo'; titulo: string | null; integrantes: number; novedad: 'respuesta' | 'libro' | 'votacion' | null; ronda: string }
export interface MisGrupos { invitaciones: InvitacionGrupo[]; grupos: GrupoEnLista[] }
// avance: porcentaje, o null si no se sumó a la lectura.
export interface Integrante { persona: Persona; soy_yo: boolean; coordina: boolean; estado: 'activo' | 'invitado'; avance: number | null; termino: boolean }
export interface Propuesta { id: string; libro: LibroRecomendado; mia: boolean; persona: Persona | null; motivo: string; votos: number; mi_voto: boolean }
export type TipoAporte = 'frase' | 'opinion' | 'idea' | 'analisis'
export interface Aporte { id: string; tipo: TipoAporte; texto: string; comentario: string; pagina: number | null; creado: string; autor: Persona; mio: boolean; borrable: boolean; tapado: boolean; respuestas: Mensaje[] }
export interface Ronda {
  id: string; estado: 'votacion' | 'leyendo' | 'terminado'; elegida: string | null; terminada: string | null; libro: LibroRecomendado | null; propuestas: Propuesta[]
  mi_lectura: { ejemplar_id: string; pagina_actual: number; paginas: number; estado: Estado; inicio: string | null } | null
  // El mismo libro en mi biblioteca, si todavía no me sumé.
  tengo: { paginas: number } | null
  aportes: Aporte[]; cierres: { persona: Persona; mio: boolean; puntaje: number; texto: string }[]
}
export interface Grupo { id: string; nombre: string; descripcion: string; coordino: boolean; integrantes: Integrante[]; ronda: Ronda; historial: { id: string; titulo: string; autor: string; tapa_url: string | null; terminada: string }[] }
