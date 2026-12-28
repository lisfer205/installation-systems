import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { ChevronDown, Search } from 'lucide-react'
import Opcoes, { LOTE, combinam, comBusca } from './Opcoes'

// Escolha de uma ou mais opções com busca dentro. opcoes: [{ id, nome }]
export default function Selecao({ rotulo, opcoes, escolhidos = [], aoMudar, vazio = 'Todos' }) {
  const [aberta, setAberta] = useState(null)      // null, ou { direita, primeiros }
  const caixa = useRef(null), botao = useRef(null)
  const id = useId()
  const lista = useMemo(() => comBusca(opcoes), [opcoes])
  const marcados = new Set(escolhidos)
  const estaAberta = Boolean(aberta)
  useEffect(() => {
    if (!estaAberta) return
    const fora = e => !caixa.current?.contains(e.target) && setAberta(null)
    document.addEventListener('pointerdown', fora)
    return () => document.removeEventListener('pointerdown', fora)
  }, [estaAberta])
  // os já escolhidos ficam no começo ao abrir, e não mudam de lugar enquanto a lista está aberta
  const abrir = () => setAberta(aberta ? null : { direita: botao.current.getBoundingClientRect().left + 340 > innerWidth, primeiros: new Set(escolhidos) })
  const resumo = !escolhidos.length ? vazio : escolhidos.length === 1 ? opcoes.find(o => o.id === escolhidos[0])?.nome ?? '1 escolhido' : `${escolhidos.length} escolhidos`
  return (
    <div className="campo-p selecao-p" ref={caixa} onBlur={e => e.relatedTarget && !caixa.current.contains(e.relatedTarget) && setAberta(null)}>
      <span id={`${id}r`}>{rotulo}</span>
      <button type="button" ref={botao} className="selecao-botao" aria-haspopup="listbox" aria-expanded={estaAberta} aria-labelledby={`${id}r ${id}v`} onClick={abrir}
        onKeyDown={e => { if (e.key === 'ArrowDown' && !aberta) { e.preventDefault(); abrir() } }}>
        <span id={`${id}v`} className={escolhidos.length ? '' : 'sutil'}>{resumo}</span><ChevronDown size={16} />
      </button>
      {aberta && (
        <Lista id={id} rotulo={rotulo} lista={lista} primeiros={aberta.primeiros} marcados={marcados} direita={aberta.direita}
          aoAlternar={o => aoMudar(marcados.has(o.id) ? escolhidos.filter(x => x !== o.id) : [...escolhidos, o.id])}
          aoLimpar={() => aoMudar([])} aoFechar={() => { setAberta(null); botao.current?.focus() }} />
      )}
    </div>
  )
}

function Lista({ id, rotulo, lista, primeiros, marcados, direita, aoAlternar, aoLimpar, aoFechar }) {
  const [busca, setBusca] = useState('')
  const [ativo, setAtivo] = useState(0)
  const [limite, setLimite] = useState(LOTE)
  const campo = useRef(null)
  useEffect(() => { campo.current.focus({ preventScroll: true }) }, [])
  const achados = useMemo(() => {
    if (busca.trim()) return combinam(lista, busca)
    return primeiros.size ? [...lista.filter(o => primeiros.has(o.id)), ...lista.filter(o => !primeiros.has(o.id))] : lista
  }, [lista, busca, primeiros])
  function andar(para) {
    const n = Math.max(0, Math.min(achados.length - 1, para))
    setAtivo(n)
    if (n >= limite - 5) setLimite(n + LOTE)
  }
  function tecla(e) {
    const passo = { ArrowDown: 1, ArrowUp: -1, PageDown: 8, PageUp: -8 }[e.key]
    if (passo) { e.preventDefault(); andar(ativo + passo) }
    else if (e.key === 'Enter') { e.preventDefault(); if (achados[ativo]) aoAlternar(achados[ativo]) }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); aoFechar() }
  }
  return (
    <div className={`lista-p ${direita ? 'direita' : ''}`}>
      <div className="lista-busca">
        <Search size={16} aria-hidden="true" />
        <input ref={campo} type="text" inputMode="search" autoComplete="off" placeholder="Procurar na lista" value={busca} role="combobox" aria-expanded="true" aria-autocomplete="list"
          aria-label={`Procurar em ${rotulo}`} aria-controls={`${id}l`} aria-activedescendant={achados[ativo] ? `${id}o${ativo}` : undefined}
          onChange={e => { setBusca(e.target.value); setAtivo(0); setLimite(LOTE) }} onKeyDown={tecla} />
      </div>
      <Opcoes id={id} rotulo={rotulo} achados={achados} marcados={marcados} ativo={ativo} limite={limite} aoCrescer={() => setLimite(limite + LOTE)} aoEscolher={(o, i) => { setAtivo(i); aoAlternar(o) }} />
      {!achados.length && <p className="sutil pequeno">Nada encontrado.</p>}
      <div className="lista-fim">
        <span className="sutil pequeno" aria-live="polite">{achados.length.toLocaleString('pt-BR')} {achados.length === 1 ? 'opção' : 'opções'}</span>
        {marcados.size > 0 && <button type="button" className="link" onClick={() => { aoLimpar(); campo.current.focus() }}>Desmarcar</button>}
        <button type="button" className="link" onClick={aoFechar}>Pronto</button>
      </div>
    </div>
  )
}
