import { useState } from 'react'
import { COR_SITUACAO, br, corAgora, useMapas } from '../lib'
import Detalhe from './Detalhe'

// Uma linha por mapa, uma coluna por obra: a visão de tudo
export default function Quadro() {
  const { mapas, obras, hoje } = useMapas()
  const [aberto, setAberto] = useState(null)
  const cols = obras.filter(o => o.ativa)
  const nomes = [...new Set(mapas.map(m => m.mapa))].sort((a, b) => a.localeCompare(b, 'pt-BR'))
  const vencidos = id => mapas.filter(m => m.obra_id === id && corAgora(m, hoje) === 'vermelho').length
  const cel = Object.fromEntries(mapas.map(m => [`${m.mapa}|${m.obra_id}`, m]))
  return (
    <>
      <h2>Obra × Mapa</h2>
      <p className="sutil">Cada célula mostra o prazo do mapa. Toque para abrir.</p>
      <p className="legenda-m">{[['vermelho', 'Pendente, prazo vencido'], ['amarelo', 'Pendente, iniciar já'], ['branco', 'Pendente, ainda no tempo'], ['azul', 'Com demanda'], ['verde', 'Concluído'], ['cinza', 'Não se aplica']].map(([c, t]) => <span key={c}><i className={`cel ${c}`} />{t}</span>)}</p>
      <div className="tabela-rolavel">
        <table className="quadro-m">
          <thead><tr><th>Mapa</th>{cols.map(o => { const n = vencidos(o.obra_id); return <th key={o.obra_id}>{o.nome}{n > 0 && <small className="texto-falta">{n} vencido{n > 1 ? 's' : ''}</small>}</th> })}</tr></thead>
          <tbody>{nomes.map(n => (
            <tr key={n}><td>{n}</td>{cols.map(o => {
              const m = cel[`${n}|${o.obra_id}`]
              if (!m) return <td key={o.obra_id} />
              const cor = COR_SITUACAO[m.situacao] ?? (corAgora(m, hoje) || 'branco')
              return <td key={o.obra_id}><button type="button" className={`cel ${cor}`} title={`${n} · ${o.nome} · ${m.situacao}`} onClick={() => setAberto(m.id)}>{m.situacao === 'Não se aplica' ? 'N/A' : br(m.prazo).slice(0, 6) + br(m.prazo).slice(8) || 's/ data'}</button></td>
            })}</tr>
          ))}</tbody>
        </table>
      </div>
      {aberto && <Detalhe key={aberto} id={aberto} aoFechar={() => setAberto(null)} />}
    </>
  )
}
