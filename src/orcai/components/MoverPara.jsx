import { useState } from 'react'
import { brl, normalizar } from '../lib/util'
import { Janela } from '../../comum/ui'

// Escolhe para qual apropriação da mesma obra a subapropriação vai, com todos os itens.
// mover(destino) devolve a mensagem de erro, ou nada se deu certo.
export default function MoverPara({ sub, destinos, mover, aoFechar }) {
  const [filtro, setFiltro] = useState('')
  const [erro, setErro] = useState('')
  const [movendo, setMovendo] = useState(null)

  async function escolher(a) {
    setErro(''); setMovendo(a.id)
    const falha = await mover(a)
    if (!falha) return aoFechar()
    setMovendo(null); setErro(falha)
  }
  const palavras = normalizar(filtro).split(' ').filter(Boolean)
  const lista = destinos.filter(a => { const nome = normalizar(`${a.numero} ${a.nome}`); return palavras.every(p => nome.includes(p)) })
  return (
    <Janela titulo={`Mover ${sub.nome}`} aoFechar={aoFechar} largura={720}>
      <label>Para qual apropriação?<input value={filtro} onChange={e => setFiltro(e.target.value)} placeholder="Ex.: 5.9 ou garagem" autoFocus /></label>
      <p className="sutil pequeno">Vão todos os itens, com quantidades, multiplicador e perdas. As tarefas de mão de obra são da apropriação e ficam onde estão.</p>
      {erro && <p className="erro">{erro}</p>}
      <div className="lista-copiar">
        {lista.map(a => (
          <button type="button" key={a.id} disabled={movendo != null} onClick={() => escolher(a)}>
            <span><b>{a.numero} {a.nome}</b>{a.situacao === 'nao_se_aplica' && <small>Hoje não se aplica. Volta para "Fazendo".</small>}</span>
            <small>{movendo === a.id ? 'Movendo…' : a.itens || a.tarefas ? brl(a.total) : 'vazia'}</small>
          </button>
        ))}
        {!lista.length && <p className="sutil">Nada encontrado.</p>}
      </div>
    </Janela>
  )
}
