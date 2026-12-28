import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowDown, ArrowUp, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Copy } from 'lucide-react'
import { Carregando } from '../../comum/efeitos'
import { BotaoIcone } from '../../comum/ui'
import { data, enderecoInsumo, numero, preco, useConsulta, useEndereco, usePrecos } from '../nucleo'
import { COLUNAS, simNao } from './colunas'
import { copiar } from './exportacao'
import Exportar from './Exportar'

const TAMANHOS = [50, 100, 200]
const CHAVE = 'precos-por-pagina'
const MOSTRAR = { data, preco, numero, sim: v => simNao(v) || '—' }
const mostrar = (c, l) => (MOSTRAR[c.tipo] ? MOSTRAR[c.tipo](l[c.id]) : l[c.id] || '—')
const COMECA_MAIOR = { data: true, quantidade: true }      // estas começam da maior (mais recente) para a menor
const tamanho = v => (TAMANHOS.includes(Number(v)) ? Number(v) : null)

// Ordem, página e linhas por página ficam no endereço: ?ordem=-preco&pag=2&por=100
function useTabela() {
  const [params, mudar] = useEndereco()
  const pedida = params.get('ordem') ?? ''
  const coluna = COLUNAS.find(c => c.id === pedida.replace('-', ''))
  return {
    ordem: coluna?.id ?? 'data', desc: coluna ? pedida.startsWith('-') : true,
    pagina: Math.max(1, Math.trunc(Number(params.get('pag'))) || 1),
    por: tamanho(params.get('por')) ?? tamanho(localStorage.getItem(CHAVE)) ?? 50,
    ordenar: (id, desc) => mudar(p => { p.set('ordem', `${desc ? '-' : ''}${id}`); p.delete('pag') }),
    irPara: useCallback(n => mudar(p => { n > 1 ? p.set('pag', n) : p.delete('pag') }), [mudar]),
    mudarPor: n => { localStorage.setItem(CHAVE, n); mudar(p => { p.set('por', n); p.delete('pag') }) },
  }
}

export default function TabelaPrecos({ filtros, ocultar = [] }) {
  const { base } = usePrecos()
  const { ordem, desc, pagina, por, ordenar, irPara, mudarPor } = useTabela()
  const chave = JSON.stringify(filtros ?? {})
  const consulta = useMemo(() => ({ filtros: JSON.parse(chave), ordem, desc }), [chave, ordem, desc])
  const { dados, erro, carregando, repetir } = useConsulta('buscar', { p_filtros: consulta.filtros, p_ordem: ordem, p_desc: desc, p_limite: por, p_pular: (pagina - 1) * por })
  const [abertas, setAbertas] = useState(() => new Set())
  const [escolhidas, setEscolhidas] = useState(() => new Map())      // id → linha; continua ao trocar de página
  const [copiado, setCopiado] = useState(null)                       // id da linha, 'varias' ou 'erro'
  const topo = useRef(null)
  useEffect(() => { setEscolhidas(new Map()); setAbertas(new Set()) }, [chave])
  useEffect(() => {
    if (!copiado) return
    const relogio = setTimeout(() => setCopiado(null), 1800)
    return () => clearTimeout(relogio)
  }, [copiado])
  const total = dados?.total ?? 0
  const paginas = Math.max(1, Math.ceil(total / por))
  useEffect(() => { if (dados && !carregando && !erro && pagina > paginas) irPara(paginas) }, [dados, carregando, erro, pagina, paginas, irPara])

  if (erro) return <div className="cartao" role="alert"><p className="erro">{erro}</p><button type="button" onClick={repetir}>Tentar de novo</button></div>
  if (!dados) return <Carregando linhas={7} altura={44} />
  if (!total) {
    return (
      <div className={`cartao vazio ${carregando ? 'lendo-p' : ''}`} role="status">
        <h3>Nenhum preço encontrado</h3>
        <p className="sutil">Tire algum filtro ou use menos palavras.{base.inicio && ` A base tem pedidos de ${data(base.inicio)} a ${data(base.fim)}.`}</p>
      </div>
    )
  }

  const linhas = dados.linhas
  const principais = COLUNAS.filter(c => !c.extra && !ocultar.includes(c.id))
  const extras = COLUNAS.filter(c => c.extra && !ocultar.includes(c.id))
  const todas = linhas.length > 0 && linhas.every(l => escolhidas.has(l.id))
  const primeira = c => Boolean(COMECA_MAIOR[c.id])
  const clicar = c => ordenar(c.id, c.id === ordem ? !desc : primeira(c))
  const alternar = l => setEscolhidas(antes => { const m = new Map(antes); m.delete(l.id) || m.set(l.id, l); return m })
  const alternarTodas = () => setEscolhidas(antes => { const m = new Map(antes); linhas.forEach(l => (todas ? m.delete(l.id) : m.set(l.id, l))); return m })
  const abrir = id => setAbertas(antes => { const s = new Set(antes); s.delete(id) || s.add(id); return s })
  async function levar(quais, cabecalho, marca) {
    try { await copiar(quais, cabecalho); setCopiado(marca) } catch { setCopiado('erro') }
  }
  function trocarPagina(n) {
    irPara(n)
    topo.current?.querySelector('.tabela-rolavel').scrollTo({ top: 0 })
    if (topo.current?.getBoundingClientRect().top < 0) topo.current.scrollIntoView()
  }
  return (
    <section className="tabela-p" ref={topo} aria-label="Preços encontrados">
      <div className="barra-p">
        <b role="status">{numero(total)} {total === 1 ? 'item' : 'itens'}</b>
        <label className="ordem-p">Ordenar por
          <select value={ordem} onChange={e => ordenar(e.target.value, primeira(COLUNAS.find(c => c.id === e.target.value)))}>{COLUNAS.filter(c => !ocultar.includes(c.id)).map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}</select>
          <BotaoIcone icone={desc ? ArrowDown : ArrowUp} titulo={desc ? 'Do maior para o menor' : 'Do menor para o maior'} aoClicar={() => ordenar(ordem, !desc)} />
        </label>
        <div className="acoes-p">
          {escolhidas.size > 0 && <button type="button" className="link" onClick={() => setEscolhidas(new Map())}>Desmarcar {numero(escolhidas.size)}</button>}
          <button type="button" className="secundario com-icone" onClick={() => levar(escolhidas.size ? [...escolhidas.values()] : linhas, true, 'varias')}>
            {copiado === 'varias' ? <Check size={17} /> : <Copy size={17} />}{copiado === 'varias' ? 'Copiado' : escolhidas.size ? `Copiar ${numero(escolhidas.size)}` : 'Copiar página'}
          </button>
          <Exportar consulta={consulta} total={total} />
        </div>
      </div>
      <span className="so-leitor" aria-live="polite">{copiado && copiado !== 'erro' ? 'Copiado. Cole no Excel.' : ''}</span>
      {copiado === 'erro' && <p className="erro" role="alert">O navegador não deixou copiar.</p>}
      <div className={`tabela-rolavel ${carregando ? 'lendo-p' : ''}`} aria-busy={carregando} tabIndex={-1}>
        <table className="precos-p">
          <thead>
            <tr>
              <th className="marca-p"><input type="checkbox" checked={todas} onChange={alternarTodas} aria-label="Marcar todas as linhas desta página" /></th>
              {principais.map(c => {
                const ativa = c.id === ordem, Seta = desc ? ArrowDown : ArrowUp
                return (
                  <th key={c.id} className={c.tipo === 'preco' || c.tipo === 'numero' ? 'num' : ''} aria-sort={ativa ? (desc ? 'descending' : 'ascending') : 'none'}>
                    <button type="button" className={ativa ? 'ativa' : ''} onClick={() => clicar(c)}>{c.nome}<Seta size={14} aria-hidden="true" /></button>
                  </th>
                )
              })}
              <th className="fim-p"><span className="so-leitor">Ações</span></th>
            </tr>
          </thead>
          <tbody>
            {linhas.map(l => {
              const aberta = abertas.has(l.id)
              return (
                <Fragment key={l.id}>
                  <tr className={escolhidas.has(l.id) ? 'marcada' : ''}>
                    <td className="marca-p"><input type="checkbox" checked={escolhidas.has(l.id)} onChange={() => alternar(l)} aria-label={`Marcar ${l.insumo}, pedido ${l.pedido}`} /></td>
                    {principais.map(c => (
                      <td key={c.id} className={`c-${c.id} ${c.tipo === 'preco' || c.tipo === 'numero' ? 'num' : ''}`} data-rotulo={c.nome}>
                        {c.id === 'insumo' ? <Link to={enderecoInsumo(l.insumo_id, l.unidade)}>{l.insumo}</Link> : mostrar(c, l)}
                      </td>
                    ))}
                    <td className="fim-p">
                      <BotaoIcone icone={copiado === l.id ? Check : Copy} tamanho={16} titulo={copiado === l.id ? 'Copiado' : 'Copiar a linha'} aoClicar={() => levar([l], false, l.id)} />
                      <BotaoIcone icone={ChevronDown} titulo={aberta ? 'Fechar' : 'Ver mais'} className={aberta ? 'virado' : ''} aria-expanded={aberta} aoClicar={() => abrir(l.id)} />
                    </td>
                  </tr>
                  {aberta && (
                    <tr className="extra-p"><td colSpan={principais.length + 2}>
                      <dl>{extras.map(c => <div key={c.id}><dt>{c.nome}</dt><dd>{mostrar(c, l)}</dd></div>)}</dl>
                    </td></tr>
                  )}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
      <nav className="paginas-p" aria-label="Páginas">
        <label>Por página<select value={por} onChange={e => mudarPor(Number(e.target.value))}>{TAMANHOS.map(n => <option key={n}>{n}</option>)}</select></label>
        <span className="sutil">{linhas.length > 0 && `${numero((pagina - 1) * por + 1)} a ${numero(Math.min(total, pagina * por))} de ${numero(total)}`}</span>
        <div>
          <BotaoIcone icone={ChevronsLeft} titulo="Primeira página" disabled={pagina <= 1} aoClicar={() => trocarPagina(1)} />
          <BotaoIcone icone={ChevronLeft} titulo="Página anterior" disabled={pagina <= 1} aoClicar={() => trocarPagina(pagina - 1)} />
          <span>{numero(pagina)} de {numero(paginas)}</span>
          <BotaoIcone icone={ChevronRight} titulo="Próxima página" disabled={pagina >= paginas} aoClicar={() => trocarPagina(pagina + 1)} />
          <BotaoIcone icone={ChevronsRight} titulo="Última página" disabled={pagina >= paginas} aoClicar={() => trocarPagina(paginas)} />
        </div>
      </nav>
    </section>
  )
}
