import { cliente } from './cliente'
import type { Perfil } from './tipos'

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
