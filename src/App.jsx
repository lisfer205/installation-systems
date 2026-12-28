import { lazy, Suspense } from 'react'
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom'
import { configurado } from './comum/supabase'
import { AuthProvider, useAuth } from './comum/auth'
import { SistemaProvider } from './comum/sistema'
import { VERSAO } from './comum/Configuracoes'
import Topo from './comum/Topo'
import { useTransicao } from './comum/transicao'
import { Baloes, Carregando } from './comum/efeitos'
import Login from './central/Login'
import PrimeiraSenha from './central/PrimeiraSenha'
import Inicio from './central/Inicio'
import Pessoas from './central/Pessoas'
import Permissoes from './central/Permissoes'
import Obras from './central/Obras'
import Feedbacks from './central/Feedbacks'

export default function App() {
  if (!configurado) {
    return (
      <div className="centro">
        <div className="cartao">
          <h1>InstalSystem</h1>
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
      <Baloes />
      <span className="versao-app" title={`Versão ${VERSAO}`}>v{VERSAO.split(' ')[0]}</span>
    </AuthProvider>
  )
}

// Cada sistema é uma pasta, baixada só quando a pessoa abre. O endereço é o id dele em central.sistemas.
const SISTEMAS = {
  atarefando: lazy(() => import('./atarefando')),
  orcai: lazy(() => import('./orcai')),
  bora: lazy(() => import('./bora')),
  mapas: lazy(() => import('./mapas')),
  precos: lazy(() => import('./precos')),
}

// Pessoas, Permissões e Obras abrem pela página inicial; Feedbacks, pelo botão do inseto na barra
const TELAS = [
  { caminho: '/', elemento: <Inicio /> },
  { caminho: '/pessoas', elemento: <Pessoas />, soGestor: true },
  { caminho: '/permissoes', elemento: <Permissoes />, soGestor: true },
  { caminho: '/obras', elemento: <Obras />, soGestor: true },
  { caminho: '/feedbacks', elemento: <Feedbacks /> },
]

function Portao() {
  const { sessao, pessoa, erro, sair, recarregar } = useAuth()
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
  return (
    <Suspense fallback={<main><Carregando /></main>}>
      <Routes>
        {Object.entries(SISTEMAS).map(([id, Sistema]) => (
          <Route key={id} path={`/${id}/*`} element={<SistemaProvider key={id} id={id}><Sistema /></SistemaProvider>} />
        ))}
        <Route path="*" element={<Central />} />
      </Routes>
    </Suspense>
  )
}

function Central() {
  const { gestor } = useAuth()
  const corpo = useTransicao()
  const telas = TELAS.filter(t => gestor || !t.soGestor)
  return (
    <>
      <Topo marca={<>Instal<b>System</b></>} />
      <div ref={corpo}><main>
        <Routes>
          {telas.map(t => <Route key={t.caminho} path={t.caminho} element={t.elemento} />)}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main></div>
    </>
  )
}
