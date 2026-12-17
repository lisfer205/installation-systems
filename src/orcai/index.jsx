import { Routes, Route, Navigate } from 'react-router-dom'
import { Building2, Tags } from 'lucide-react'
import Estrutura from '../comum/Estrutura'
import Obras from './pages/Obras'
import Obra from './pages/Obra'
import Base from './pages/Base'
import './estilo.css'

const TELAS = [
  { caminho: '/orcai/obras', nome: 'Obras', icone: Building2 },
  { caminho: '/orcai/base', nome: 'Base de preços', icone: Tags },
]

export default function Orcai() {
  return (
    <Estrutura sistema="orcai" marca={<>Orça<b>í</b></>} secoes={[['', TELAS]]}>
      <main className="orcai">
        <Routes>
          <Route path="obras" element={<Obras />} />
          <Route path="obras/:id/*" element={<Obra />} />
          <Route path="base" element={<Base />} />
          <Route path="*" element={<Navigate to="/orcai/obras" replace />} />
        </Routes>
      </main>
    </Estrutura>
  )
}
