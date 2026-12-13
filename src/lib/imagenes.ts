// De dónde se cargan fotos y tapas. Una imagen de otro sitio le diría a ese sitio tu dirección de internet.
const SITIOS = [
  'br-patient-glitter-be7wezpl.storage.c-9.us-east-2.aws.neon.tech', // fotos subidas a la app (producción)
  'br-twilight-paper-befwx4c9.storage.c-9.us-east-2.aws.neon.tech', // fotos subidas a la app (desarrollo)
  'books.google.com', 'books.googleusercontent.com', 'covers.openlibrary.org',
]

export function imagenConfiable(url: string | null | undefined): string | null {
  if (!url) return null
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && !u.port && SITIOS.includes(u.hostname) ? url : null
  } catch {
    return null
  }
}
