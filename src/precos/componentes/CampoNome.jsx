import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { X } from 'lucide-react'
import Opcoes, { LOTE, combinam, comBusca } from './Opcoes'
import { aparar, igual, useRascunho } from './rascunho'

// Campo de nome (fornecedor, obra). O que se digita já filtra, por pedaço do nome; enquanto isso aparecem sugestões.
// Escolher uma ou mais fixa os nomes exatos, e aí o texto só serve para procurar outras sugestões.
export default function CampoNome({ rotulo, dica, opcoes, texto, escolhidos = [], aoDigitar, aoEscolher }) {
  const [aberto, setAberto] = useState(false)
  const [ativo, setAtivo] = useState(-1)           // -1 = nenhuma: Enter fica com o texto digitado
  const [limite, setLimite] = useState(LOTE)
  const caixa = useRef(null), entrada = useRef(null)
  const id = useId()
  const fixo = escolhidos.length > 0
  const { campo, enviar, repor, esquecer } = useRascunho(texto, igual, t => (fixo ? undefined : aparar(t)), aoDigitar)
  const lista = useMemo(() => comBusca(opcoes), [opcoes])
  const achados = useMemo(() => combinam(lista, campo.value), [lista, campo.value])
  const marcados = new Set(escolhidos)
  function fechar() { setAberto(false); setAtivo(-1); setLimite(LOTE); fixo ? repor(texto) : enviar(campo.value) }
  const refFechar = useRef(fechar)
  useEffect(() => { refFechar.current = fechar })
  useEffect(() => {      // no celular, tocar fora nem sempre tira o foco do campo
    if (!aberto) return
    const fora = e => !caixa.current?.contains(e.target) && refFechar.current()
    document.addEventListener('pointerdown', fora)
    return () => document.removeEventListener('pointerdown', fora)
  }, [aberto])
  function alternar(o) {
    esquecer()      // o texto sai do filtro, mas fica no campo até sair dele: dá para escolher mais de um
    aoEscolher(marcados.has(o.id) ? escolhidos.filter(x => x !== o.id) : [...escolhidos, o.id])
  }
  function andar(para) {
    const n = Math.max(-1, Math.min(achados.length - 1, para))
    setAberto(true); setAtivo(n)
    if (n >= limite - 5) setLimite(n + LOTE)
  }
  function tecla(e) {
    const passo = { ArrowDown: 1, ArrowUp: -1, PageDown: 8, PageUp: -8 }[e.key]
    if (passo) { e.preventDefault(); andar(ativo + passo) }
    else if (e.key === 'Enter') { e.preventDefault(); aberto && achados[ativo] ? alternar(achados[ativo]) : fechar() }
    else if (e.key === 'Escape' && aberto) { e.preventDefault(); e.stopPropagation(); fechar() }
  }
  const nomes = fixo && (escolhidos.length === 1 ? opcoes.find(o => o.id === escolhidos[0])?.nome ?? '1 escolhido' : `${escolhidos.length} escolhidos`)
  return (
    <div className="campo-p nome-p" ref={caixa} onBlur={e => !caixa.current.contains(e.relatedTarget) && fechar()}>
      <label htmlFor={id}>{rotulo}</label>
      <div className="nome-entrada">
        <input ref={entrada} id={id} type="text" autoComplete="off" spellCheck="false" enterKeyHint="search" className={fixo ? 'fixo' : ''} placeholder={nomes || dica}
          role="combobox" aria-expanded={aberto} aria-autocomplete="list" aria-controls={`${id}l`} aria-activedescendant={aberto && achados[ativo] ? `${id}o${ativo}` : undefined}
          value={campo.value} onChange={e => { campo.onChange(e); setAberto(true); setAtivo(-1); setLimite(LOTE) }} onClick={() => setAberto(true)} onKeyDown={tecla} />
        {(campo.value || fixo) && (
          <button type="button" className="icone" title={`Limpar ${rotulo.toLowerCase()}`} aria-label={`Limpar ${rotulo.toLowerCase()}`} onClick={() => { esquecer(''); aoEscolher([]); entrada.current.focus() }}><X size={16} /></button>
        )}
      </div>
      {aberto && (
        // mousedown sem efeito: tocar numa sugestão não tira o foco do campo
        <div className="lista-p" onMouseDown={e => e.preventDefault()}>
          <Opcoes id={id} rotulo={rotulo} achados={achados} marcados={marcados} ativo={ativo} limite={limite} aoCrescer={() => setLimite(limite + LOTE)} aoEscolher={(o, i) => { setAtivo(i); alternar(o) }} />
          <div className="lista-fim">
            <span className="sutil pequeno" aria-live="polite">{!achados.length ? 'Nenhum nome combina' : fixo ? `${escolhidos.length} de ${achados.length.toLocaleString('pt-BR')}` : campo.value.trim() ? `Vale o texto digitado: ${achados.length.toLocaleString('pt-BR')} ${achados.length === 1 ? 'nome' : 'nomes'}` : 'Digite ou escolha'}</span>
            <button type="button" className="link" onClick={() => { fechar(); entrada.current.blur() }}>Pronto</button>
          </div>
        </div>
      )}
    </div>
  )
}
