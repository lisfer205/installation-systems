import { useState } from 'react'
import { LogOut, RefreshCw } from 'lucide-react'
import { useAuth } from './auth'
import { EscolhaTema } from './tema'
import { Janela } from './ui'
import FormSenha from './FormSenha'
import '../central/visual-adm.css'

export const VERSAO = __VERSAO__

// Procura uma versão nova do app publicada; se houver, troca e recarrega
export async function buscarAtualizacao() {
  const r = await fetch(`${import.meta.env.BASE_URL}versao.json?${Date.now()}`, { cache: 'no-store' }).catch(() => null)
  const publicada = r?.ok ? (await r.json()).versao : null
  if (publicada && publicada === VERSAO) return false
  const reg = await navigator.serviceWorker?.getRegistration()
  if (reg) {
    await reg.update().catch(() => {})
    await new Promise(ok => {
      navigator.serviceWorker.addEventListener('controllerchange', ok, { once: true })
      setTimeout(ok, 4000)
    })
  }
  location.reload()
  return true
}

// Círculo com as iniciais do primeiro e do último nome
export function Avatar({ nome }) {
  const partes = nome.trim().split(/\s+/)
  return <span className="avatar-adm" aria-hidden="true">{(partes[0][0] ?? '') + (partes.length > 1 ? partes.at(-1)[0] : '')}</span>
}

// children = opções do sistema aberto
export default function Configuracoes({ aoFechar, children }) {
  const { pessoa, gestor, sair } = useAuth()
  const [trocando, setTrocando] = useState(false)
  const [msg, setMsg] = useState('')
  const [buscando, setBuscando] = useState(false)

  async function atualizar() {
    setBuscando(true); setMsg('')
    const trocou = await buscarAtualizacao()
    setBuscando(false)
    if (!trocou) setMsg('Você já está na versão mais recente.')
  }

  return (
    <Janela titulo="Configurações" aoFechar={aoFechar}>
      <div className="janela-adm">
      <section className="cfg">
        <div className="cfg-quem">
          <Avatar nome={pessoa.nome} />
          <div>
          <b>{pessoa.nome}</b>
          <span className="sutil">{pessoa.login}{gestor && ' · Gestor da Central'}</span>
          </div>
        </div>
      </section>

      <section className="cfg">
        <h4>Tema</h4>
        <EscolhaTema />
      </section>

      {children}

      <section className="cfg">
        <h4>Minha senha</h4>
        {!trocando ? <button type="button" className="secundario" onClick={() => setTrocando(true)}>Trocar minha senha</button>
          : <FormSenha aoCancelar={() => setTrocando(false)} aoSalvar={() => { setTrocando(false); setMsg('Senha alterada. Use a nova no próximo login.') }} />}
      </section>

      {msg && <p className="ok">{msg}</p>}

      <section className="cfg cfg-versao">
        <span className="sutil pequeno">Versão {VERSAO}</span>
        <button type="button" className="secundario" onClick={atualizar} disabled={buscando}>
          <RefreshCw size={16} className={buscando ? 'girando' : ''} /> {buscando ? 'Buscando…' : 'Buscar atualização'}
        </button>
      </section>

      <button type="button" className="sair" onClick={sair}><LogOut size={18} /> Sair</button>
      </div>
    </Janela>
  )
}
