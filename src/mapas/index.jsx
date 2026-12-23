import { useState } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { CalendarSync, LayoutGrid, ListChecks, RefreshCw, Tags } from 'lucide-react'
import Estrutura from '../comum/Estrutura'
import { Carregando } from '../comum/efeitos'
import { useSistema } from '../comum/sistema'
import { MapasProvider, useMapas } from './lib'
import Lista from './pages/Lista'
import Quadro from './pages/Quadro'
import Tipos from './pages/Tipos'
import Cronograma from './pages/Cronograma'
import './estilo.css'

const TELAS = [
  { id: 'lista', secao: 'Mapas', nome: 'Todos os mapas', icone: ListChecks, permissao: 'ver', Tela: Lista },
  { id: 'quadro', secao: 'Mapas', nome: 'Obra × Mapa', icone: LayoutGrid, permissao: 'ver', Tela: Quadro },
  { id: 'cronograma', secao: 'Configurações', nome: 'Obras e cronograma', icone: CalendarSync, permissao: 'configurar', Tela: Cronograma },
  { id: 'tipos', secao: 'Configurações', nome: 'Tipos de mapa', icone: Tags, permissao: 'configurar', Tela: Tipos },
]

export default function Mapas() {
  return <MapasProvider><Corpo /></MapasProvider>
}

function Corpo() {
  const { pode } = useSistema()
  const { pronto, erro, recarregar } = useMapas()
  const [lendo, setLendo] = useState(false)
  const telas = TELAS.filter(t => pode(t.permissao))
  const secoes = ['Mapas', 'Configurações'].map(s => [s, telas.filter(t => t.secao === s).map(t => ({ caminho: `/mapas/${t.id}`, nome: t.nome, icone: t.icone }))]).filter(([, i]) => i.length)
  return (
    <Estrutura sistema="mapas" marca={<>Mapa<b>Pro</b></>} secoes={secoes}
      rodape={[{ nome: 'Recarregar dados', icone: RefreshCw, girando: lendo, aoClicar: async () => { setLendo(true); await recarregar(); setLendo(false) } }]}>
      <main className="mapas">
        {erro && <div className="cartao"><p className="erro">{erro}</p><button type="button" onClick={recarregar}>Tentar de novo</button></div>}
        {!pronto ? !erro && <Carregando /> : (
          <Routes>
            {telas.map(({ id, Tela }) => <Route key={id} path={id} element={<Tela />} />)}
            <Route path="*" element={<Navigate to="/mapas/lista" replace />} />
          </Routes>
        )}
      </main>
    </Estrutura>
  )
}
