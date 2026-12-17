import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { X } from 'lucide-react'
import Topo from '../comum/Topo'
import { BotaoIcone } from '../comum/ui'
import { useSistema } from '../comum/sistema'
import { DadosProvider, useBora } from './lib/dados'
import Minhas from './pages/Minhas'
import Todas from './pages/Todas'
import Nova from './pages/Nova'
import Sugerir from './pages/Sugerir'
import Sugestoes from './pages/Sugestoes'
import Mapas from './pages/Mapas'
import Painel from './pages/Painel'
import Faxina from './pages/Faxina'
import './estilo.css'

const Anotacoes = lazy(() => import('./pages/Anotacoes'))
const Configuracoes = lazy(() => import('./pages/Configuracoes'))

// permissões: basta uma. contador: número ao lado do nome.
const TELAS = [
  { id: 'minhas', nome: 'Minhas demandas', permissoes: ['tela_minhas'], Tela: Minhas },
  { id: 'sugerir', nome: 'Sugerir demanda', permissoes: ['sugerir_criacao', 'sugerir_edicao_proprias', 'sugerir_edicao_outras'], Tela: Sugerir, contador: (s, u) => s.autor === u.id && s.situacao === 'Reprovada' },
  { id: 'anotacoes', nome: 'Minhas anotações', permissoes: ['tela_anotacoes'], Tela: Anotacoes },
  { id: 'painel', nome: 'Painel', permissoes: ['tela_painel'], Tela: Painel },
  { id: 'todas', nome: 'Todas as demandas', permissoes: ['tela_todas'], Tela: Todas },
  { id: 'mapas', nome: 'Mapas', permissoes: ['tela_mapas'], Tela: Mapas },
  { id: 'nova', nome: 'Nova demanda', permissoes: ['criar', 'criar_grupo'], Tela: Nova },
  { id: 'sugestoes', nome: 'Sugestões', permissoes: ['aprovar_sugestoes', 'aprovar_sugestoes_grupo'], Tela: Sugestoes, contador: s => s.decide && s.situacao === 'Pendente' },
  { id: 'faxina', nome: 'Faxina', permissoes: ['tela_faxina'], Tela: Faxina },
  { id: 'configuracoes', nome: 'Configurações', permissoes: ['config_listas', 'config_campos', 'config_parametros', 'gerenciar_permissoes'], Tela: Configuracoes },
]

export default function Bora() {
  return <DadosProvider><Corpo /></DadosProvider>
}

function Corpo() {
  const { pode } = useSistema()
  const { pronto, erro, recarregar, sugestoes, u, avisos, fecharAviso } = useBora()
  const telas = TELAS.filter(t => t.permissoes.some(pode))
  // quem acompanha a equipe abre no Painel; os outros, na primeira tela do menu
  const inicial = telas.find(t => t.id === 'painel') ?? telas[0]
  const menu = telas.map(t => {
    const n = pronto && t.contador ? sugestoes.filter(s => t.contador(s, u)).length : 0
    return { caminho: `/bora/${t.id}`, nome: <>{t.nome}{n > 0 && <> <span className="contador">{n}</span></>}</> }
  })
  return (
    <>
      <Topo sistema="bora" marca={<>Bora <b>Instal</b></>} telas={menu} />
      <main className="bora">
        {erro && <div className="cartao"><p className="erro">{erro}</p><button type="button" onClick={recarregar}>Tentar de novo</button></div>}
        {!pronto ? !erro && <p>Carregando…</p> : !telas.length ? <p className="cartao">Seu perfil ainda não tem nenhuma tela aqui. Peça a um gestor.</p> : (
          <Suspense fallback={<p>Carregando…</p>}><Routes>
            {telas.map(({ id, Tela }) => <Route key={id} path={id} element={<Tela />} />)}
            <Route path="*" element={<Navigate to={`/bora/${inicial.id}`} replace />} />
          </Routes></Suspense>
        )}
      </main>
      <div className="bora avisos" role="status">
        {avisos.map(a => <div key={a.id} className={a.tipo === 'ok' ? 'ok' : 'aviso'}><span>{a.texto}</span><BotaoIcone icone={X} titulo="Fechar aviso" aoClicar={() => fecharAviso(a.id)} tamanho={16} /></div>)}
      </div>
    </>
  )
}
