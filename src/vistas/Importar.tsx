import { useState } from 'react'
import { ExportInvalido, importar, parsearExport, resumenTexto, type ResultadoImportacion } from '../lib/importar'

export default function Importar() {
  const [texto, setTexto] = useState('')
  const [error, setError] = useState('')
  const [avance, setAvance] = useState<[number, number] | null>(null)
  const [resultado, setResultado] = useState<ResultadoImportacion | null>(null)
  const ocupado = avance !== null

  async function enviar() {
    setError('')
    setResultado(null)
    let exp
    try {
      exp = parsearExport(texto)
    } catch (e) {
      setError(e instanceof ExportInvalido ? e.message : 'No pudimos leer ese texto. Probá de nuevo')
      return
    }
    setAvance([0, exp.libros.length])
    try {
      setResultado(await importar(exp, (n, total) => setAvance([n, total])))
    } catch {
      setError('No pudimos importar. Probá de nuevo: lo que ya entró se saltea.')
    } finally {
      setAvance(null)
    }
  }

  return (
    <section className="dlg panel">
      <h2>Traer mi Bitácora anterior</h2>
      <p className="small" style={{ margin: 0 }}>
        En la Bitácora anterior, entrá a Resumen, tocá «Exportar mi Bitácora», copiá el texto y pegalo acá. Todo entra como privado.
      </p>
      <label>Texto exportado
        <textarea className="field" rows={8} value={texto} disabled={ocupado} onChange={(e) => setTexto(e.target.value)} style={{ fontFamily: 'monospace', fontSize: '.8rem' }} />
      </label>
      <div className="actions">
        <button type="button" className="btn" disabled={ocupado || !texto.trim()} onClick={enviar}>Importar</button>
      </div>
      {avance && <p role="status">Importando {avance[0]} de {avance[1]}…</p>}
      {error && <p className="err" role="alert">{error}</p>}
      {resultado && (
        <div role="status">
          <p>{resumenTexto(resultado)}</p>
          {resultado.saltados.length > 0 && (
            <>
              <p className="small">Ya estaban en tu biblioteca:</p>
              <ul>{resultado.saltados.map((t, i) => <li key={i}>{t}</li>)}</ul>
            </>
          )}
          {!resultado.metaGuardada && <p className="err">No pudimos guardar tu meta anual. Cargala en Resumen.</p>}
          {resultado.conError.length > 0 && (
            <>
              <p className="err">No se pudo importar:</p>
              <ul>{resultado.conError.map((t, i) => <li key={i}>{t}</li>)}</ul>
              <p className="small">Si volvés a importar, lo que ya entró se saltea.</p>
            </>
          )}
        </div>
      )}
    </section>
  )
}
