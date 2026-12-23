import { useState } from 'react'
import { useMapas } from '../lib'

// Demandas de mapa do Bora Instal que não casaram com nenhum mapa: falta a obra ou a disciplina, ou o tipo não está na lista
export default function SemMapa() {
  const { sem_mapa: lista, mapas, gravar } = useMapas()
  const [erro, setErro] = useState('')
  async function ligar(demanda, v) {
    const { erro } = await gravar('ligar', { p_demanda: demanda, p_mapa: v === 'nenhum' ? null : Number(v) })
    setErro(erro ?? '')
  }
  return (
    <details className="cartao">
      <summary>{lista.length} demanda{lista.length > 1 ? 's' : ''} de mapa sem ligação</summary>
      <p className="sutil pequeno">Escolha de qual mapa é cada demanda, ou acerte a obra e a disciplina no Bora Instal.</p>
      {erro && <p className="erro">{erro}</p>}
      {lista.map(d => (
        <div key={d.id} className="sem-mapa">
          <span><b>#{d.id}</b> {d.titulo}<small>{d.obra} · {d.disciplina || 'sem disciplina'} · {d.status}</small></span>
          <select value="" aria-label={`Mapa da demanda ${d.id}`} onChange={e => ligar(d.id, e.target.value)}>
            <option value="">Ligar a…</option>
            {mapas.filter(m => m.obra_id === d.obra_id).sort((a, b) => a.mapa.localeCompare(b.mapa, 'pt-BR')).map(m => <option key={m.id} value={m.id}>{m.mapa}</option>)}
            <option value="nenhum">Não é nenhum destes</option>
          </select>
        </div>
      ))}
    </details>
  )
}
