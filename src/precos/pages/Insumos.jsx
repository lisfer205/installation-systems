import { useCallback, useEffect, useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react'
import { Carregando } from '../../comum/efeitos'
import { BotaoIcone } from '../../comum/ui'
import { Filtros, data, enderecoInsumo, numero, preco, useConsulta, useEndereco, useFiltros, usePrecos } from '../lib'
import '../visual-insumo.css'

// maior: a coluna começa da maior (ou mais recente) para a menor
const COLUNAS = [
  { id: 'insumo', nome: 'Material' },
  { id: 'unidade', nome: 'Un.' },
  { id: 'compras', nome: 'Compras', mostrar: numero, num: true, maior: true },
  { id: 'ultimo_preco', nome: 'Último preço', mostrar: preco, num: true },
  { id: 'ultima_data', nome: 'Última compra', mostrar: data, maior: true },
  { id: 'ultimo_fornecedor', nome: 'Último fornecedor' },
  { id: 'minimo', nome: 'Mínimo', mostrar: preco, num: true },
  { id: 'mediana', nome: 'Mediana', mostrar: preco, num: true },
  { id: 'media', nome: 'Média', mostrar: preco, num: true },
  { id: 'maximo', nome: 'Máximo', mostrar: preco, num: true },
]
const TAMANHOS = [50, 100, 200]
const CHAVE = 'precos-por-pagina'      // a mesma escolha da tabela de preços
const tamanho = v => (TAMANHOS.includes(Number(v)) ? Number(v) : null)

export default function Insumos() {
  const { base } = usePrecos()
  const [filtros] = useFiltros()
  const [params, mudar] = useEndereco()
  const navegar = useNavigate()
  const topo = useRef(null)
  const pedida = params.get('ordem') ?? ''
  const coluna = COLUNAS.find(c => c.id === pedida.replace('-', ''))
  const ordem = coluna?.id ?? 'compras', desc = coluna ? pedida.startsWith('-') : true
  const pagina = Math.max(1, Math.trunc(Number(params.get('pag'))) || 1)
  const por = tamanho(params.get('por')) ?? tamanho(localStorage.getItem(CHAVE)) ?? 50
  const { dados, erro, carregando, repetir } = useConsulta('insumos', { p_filtros: filtros, p_ordem: ordem, p_desc: desc, p_limite: por, p_pular: (pagina - 1) * por })
  const total = dados?.total ?? 0
  const paginas = Math.max(1, Math.ceil(total / por))
  const irPara = useCallback(n => mudar(p => { n > 1 ? p.set('pag', n) : p.delete('pag') }), [mudar])
  useEffect(() => { if (dados && !carregando && !erro && pagina > paginas) irPara(paginas) }, [dados, carregando, erro, pagina, paginas, irPara])

  const ordenar = (id, d) => mudar(p => { p.set('ordem', `${d ? '-' : ''}${id}`); p.delete('pag') })
  const primeira = id => Boolean(COLUNAS.find(c => c.id === id).maior)
  function trocarPagina(n) {
    irPara(n)
    topo.current?.querySelector('.tabela-rolavel').scrollTo({ top: 0 })
    if (topo.current?.getBoundingClientRect().top < 0) topo.current.scrollIntoView()
  }
  // o detalhe abre no mesmo período da pesquisa
  const periodo = Object.entries({ inicio: filtros.inicio, fim: filtros.fim }).filter(([, v]) => v).map(([k, v]) => `&${k}=${v}`).join('')
  const endereco = l => enderecoInsumo(l.insumo_id, l.unidade) + periodo
  const Seta = desc ? ArrowDown : ArrowUp
  return (
    <>
      <div className="titulo-linha">
        <h2>Materiais</h2>
        <span className="sutil pequeno">Uma linha por material e unidade. Preços da época da compra, sem correção pelo INCC. Preços de até R$ 0,01 não entram nas contas.</span>
      </div>
      <Filtros />
      {erro ? <div className="cartao" role="alert"><p className="erro">{erro}</p><button type="button" onClick={repetir}>Tentar de novo</button></div>
        : !dados ? <Carregando linhas={7} altura={44} />
        : !total ? (
          <div className={`cartao vazio ${carregando ? 'lendo-p' : ''}`} role="status">
            <h3>Nenhum material encontrado</h3>
            <p className="sutil">Tire algum filtro ou use menos palavras.{base.inicio && ` A base tem pedidos de ${data(base.inicio)} a ${data(base.fim)}.`}</p>
          </div>
        ) : (
          <section className="tabela-p" ref={topo} aria-label="Materiais encontrados">
            <div className="barra-p">
              <b role="status">{numero(total)} {total === 1 ? 'material' : 'materiais'}</b>
              <label className="ordem-p">Ordenar por
                <select value={ordem} onChange={e => ordenar(e.target.value, primeira(e.target.value))}>{COLUNAS.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}</select>
                <BotaoIcone icone={Seta} titulo={desc ? 'Do maior para o menor' : 'Do menor para o maior'} aoClicar={() => ordenar(ordem, !desc)} />
              </label>
            </div>
            <div className={`tabela-rolavel ${carregando ? 'lendo-p' : ''}`} aria-busy={carregando} tabIndex={-1}>
              <table className="precos-p materiais-p">
                <thead>
                  <tr>
                    {COLUNAS.map(c => {
                      const ativa = c.id === ordem
                      return (
                        <th key={c.id} className={c.num ? 'num' : ''} aria-sort={ativa ? (desc ? 'descending' : 'ascending') : 'none'}>
                          <button type="button" className={ativa ? 'ativa' : ''} onClick={() => ordenar(c.id, ativa ? !desc : primeira(c.id))}>{c.nome}<Seta size={14} aria-hidden="true" /></button>
                        </th>
                      )
                    })}
                  </tr>
                </thead>
                <tbody>
                  {dados.linhas.map(l => (
                    // a linha toda abre; quem usa teclado ou leitor de tela tem o link no nome
                    <tr key={`${l.insumo_id} ${l.unidade}`} onClick={e => !e.target.closest('a') && !String(getSelection()) && navegar(endereco(l))}>
                      {COLUNAS.map(c => (
                        <td key={c.id} className={`c-${c.id} ${c.num ? 'num' : ''}`} data-rotulo={c.nome}>
                          {c.id === 'insumo' ? <Link to={endereco(l)}>{l.insumo}</Link> : c.mostrar ? c.mostrar(l[c.id]) : l[c.id] || '—'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <nav className="paginas-p" aria-label="Páginas">
              <label>Por página<select value={por} onChange={e => { localStorage.setItem(CHAVE, e.target.value); mudar(p => { p.set('por', e.target.value); p.delete('pag') }) }}>{TAMANHOS.map(n => <option key={n}>{n}</option>)}</select></label>
              <span className="sutil">{dados.linhas.length > 0 && `${numero((pagina - 1) * por + 1)} a ${numero(Math.min(total, pagina * por))} de ${numero(total)}`}</span>
              <div>
                <BotaoIcone icone={ChevronsLeft} titulo="Primeira página" disabled={pagina <= 1} aoClicar={() => trocarPagina(1)} />
                <BotaoIcone icone={ChevronLeft} titulo="Página anterior" disabled={pagina <= 1} aoClicar={() => trocarPagina(pagina - 1)} />
                <span>{numero(pagina)} de {numero(paginas)}</span>
                <BotaoIcone icone={ChevronRight} titulo="Próxima página" disabled={pagina >= paginas} aoClicar={() => trocarPagina(pagina + 1)} />
                <BotaoIcone icone={ChevronsRight} titulo="Última página" disabled={pagina >= paginas} aoClicar={() => trocarPagina(paginas)} />
              </div>
            </nav>
          </section>
        )}
    </>
  )
}
