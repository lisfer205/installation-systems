import { lazy, Suspense, useState } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { BrushCleaning, CalendarRange, CircleCheckBig, Inbox, LayoutDashboard, Lightbulb, ListChecks, Map, MapPinPlus, RefreshCw, Settings, ShieldUser, StickyNote, Table2, X } from 'lucide-react'
import { useAuth } from '../comum/auth'
import Estrutura from '../comum/Estrutura'
import { BotaoIcone } from '../comum/ui'
import { Carregando } from '../comum/efeitos'
import { useSistema } from '../comum/sistema'
import { DadosProvider, useBora } from './lib/dados'
import Minhas from './pages/Minhas'
import Todas from './pages/Todas'
import Nova from './pages/Nova'
import Sugerir from './pages/Sugerir'
import Sugestoes from './pages/Sugestoes'
import Mapas from './pages/Mapas'
import Iniciar from './pages/Iniciar'
import Painel from './pages/Painel'
import Faxina from './pages/Faxina'
import './estilo.css'
import './barra.css'

const Anotacoes = lazy(() => import('./pages/Anotacoes'))
const Cronograma = lazy(() => import('./pages/Cronograma'))
const Configuracoes = lazy(() => import('./pages/Configuracoes'))

// permissões: basta uma. contador: número ao lado do nome.
const TELAS = [
  { id: 'minhas', secao: 'Meu trabalho', icone: ListChecks, nome: 'Minhas demandas', permissoes: ['tela_minhas'], Tela: Minhas },
  { id: 'sugerir', secao: 'Meu trabalho', icone: Lightbulb, nome: 'Sugerir demanda', permissoes: ['sugerir_criacao', 'sugerir_edicao_proprias', 'sugerir_edicao_outras'], Tela: Sugerir, contador: (s, u) => s.autor === u.id && s.situacao === 'Reprovada' },
  { id: 'anotacoes', secao: 'Meu trabalho', icone: StickyNote, nome: 'Minhas anotações', permissoes: ['tela_anotacoes'], Tela: Anotacoes },
  { id: 'painel', secao: 'Gestão', icone: LayoutDashboard, nome: 'Painel', permissoes: ['tela_painel'], Tela: Painel },
  { id: 'todas', secao: 'Gestão', icone: Table2, nome: 'Todas as demandas', permissoes: ['tela_todas'], Tela: Todas },
  { id: 'mapas', secao: 'Gestão', icone: Map, nome: 'Mapas', permissoes: ['tela_mapas'], Tela: Mapas },
  { id: 'iniciar', secao: 'Gestão', icone: MapPinPlus, nome: 'Mapas a iniciar', cuidaDosMapas: true, Tela: Iniciar },
  { id: 'cronograma', secao: 'Gestão', icone: CalendarRange, nome: 'Cronograma do orçamento', permissoes: ['tela_cronograma'], Tela: Cronograma },
  { id: 'nova', secao: 'Gestão', icone: CircleCheckBig, nome: 'Nova demanda', permissoes: ['criar', 'criar_grupo'], Tela: Nova },
  { id: 'sugestoes', secao: 'Gestão', icone: Inbox, nome: 'Sugestões', permissoes: ['aprovar_sugestoes', 'aprovar_sugestoes_grupo'], Tela: Sugestoes, contador: s => s.decide && s.situacao === 'Pendente' },
  { id: 'faxina', secao: 'Gestão', icone: BrushCleaning, nome: 'Faxina', permissoes: ['tela_faxina'], Tela: Faxina },
  { id: 'configuracoes', secao: 'Administração', icone: Settings, nome: 'Configurações', permissoes: ['config_listas', 'config_campos', 'config_parametros', 'gerenciar_permissoes'], Tela: Configuracoes },
]

// fica no site principal, mas continua no menu
const PERMISSOES = { caminho: '/permissoes', nome: 'Permissões', icone: ShieldUser }

export default function Bora() {
  return <DadosProvider><Corpo /></DadosProvider>
}

function Corpo() {
  const { gestor } = useAuth()
  const { pode } = useSistema()
  const { pronto, erro, recarregar, sugestoes, pendentes, hoje, u, avisos, fecharAviso } = useBora()
  const [lendo, setLendo] = useState(false)
  async function reler() {
    setLendo(true); await recarregar(); setLendo(false)
  }
  // Mapas a iniciar: quem cuida deles no MapaPro
  const telas = TELAS.filter(t => (t.cuidaDosMapas ? pendentes : t.permissoes.some(pode)))
  // quem acompanha a equipe abre no Painel; os outros, na primeira tela do menu
  const inicial = telas.find(t => t.id === 'painel') ?? telas[0]
  const contar = t => t.cuidaDosMapas ? pendentes.filter(m => m.inicio && m.inicio <= hoje).length : (pronto && t.contador ? sugestoes.filter(s => t.contador(s, u)).length : 0)
  const secoes = ['Meu trabalho', 'Gestão', 'Administração'].map(secao => {
    const itens = telas.filter(t => t.secao === secao).map(t => ({ caminho: `/bora/${t.id}`, nome: t.nome, icone: t.icone, n: contar(t) }))
    return [secao, secao === 'Administração' && gestor ? [...itens, PERMISSOES] : itens]
  }).filter(([, itens]) => itens.length)
  const largo = ['tela_painel', 'tela_todas', 'tela_mapas', 'gerenciar_permissoes'].some(pode)      // os outros têm a tela no meio, mais estreita
  return (
    <Estrutura sistema="bora" marca={<>Bora <b>Instal</b></>} className={`bora-app${largo ? '' : ' centro-estreito'}`} secoes={secoes}
      rodape={[{ nome: 'Recarregar dados', icone: RefreshCw, aoClicar: reler, girando: lendo }]}>
      <main className="bora">
        {erro && <div className="cartao"><p className="erro">{erro}</p><button type="button" onClick={recarregar}>Tentar de novo</button></div>}
        {!pronto ? !erro && <Carregando /> : !telas.length ? <p className="cartao">Seu perfil ainda não tem nenhuma tela aqui. Peça a um gestor.</p> : (
          <Suspense fallback={<Carregando />}><Routes>
            {telas.map(({ id, Tela }) => <Route key={id} path={id} element={<Tela />} />)}
            <Route path="*" element={<Navigate to={`/bora/${inicial.id}`} replace />} />
          </Routes></Suspense>
        )}
      </main>
      <div className="bora avisos" role="status">
        {avisos.map(a => <div key={a.id} className={a.tipo === 'ok' ? 'ok' : 'aviso'}><span>{a.texto}</span><BotaoIcone icone={X} titulo="Fechar aviso" aoClicar={() => fecharAviso(a.id)} tamanho={16} /></div>)}
      </div>
    </Estrutura>
  )
}
