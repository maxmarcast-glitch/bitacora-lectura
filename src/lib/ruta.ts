import { useEffect, useState } from 'react'

export type Vista = 'biblioteca' | 'frases' | 'amigos' | 'lector' | 'frase' | 'recomendacion' | 'grupo' | 'resumen' | 'perfil' | 'configuracion' | 'importar'
const VISTAS: Vista[] = ['biblioteca', 'frases', 'amigos', 'lector', 'frase', 'recomendacion', 'grupo', 'resumen', 'perfil', 'configuracion', 'importar']

export interface Ruta { vista: Vista; params: URLSearchParams }

// '#frases?agregar=1' -> { vista: 'frases', params: agregar=1 }. Lo desconocido cae en Biblioteca.
export function parsearRuta(hash: string): Ruta {
  const [nombre, query = ''] = hash.replace(/^#/, '').split('?')
  return { vista: (VISTAS as string[]).includes(nombre) ? (nombre as Vista) : 'biblioteca', params: new URLSearchParams(query) }
}

export function useRuta(): Ruta {
  const [hash, setHash] = useState(window.location.hash)
  useEffect(() => {
    const alCambiar = () => setHash(window.location.hash)
    window.addEventListener('hashchange', alCambiar)
    alCambiar()
    return () => window.removeEventListener('hashchange', alCambiar)
  }, [])
  return parsearRuta(hash)
}

// Una vista que ya atendió un pedido de la URL (?agregar, ?libro) lo borra sin sumar entradas al historial.
export function consumirParams(vista: Vista) {
  redirigir(`#${vista}`)
}

// Cambia el hash sin sumar una entrada al historial (Atrás no debe volver a un pedido ya atendido).
export function redirigir(hash: string) {
  window.history.replaceState(null, '', hash)
  window.dispatchEvent(new HashChangeEvent('hashchange'))
}

export const hashAgregar = (vista: 'biblioteca' | 'frases') => `#${vista}?agregar=1`
export const hashFrase = (id: string) => `#frase?id=${encodeURIComponent(id)}`
export const hashRecomendacion = (id: string) => `#recomendacion?id=${encodeURIComponent(id)}`
export const hashLector = (id: string) => `#lector?id=${encodeURIComponent(id)}`
// Con `ronda`, un libro ya leído en el grupo.
export const hashGrupo = (id: string, ronda?: string) => `#grupo?id=${encodeURIComponent(id)}${ronda ? `&libro=${encodeURIComponent(ronda)}` : ''}`
