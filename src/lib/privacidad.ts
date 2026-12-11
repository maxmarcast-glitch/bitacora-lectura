import type { Perfil } from './tipos'

type VisDefaults = Perfil['vis_defaults']

export const VIS_INICIAL: VisDefaults = { porleer: 'privado', leyendo: 'amigos', leido: 'amigos', abandonado: 'privado', frases: 'privado', notas: 'privado' }

export const ETIQUETAS_VIS: [keyof VisDefaults, string][] = [
  ['porleer', 'Por leer'], ['leyendo', 'Leyendo'], ['leido', 'Leído'],
  ['abandonado', 'Abandonado'], ['frases', 'Frases'], ['notas', 'Notas'],
]
