import { Routes, Route, Navigate } from 'react-router-dom'
import { useSistema } from '../comum/sistema'
import Topo from '../comum/Topo'
import ObraPadrao from './components/ObraPadrao'
import Lancar from './pages/Lancar'
import Aprovacao from './pages/Aprovacao'
import Relatorio from './pages/Relatorio'
import Obras from './pages/Obras'
import Obra from './pages/Obra'
import Colaboradores from './pages/Colaboradores'
import './estilo.css'

// Telas do menu e a permissão que mostra cada uma
const TELAS = [
  { id: 'lancar', nome: 'Lançar', elemento: <Lancar />, ver: p => p('tela_lancar') },
  { id: 'aprovacao', nome: 'Aprovação', elemento: <Aprovacao />, ver: (p, cargo) => cargo !== 'membro' },
  { id: 'relatorio', nome: 'Relatório', elemento: <Relatorio />, ver: p => p('tela_relatorio') },
  { id: 'obras', nome: 'Obras', elemento: <Obras />, ver: p => ['tela_obras', 'cad_obras', 'cad_locais', 'cad_precos', 'cad_valor_funcao'].some(p) },
  { id: 'colaboradores', nome: 'Colaboradores', elemento: <Colaboradores />, ver: p => p('cad_colaboradores') || p('cad_funcoes') },
]

export default function Atarefando() {
  const { pode, cargo } = useSistema()
  const telas = TELAS.filter(t => t.ver(pode, cargo))
  return (
    <>
      <Topo sistema="atarefando" marca={<>A<b>tarefando</b></>} telas={telas.map(t => ({ caminho: `/atarefando/${t.id}`, nome: t.nome }))}>
        <ObraPadrao />
      </Topo>
      <main className="atarefando">
        <Routes>
          {telas.map(t => <Route key={t.id} path={t.id} element={t.elemento} />)}
          {telas.some(t => t.id === 'obras') && <Route path="obras/:id/*" element={<Obra />} />}
          <Route path="*" element={telas.length
            ? <Navigate to={`/atarefando/${telas[0].id}`} replace />
            : <div className="cartao">Seu perfil ainda não tem nenhuma tela liberada. Fale com o gestor.</div>} />
        </Routes>
      </main>
    </>
  )
}
