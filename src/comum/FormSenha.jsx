import { useState } from 'react'
import { supabase, msgErro, senhaFraca } from './supabase'

export default function FormSenha({ aoSalvar, aoCancelar, textoCancelar = 'Cancelar' }) {
  const [nova, setNova] = useState('')
  const [repetir, setRepetir] = useState('')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)

  async function salvar(e) {
    e.preventDefault()
    const fraca = senhaFraca(nova)
    if (fraca) return setErro(fraca)
    if (nova !== repetir) return setErro('As duas senhas não conferem.')
    setErro(''); setSalvando(true)
    const { error } = await supabase.rpc('trocar_minha_senha', { p_nova: nova })
    setSalvando(false)
    error ? setErro(msgErro(error)) : aoSalvar()
  }
  return (
    <form onSubmit={salvar}>
      <label>Nova senha (6 ou mais, com letra e número)
        <input type="password" autoComplete="new-password" value={nova} onChange={e => setNova(e.target.value)} autoFocus required />
      </label>
      <label>Repita a nova senha
        <input type="password" autoComplete="new-password" value={repetir} onChange={e => setRepetir(e.target.value)} required />
      </label>
      {erro && <p className="erro">{erro}</p>}
      <div className="acoes">
        <button disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar senha'}</button>
        <button type="button" className="secundario" onClick={aoCancelar}>{textoCancelar}</button>
      </div>
    </form>
  )
}
