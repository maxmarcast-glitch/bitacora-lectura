// Comentarios y "Me llegó" en frases, recomendaciones y moderación. Todo pasa por funciones de la base.
import { cambiar, llamar } from './rpc'
import type { AccionModerar, CharlaFrase, EstadoFrase, MotivoReporte, ParaVos, Recomendacion, TipoContenido } from './tipos'

export const estadoFrases = async (ids: string[]): Promise<EstadoFrase[]> => (ids.length ? llamar<EstadoFrase[]>('estado_frases', { ids }) : [])

// null: no existe o no la puedo ver. Abrirla la marca como leída.
export const verCharla = (frase: string) => cambiar<CharlaFrase | null>('ver_charla', { frase })
export const comentar = (frase: string, texto: string) => llamar<string>('comentar', { frase, texto })
export const borrarComentario = (comentario: string) => llamar<boolean>('borrar_comentario', { comentario })
export const meLlego = (frase: string, si: boolean) => llamar<boolean>('me_llego', { frase, si })

export interface DatosRecomendar { libro: string; personas: string[]; mensaje: string; fragmento: string; pagina: number | null }
export const recomendar = (d: DatosRecomendar) => llamar<number>('recomendar', { ...d })
export const verRecomendacion = (recomendacion: string) => cambiar<Recomendacion | null>('ver_recomendacion', { recomendacion })
export const responderRecomendacion = (recomendacion: string, texto: string) => llamar<string>('responder_recomendacion', { recomendacion, texto })
export const borrarRespuesta = (respuesta: string) => llamar<boolean>('borrar_respuesta', { respuesta })
export const borrarRecomendacion = (recomendacion: string) => llamar<boolean>('borrar_recomendacion', { recomendacion })

export const paraVos = () => llamar<ParaVos>('para_vos')

export const reportarContenido = (tipo: TipoContenido, ref: string, motivo: MotivoReporte, texto: string) => llamar<void>('reportar_contenido', { tipo, ref, motivo, texto })
export const moderar = (reporte: string, accion: AccionModerar) => llamar<void>('moderar', { reporte, accion })
