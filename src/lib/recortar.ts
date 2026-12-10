// Corta un texto a `max` unidades sin partir un par sustituto (emoji): la base
// cuenta caracteres y un sustituto suelto rompería el JSON del pedido.
export function recortar(s: string, max: number): string {
  if (s.length <= max) return s
  const corte = s.slice(0, max)
  const ultimo = corte.charCodeAt(corte.length - 1)
  return ultimo >= 0xd800 && ultimo <= 0xdbff ? corte.slice(0, -1) : corte
}

// Topes de la base (db/migrations/003_endurecer.sql y 004_ajustes.sql).
export const TOPES = {
  titulo: 500, autor: 500, sinopsis: 10000,
  motivo: 2000, genero: 200, formato: 200, notas: 20000,
  fraseTexto: 5000, fraseNota: 5000,
} as const
