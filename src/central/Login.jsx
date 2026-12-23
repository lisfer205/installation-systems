import { useState } from 'react'
import { LoaderCircle } from 'lucide-react'
import { supabase, emailDoLogin, msgErro } from '../comum/supabase'
import { BotaoTema } from '../comum/tema'
import './visual-inicio.css'

export default function Login() {
  const [login, setLogin] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function entrar(e) {
    e.preventDefault()
    setErro(''); setEnviando(true)
    const { error } = await supabase.auth.signInWithPassword({ email: emailDoLogin(login), password: senha })
    setEnviando(false)
    if (error) setErro(msgErro(error))
  }

  return (
    <div className="centro entrada">
      <div className="login-tema"><BotaoTema /></div>
      <form className="cartao login" onSubmit={entrar}>
        <div className="entrada-faixa">
          <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width="64" height="64" />
          <h1>Sistemas da <b>Instalações</b></h1>
        </div>
        <div className="entrada-corpo">
          <label>Usuário
            <input value={login} onChange={e => setLogin(e.target.value)} autoCapitalize="none" autoComplete="username" required />
          </label>
          <label>Senha
            <input type="password" value={senha} onChange={e => setSenha(e.target.value)} autoComplete="current-password" required />
          </label>
          {erro && <p className="erro" role="alert">{erro}</p>}
          <button className="entrar" disabled={enviando}>{enviando && <LoaderCircle className="girando" size={18} aria-hidden="true" />}{enviando ? 'Entrando…' : 'Entrar'}</button>
          <p className="sutil pequeno">Fica conectado neste aparelho até você sair. Esqueceu a senha? Peça uma provisória a um gestor.</p>
        </div>
      </form>
    </div>
  )
}
