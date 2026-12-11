import { useState, type FormEvent } from 'react'
import { cliente } from '../lib/cliente'

// Recuperar la contraseña con un código de 6 números que Neon Auth manda por mail.
// Se usa el código (no un link) porque la app navega con # y no tiene página de reset.
export default function Recuperar({ mailInicial, onVolver }: { mailInicial: string; onVolver: () => void }) {
  const [mail, setMail] = useState(mailInicial)
  const [codigoPedido, setCodigoPedido] = useState(false)
  const [codigo, setCodigo] = useState('')
  const [clave, setClave] = useState('')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function pedirCodigo() {
    setError('')
    const email = mail.trim()
    if (!email) {
      setError('Escribí tu mail')
      return
    }
    setEnviando(true)
    try {
      const { error: err } = await cliente.auth.forgetPassword.emailOtp({ email })
      if (err) setError('No pudimos mandar el código. Probá de nuevo en un rato')
      else setCodigoPedido(true)
    } catch {
      setError('No pudimos conectarnos. Probá de nuevo en un rato')
    } finally {
      setEnviando(false)
    }
  }

  async function cambiar(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (clave.length < 8) {
      setError('La contraseña tiene que tener al menos 8 caracteres')
      return
    }
    const email = mail.trim()
    setEnviando(true)
    try {
      const { error: err } = await cliente.auth.emailOtp.resetPassword({ email, otp: codigo.trim(), password: clave })
      if (err) {
        setError('El código no sirve o venció. Pedí otro')
        return
      }
      const { error: errEntrar } = await cliente.auth.signIn.email({ email, password: clave })
      if (errEntrar) {
        setError('Cambiamos tu contraseña, pero no pudimos hacerte entrar. Probá entrar con la nueva')
      }
    } catch {
      setError('No pudimos conectarnos. Probá de nuevo en un rato')
    } finally {
      setEnviando(false)
    }
  }

  function enviarForm(e: FormEvent) {
    if (codigoPedido) return cambiar(e)
    e.preventDefault()
    return pedirCodigo()
  }

  return (
    <form className="dlg panel" onSubmit={(e) => void enviarForm(e)} noValidate>
      <h2>Recuperar tu contraseña</h2>
      <label>Mail
        <input className="field" type="email" value={mail} onChange={(e) => setMail(e.target.value)} autoComplete="email" readOnly={codigoPedido} required />
      </label>
      {codigoPedido && (
        <>
          <p>Si hay una cuenta con ese mail, te mandamos un código. Fijate también en correo no deseado.</p>
          <label>Código
            <input className="field" inputMode="numeric" autoComplete="one-time-code" maxLength={12} value={codigo} onChange={(e) => setCodigo(e.target.value)} required />
          </label>
          <label>Contraseña nueva
            <input className="field" type="password" value={clave} onChange={(e) => setClave(e.target.value)} autoComplete="new-password" minLength={8} required />
          </label>
        </>
      )}
      {error && <p className="err" role="alert">{error}</p>}
      <div className="actions">
        <button type="button" className="btn text" onClick={onVolver}>Volver a entrar</button>
        <span className="spacer" />
        {codigoPedido && (
          <button type="button" className="btn text" disabled={enviando} onClick={() => void pedirCodigo()}>Mandame otro código</button>
        )}
        <button type="submit" className="btn" disabled={enviando}>{codigoPedido ? 'Cambiar contraseña' : 'Mandame un código'}</button>
      </div>
    </form>
  )
}
