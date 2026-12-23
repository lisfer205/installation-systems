import { useState } from 'react'
import { SelecaoMultipla } from '../../comum/ui'
import { useBora } from '../lib/dados'

// opcoes: textos ou { id, nome }
export const Filtro = ({ rotulo, opcoes, escolhidos, aoMudar, vazio = 'Todos' }) => (
  <div className={`campo ${escolhidos.length ? 'com-escolha' : ''}`}>{rotulo}
    <SelecaoMultipla vazio={vazio} selecionados={escolhidos} opcoes={opcoes.map(o => (typeof o === 'string' ? { id: o, nome: o } : o))}
      aoAlternar={(id, marcado) => aoMudar(marcado ? [...escolhidos, id] : escolhidos.filter(x => x !== id))} />
  </div>
)

// Filtro "Grupo", pelo responsável da demanda. O líder já abre com os grupos dele marcados (dá para tirar).
// Devolve o teste de cada demanda e o campo (vazio se não há grupos).
export function useFiltroGrupo() {
  const { grupos, grupoDe } = useBora()
  const [escolhidos, setEscolhidos] = useState(() => grupos.filter(g => g.lidero).map(g => g.id))
  const passa = e => !escolhidos.length || escolhidos.includes(grupoDe(e.responsavel) ?? 'sem')
  return [passa, grupos.length > 0 && <Filtro rotulo="Grupo" opcoes={[...grupos, { id: 'sem', nome: 'Sem grupo' }]} escolhidos={escolhidos} aoMudar={setEscolhidos} />, escolhidos.length]
}
