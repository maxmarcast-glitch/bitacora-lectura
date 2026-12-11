import { useState, type FormEvent } from 'react'
import { cliente } from '../lib/cliente'
import Recuperar from './Recuperar'

export default function Ingreso() {
  const [creando, setCreando] = useState(false)
  const [nombre, setNombre] = useState('')
  const [mail, setMail] = useState('')
  const [clave, setClave] = useState('')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [recuperando, setRecuperando] = useState(false)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (creando && clave.length < 8) {
      setError('La contraseña tiene que tener al menos 8 caracteres')
      return
    }
    setEnviando(true)
    try {
      const { error: err } = creando
        ? await cliente.auth.signUp.email({ name: nombre.trim(), email: mail.trim(), password: clave })
        : await cliente.auth.signIn.email({ email: mail.trim(), password: clave })
      if (err) setError(creando ? 'No pudimos crear la cuenta. Revisá los datos o probá con otro mail' : 'El mail o la contraseña no coinciden')
    } catch {
      setError('No pudimos conectarnos. Probá de nuevo en un rato')
    } finally {
      setEnviando(false)
    }
  }

  // Redirige a Google; si ni siquiera arranca (red, proveedor apagado) se avisa.
  async function entrarConGoogle() {
    setError('')
    try {
      const r = await cliente.auth.signIn.social({ provider: 'google', callbackURL: window.location.origin })
      if (r?.error) setError('No pudimos conectarnos con Google')
    } catch {
      setError('No pudimos conectarnos con Google')
    }
  }

  function cambiarModo() {
    setCreando(!creando)
    setError('')
  }

  if (recuperando) {
    return (
      <main className="ingreso">
        <h1>Bitácora de lectura</h1>
        <Recuperar mailInicial={mail} onVolver={() => { setRecuperando(false); setError('') }} />
      </main>
    )
  }

  return (
    <main className="ingreso">
      <h1>Bitácora de lectura</h1>
      <form className="dlg panel" onSubmit={enviar} noValidate>
        <h2>{creando ? 'Crear cuenta' : 'Entrá a tu bitácora'}</h2>
        {creando && (
          <label>Nombre
            <input className="field" maxLength={100} value={nombre} onChange={(e) => setNombre(e.target.value)} autoComplete="name" required />
          </label>
        )}
        <label>Mail
          <input className="field" type="email" value={mail} onChange={(e) => setMail(e.target.value)} autoComplete="email" required />
        </label>
        <label>Contraseña
          <input className="field" type="password" value={clave} onChange={(e) => setClave(e.target.value)} autoComplete={creando ? 'new-password' : 'current-password'} minLength={creando ? 8 : undefined} required />
        </label>
        {!creando && (
          <button type="button" className="btn text" onClick={() => { setRecuperando(true); setError('') }}>¿Olvidaste tu contraseña?</button>
        )}
        {error && <p className="err" role="alert">{error}</p>}
        <div className="actions">
          <button type="button" className="btn text" onClick={cambiarModo}>{creando ? 'Ya tengo cuenta' : 'Crear cuenta'}</button>
          <span className="spacer" />
          <button type="submit" className="btn" disabled={enviando}>{enviando ? (creando ? 'Creando tu cuenta…' : 'Entrando…') : (creando ? 'Crear mi cuenta' : 'Entrar')}</button>
        </div>
        {import.meta.env.VITE_GOOGLE_HABILITADO === 'true' && (
          <button type="button" className="btn tonal" onClick={() => void entrarConGoogle()}>
            Entrar con Google
          </button>
        )}
      </form>
    </main>
  )
}
