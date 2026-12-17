import { Routes, Route, Navigate } from 'react-router-dom'
import Topo from '../comum/Topo'
import Obras from './pages/Obras'
import Obra from './pages/Obra'
import Base from './pages/Base'
import './estilo.css'

const TELAS = [
  { caminho: '/orcai/obras', nome: 'Obras' },
  { caminho: '/orcai/base', nome: 'Base de preços' },
]

export default function Orcai() {
  return (
    <>
      <Topo sistema="orcai" marca={<>Orça<b>í</b></>} telas={TELAS} />
      <main className="orcai">
        <Routes>
          <Route path="obras" element={<Obras />} />
          <Route path="obras/:id/*" element={<Obra />} />
          <Route path="base" element={<Base />} />
          <Route path="*" element={<Navigate to="/orcai/obras" replace />} />
        </Routes>
      </main>
    </>
  )
}
