import { useState } from 'react'
import { HashRouter, Routes, Route, Navigate, NavLink, Link } from 'react-router-dom'
import { Bug, Settings } from 'lucide-react'
import { configurado } from './comum/supabase'
import { AuthProvider, useAuth } from './comum/auth'
import { BotaoIcone } from './comum/ui'
import Configuracoes, { VERSAO } from './comum/Configuracoes'
import EnviarFeedback from './comum/EnviarFeedback'
import Login from './central/Login'
import PrimeiraSenha from './central/PrimeiraSenha'
import Inicio from './central/Inicio'
import Pessoas from './central/Pessoas'
import Obras from './central/Obras'
import Feedbacks from './central/Feedbacks'

export default function App() {
  if (!configurado) {
    return (
      <div className="centro">
        <div className="cartao">
          <h1>Sistemas da Instalações</h1>
          <p>Falta configurar o Supabase: crie o arquivo <code>.env.local</code> a partir do <code>.env.example</code>.</p>
        </div>
      </div>
    )
  }
  return (
    <AuthProvider>
      <HashRouter>
        <Portao />
      </HashRouter>
      <span className="versao-app" title={`Versão ${VERSAO}`}>v{VERSAO.split(' ')[0]}</span>
    </AuthProvider>
  )
}

const TELAS = [
  { caminho: '/', nome: 'Sistemas', elemento: <Inicio />, ver: () => true },
  { caminho: '/pessoas', nome: 'Pessoas', elemento: <Pessoas />, ver: g => g },
  { caminho: '/obras', nome: 'Obras', elemento: <Obras />, ver: () => true },
  { caminho: '/feedbacks', nome: 'Feedbacks', elemento: <Feedbacks />, ver: () => true },
]

function Portao() {
  const { sessao, pessoa, erro, gestor, sair, recarregar } = useAuth()
  const [janela, setJanela] = useState(null)   // 'config' | 'feedback'
  if (sessao && erro) {
    return (
      <div className="centro">
        <div className="cartao">
          <h2>Não consegui abrir</h2>
          <p>{erro}</p>
          <div className="acoes"><button onClick={recarregar}>Tentar de novo</button><button className="secundario" onClick={sair}>Sair</button></div>
        </div>
      </div>
    )
  }
  if (sessao === undefined || (sessao && !pessoa)) return <div className="centro">Carregando…</div>
  if (!sessao) return <Login />
  if (pessoa.semCadastro || !pessoa.ativo) {
    return (
      <div className="centro">
        <div className="cartao">
          <h2>Acesso não liberado</h2>
          <p>Seu usuário existe, mas não está liberado. Fale com um gestor.</p>
          <button onClick={sair}>Sair</button>
        </div>
      </div>
    )
  }
  if (pessoa.senha_provisoria) return <PrimeiraSenha />
  const telas = TELAS.filter(t => t.ver(gestor))
  return (
    <>
      <header className="topo">
        <Link className="marca" to="/">Sistemas da <b>Instalações</b></Link>
        <nav>{telas.map(t => <NavLink key={t.caminho} to={t.caminho} end={t.caminho === '/'}>{t.nome}</NavLink>)}</nav>
        <span className="quem">
          <span className="quem-nome">{pessoa.nome.split(' ')[0]}</span>
          <BotaoIcone icone={Bug} titulo="Relatar um problema ou mandar uma ideia" aoClicar={() => setJanela('feedback')} tamanho={20} />
          <BotaoIcone icone={Settings} titulo="Configurações" aoClicar={() => setJanela('config')} tamanho={20} />
        </span>
      </header>
      {janela === 'config' && <Configuracoes aoFechar={() => setJanela(null)} />}
      {janela === 'feedback' && <EnviarFeedback aoFechar={() => setJanela(null)} />}
      <main>
        <Routes>
          {telas.map(t => <Route key={t.caminho} path={t.caminho} element={t.elemento} />)}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </>
  )
}
