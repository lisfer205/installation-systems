import { Link } from 'react-router-dom'
import { useAuth } from './auth'

// A lista comum de obras só abre para gestor; para os outros fica o nome, sem link
export default function LinkObras() {
  const { gestor } = useAuth()
  return gestor ? <Link to="/obras">Obras, no site principal</Link> : 'Obras, no site principal'
}
