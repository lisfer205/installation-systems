import { useEffect, useRef } from 'react'
import { Check } from 'lucide-react'
import { normalizar } from '../../comum/util'

export const LOTE = 80      // só estas opções vão para a tela; rolar ou descer com a seta traz mais
export const comBusca = opcoes => opcoes.map(o => ({ ...o, busca: normalizar(o.nome) }))
// todas as palavras, em qualquer ordem: a mesma regra do banco
export function combinam(lista, texto) {
  const termos = normalizar(texto).split(' ').filter(Boolean)
  return termos.length ? lista.filter(o => termos.every(t => o.busca.includes(t))) : lista
}

// A lista de opções com caixinhas, igual em Selecao e CampoNome
export default function Opcoes({ id, rotulo, achados, marcados, ativo, limite, aoCrescer, aoEscolher }) {
  const caixa = useRef(null)
  useEffect(() => { caixa.current?.querySelector('.ativo')?.scrollIntoView({ block: 'nearest' }) }, [ativo])
  useEffect(() => { caixa.current.scrollTop = 0 }, [achados])
  return (
    <div ref={caixa} id={`${id}l`} className="lista-opcoes" role="listbox" aria-multiselectable="true" aria-label={rotulo}
      onMouseDown={e => e.preventDefault()}      // o foco continua no campo de digitar
      onScroll={e => { const c = e.currentTarget; if (limite < achados.length && c.scrollHeight - c.scrollTop - c.clientHeight < 200) aoCrescer() }}>
      {achados.slice(0, limite).map((o, i) => (
        <div key={o.id} id={`${id}o${i}`} role="option" aria-selected={marcados.has(o.id)} className={i === ativo ? 'ativo' : ''} onClick={() => aoEscolher(o, i)}>
          <i aria-hidden="true">{marcados.has(o.id) && <Check size={13} strokeWidth={3} />}</i><span>{o.nome}</span>
        </div>
      ))}
    </div>
  )
}
