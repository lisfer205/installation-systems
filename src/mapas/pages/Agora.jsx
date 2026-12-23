import { corAgora, useMapas } from '../lib'

// O que pede ação hoje: quantos mapas venceram ou são para iniciar já, e em que obra. Tocar na obra filtra a lista.
export default function Agora({ escolhida, aoEscolher }) {
  const { mapas, hoje } = useMapas()
  const porObra = {}
  const total = { vermelho: 0, amarelo: 0 }
  for (const m of mapas) {
    const cor = corAgora(m, hoje)
    if (!cor) continue
    const o = porObra[m.obra_id] ??= { id: String(m.obra_id), nome: m.obra, vermelho: 0, amarelo: 0 }
    o[cor]++; total[cor]++
  }
  const obras = Object.values(porObra).sort((a, b) => b.vermelho - a.vermelho || b.amarelo - a.amarelo || a.nome.localeCompare(b.nome, 'pt-BR'))
  const vencidos = n => `${n} vencido${n > 1 ? 's' : ''}`
  if (!obras.length) return <p className="ok">Nenhum mapa vencido nem para iniciar já.</p>
  return (
    <section className="cartao agora-m" aria-label="Mapas que pedem ação">
      <p className="totais-m">
        {total.vermelho > 0 && <span className="vermelho"><b>{total.vermelho}</b> com prazo vencido</span>}
        {total.amarelo > 0 && <span className="amarelo"><b>{total.amarelo}</b> para iniciar já</span>}
      </p>
      <div className="obras-m cascata">
        {obras.map(o => (
          <button type="button" key={o.id} className={o.vermelho ? 'vermelho' : 'amarelo'} aria-pressed={o.id === escolhida} title={`Ver os pendentes de ${o.nome}`} onClick={() => aoEscolher(o.id)}>
            <b>{o.nome}</b>
            <span>{o.vermelho > 0 && <i>{vencidos(o.vermelho)}</i>}{o.vermelho > 0 && o.amarelo > 0 && ' · '}{o.amarelo > 0 && `${o.amarelo} iniciar já`}</span>
          </button>
        ))}
      </div>
    </section>
  )
}
