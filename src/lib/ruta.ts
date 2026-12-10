import { useEffect, useState } from 'react'

export type Vista = 'biblioteca' | 'frases' | 'resumen' | 'perfil' | 'importar'
const VISTAS: Vista[] = ['biblioteca', 'frases', 'resumen', 'perfil', 'importar']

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
  window.history.replaceState(null, '', `#${vista}`)
  window.dispatchEvent(new HashChangeEvent('hashchange'))
}

export const hashAgregar = (vista: 'biblioteca' | 'frases') => `#${vista}?agregar=1`
