import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowDown, ArrowLeft, ArrowUp, Equal } from 'lucide-react'
import { Carregando } from '../../comum/efeitos'
import { Filtros, TabelaPrecos, data, numero, preco, useConsulta, useEndereco, useFiltros } from '../lib'
import { voltar } from '../componentes/Filtros'
import '../visual-insumo.css'

const SO_PERIODO = ['insumo', 'obras', 'fornecedores', 'unidades', 'pedido', 'preco', 'autorizado']
const nomeUnidade = u => u || 'sem unidade'
const compras = n => `${numero(n)} ${n === 1 ? 'compra' : 'compras'}`

export default function Insumo() {
  const { id } = useParams()
  const [params] = useEndereco()
  const un = params.get('un') ?? ''
  // outro material ou outra unidade começa do zero: os números de um nunca aparecem no outro
  return <Detalhe key={`${id} ${un}`} id={Number(id)} un={un} />
}

function Detalhe({ id, un }) {
  const navegar = useNavigate()
  const [, mudarEndereco] = useEndereco()
  const [{ inicio, fim }, mudar] = useFiltros()
  const periodo = useMemo(() => ({ ...(inicio && { inicio }), ...(fim && { fim }) }), [inicio, fim])
  const existe = Number.isInteger(id) && id < 2 ** 31      // endereço digitado errado não vai ao banco
  const { dados: d, erro, carregando, repetir } = useConsulta('insumo', existe ? { p_insumo: id, p_unidade: un, p_filtros: periodo } : null)
  // tudo nesta tela troca o endereço sem criar passo novo, então voltar um passo é a pesquisa de antes
  const sair = () => (window.history.state?.idx > 0 ? navegar(-1) : navegar('/precos/insumos'))
  const unidades = d ? [un, ...(d.unidades ?? []).filter(u => u !== un)] : []
  const vazio = !existe || (!d && !carregando && !erro)
  return (
    <>
      <button type="button" className="link com-icone voltar-p" onClick={sair}><ArrowLeft size={17} />Voltar</button>
      <div className="titulo-linha">
        <h2>{d?.insumo ?? 'Material'}</h2>
        {unidades.length > 1 ? (
          <label className="unidade-p">Unidade
            <select value={un} onChange={e => mudarEndereco(p => { p.set('un', e.target.value); p.delete('pag') })}>{unidades.map(u => <option key={u} value={u}>{nomeUnidade(u)}</option>)}</select>
          </label>
        ) : d && <span className="sutil">Unidade: {nomeUnidade(un)}</span>}
      </div>
      <Filtros ocultar={SO_PERIODO} />
      {erro ? <div className="cartao" role="alert"><p className="erro">{erro}</p><button type="button" onClick={repetir}>Tentar de novo</button></div>
        : vazio ? <div className="cartao vazio"><h3>Material não encontrado</h3><p className="sutil">Volte e escolha outro.</p></div>
        : !d ? <Carregando linhas={5} altura={90} />
        : !d.compras ? (
          <div className={`cartao vazio ${carregando ? 'lendo-p' : ''}`} role="status">
            <h3>Nenhuma compra{(inicio || fim) && ' neste período'}</h3>
            {(inicio || fim) && <button type="button" onClick={() => mudar({ inicio: null, fim: null })}>Ver todo o período</button>}
          </div>
        ) : (
          <div className={carregando ? 'lendo-p' : ''} aria-busy={carregando}>
            <Indicadores d={d} id={id} un={un} />
            <section className="cartao" aria-label="Preço mês a mês">
              <h3>Preço mês a mês</h3>
              <Grafico meses={d.meses ?? []} />
            </section>
            <div className="lado-a-lado-p">
              <TabelaCurta titulo="Melhores fornecedores" explica="Do menor para o maior preço mediano. Olhe também a data: preço antigo costuma ser menor." nome="Fornecedor" itens={d.fornecedores ?? []}
                colunas={[['mediana', 'Mediana', preco], ['minimo', 'Mínimo', preco], ['ultimo_preco', 'Último', preco], ['ultima_data', 'Data', data, true], ['compras', 'Compras', numero, true]]} />
              <TabelaCurta titulo="Preço por obra" explica="Do menor para o maior preço mediano." nome="Obra" itens={d.obras ?? []}
                colunas={[['mediana', 'Mediana', preco], ['ultimo_preco', 'Último', preco], ['ultima_data', 'Data', data, true], ['compras', 'Compras', numero, true]]} />
            </div>
          </div>
        )}
      {d?.compras > 0 && !erro && (
        <>
          <h3>Compras</h3>
          <TabelaPrecos filtros={{ insumo_id: id, unidades: [un], ...periodo }} ocultar={['insumo', 'unidade']} />
        </>
      )}
    </>
  )
}

function Indicadores({ d, id, un }) {
  const itens = [
    ['Mediana', preco(d.mediana), 'metade das compras saiu por menos'], ['Mínimo', preco(d.minimo)], ['Máximo', preco(d.maximo)],
    ['Média ponderada', preco(d.media_ponderada), 'pesa a quantidade'], ['Compras', numero(d.compras)], ['Quantidade', numero(d.quantidade), nomeUnidade(un)],
  ]
  return (
    <>
      <div className="numeros-p">
        <div className="cartao ultimo-p">
          <span className="sutil">Último preço</span>
          <strong>{preco(d.ultimo_preco)}</strong>
          <span>{data(d.ultima_data)}{d.ultimo_fornecedor && ` · ${d.ultimo_fornecedor}`}</span>
          <Comparacao d={d} id={id} un={un} />
        </div>
        <dl>{itens.map(([nome, valor, nota]) => <div key={nome}><dt>{nome}</dt><dd>{valor}</dd>{nota && <small>{nota}</small>}</div>)}</dl>
      </div>
      <p className="sutil pequeno">Preços da época da compra, sem correção pelo INCC. Preços de até R$ 0,01 aparecem nas compras, mas não entram nas contas.</p>
    </>
  )
}

// Último preço contra a mediana dos 12 meses que terminam nele. Não depende do período escolhido na tela.
function Comparacao({ d, id, un }) {
  const de = d.ultima_data && d.ultimo_preco !== null && voltar(d.ultima_data, { meses: 12 })
  const { dados, erro, carregando, repetir } = useConsulta('insumo', de ? { p_insumo: id, p_unidade: un, p_filtros: { inicio: de, fim: d.ultima_data } } : null)
  if (!de) return null
  if (erro) return <small>Não consegui comparar com os últimos 12 meses. <button type="button" className="link" onClick={repetir}>Tentar de novo</button></small>
  if (carregando || !dados) return <small className="sutil">Comparando com os últimos 12 meses…</small>
  const vezes = (dados.meses ?? []).reduce((s, m) => s + m.compras, 0)      // só as que têm preço
  if (!(dados.mediana > 0) || vezes < 2) return <small className="sutil">Foi a única compra em 12 meses: não há com o que comparar.</small>
  const parte = (d.ultimo_preco - dados.mediana) / dados.mediana * 100
  const igual = Math.abs(parte) < 0.05
  const [Icone, cor] = igual ? [Equal, ''] : parte > 0 ? [ArrowUp, 'subiu'] : [ArrowDown, 'desceu']
  const quanto = Math.abs(parte).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  return (
    <div className="comparacao-p">
      <b className={cor}><Icone size={16} aria-hidden="true" />{igual ? 'Igual à mediana de 12 meses' : `${quanto}% ${parte > 0 ? 'acima' : 'abaixo'} da mediana de 12 meses`}</b>
      <small>Mediana de {preco(dados.mediana)} em {compras(vezes)}, de {data(de)} a {data(d.ultima_data)}, contando a última.</small>
    </div>
  )
}

/* ---------- Tabelas curtas (fornecedores e obras) ---------- */
// colunas: [campo, nome, mostrar, começa do maior]
function TabelaCurta({ titulo, explica, nome, itens, colunas }) {
  const [[ordem, desc], setOrdem] = useState(['mediana', false])
  const [tudo, setTudo] = useState(false)
  const lista = useMemo(() => [...itens].sort((a, b) => {
    const x = a[ordem], y = b[ordem]
    if (x == null || y == null) return (x == null) - (y == null)      // sem valor fica no fim, nos dois sentidos
    return (typeof x === 'string' ? x.localeCompare(y, 'pt-BR') : x - y) * (desc ? -1 : 1) || String(a.nome).localeCompare(String(b.nome), 'pt-BR')
  }), [itens, ordem, desc])
  const Seta = desc ? ArrowDown : ArrowUp
  const cabeca = (campo, texto, maior, num) => (
    <th key={campo} className={num ? 'num' : ''} aria-sort={ordem === campo ? (desc ? 'descending' : 'ascending') : 'none'}>
      <button type="button" className={ordem === campo ? 'ativa' : ''} onClick={() => setOrdem([campo, ordem === campo ? !desc : Boolean(maior)])}>{texto}<Seta size={14} aria-hidden="true" /></button>
    </th>
  )
  return (
    <section aria-label={titulo}>
      <h3>{titulo} <span className="sutil">({numero(itens.length)})</span></h3>
      <p className="sutil pequeno">{explica}</p>
      {!itens.length ? <p className="cartao sutil">Nada neste período.</p> : (
        <>
          <div className="tabela-rolavel">
            <table className="precos-p curta-p">
              <thead><tr>{cabeca('nome', nome)}{colunas.map(([campo, texto, , maior]) => cabeca(campo, texto, maior, campo !== 'ultima_data'))}</tr></thead>
              <tbody>
                {(tudo ? lista : lista.slice(0, 8)).map(l => (
                  <tr key={l.id}>
                    <td className="c-insumo" data-rotulo={nome}>{l.nome || '—'}</td>
                    {colunas.map(([campo, texto, mostrar]) => <td key={campo} className={campo === 'ultima_data' ? 'c-data' : `num${campo === 'mediana' ? ' forte' : ''}`} data-rotulo={texto}>{mostrar(l[campo])}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {itens.length > 8 && <button type="button" className="secundario mini mais-p" onClick={() => setTudo(!tudo)}>{tudo ? 'Mostrar só 8' : `Mostrar os ${numero(itens.length)}`}</button>}
        </>
      )}
    </section>
  )
}

/* ---------- Gráfico ---------- */
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const ordemMes = m => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1
const nomeMes = n => `${MESES[n % 12]}/${Math.floor(n / 12)}`
const PASSOS = [1, 2, 3, 6, 12, 24, 36, 60, 120]
const ALTURA = 280, M = { cima: 20, dir: 18, baixo: 28 }

// Marcas do eixo em números redondos
function eixo(menor, maior) {
  const vao = maior - menor || maior || 1
  const bruto = vao / 4, potencia = 10 ** Math.floor(Math.log10(bruto))
  const passo = [1, 2, 5, 10].map(x => x * potencia).find(x => x >= bruto * 0.999)
  const de = Math.max(0, Math.floor(menor / passo + 1e-9)), ate = Math.max(de + 1, Math.ceil(maior / passo - 1e-9))
  const casas = passo >= 1 ? 0 : Math.max(2, Math.ceil(-Math.log10(passo) - 1e-9))
  const formato = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: casas, maximumFractionDigits: casas })
  return Array.from({ length: ate - de + 1 }, (_, i) => ({ v: (de + i) * passo, texto: formato.format((de + i) * passo) }))
}

// Mediana de cada mês e a faixa do mínimo ao máximo. Mês sem compra fica vazio: só uma linha fina liga os vizinhos.
function Grafico({ meses }) {
  const caixa = useRef(null)
  const [largura, setLargura] = useState(0)
  const [marcado, setMarcado] = useState(null)
  useEffect(() => {
    const olho = new ResizeObserver(([e]) => setLargura(Math.floor(e.contentRect.width)))
    olho.observe(caixa.current)
    return () => olho.disconnect()
  }, [])
  const pontos = useMemo(() => meses.filter(m => m.mediana != null).map(m => ({ ...m, n: ordemMes(m.mes) })).sort((a, b) => a.n - b.n), [meses])
  useEffect(() => { setMarcado(null) }, [pontos])
  if (!pontos.length) return <p className="sutil" ref={caixa}>Nenhum mês com preço.</p>

  // um valor fora do comum não pode achatar o resto: a faixa é cortada no dobro da maior mediana
  const maiorMediana = Math.max(...pontos.map(p => p.mediana)), maiorPreco = Math.max(...pontos.map(p => p.maximo))
  const cortado = maiorPreco > maiorMediana * 2
  const maior = cortado ? maiorMediana * 2 : maiorPreco, menor = Math.min(...pontos.map(p => p.minimo))
  const marcas = eixo(menor < maior * 0.4 ? 0 : menor, maior)
  const base = marcas[0].v, teto = marcas.at(-1).v
  const esq = Math.max(...marcas.map(m => m.texto.length)) * 7 + 10
  const util = Math.max(40, largura - esq - M.dir)
  const primeiro = pontos[0].n, ultimo = pontos.at(-1).n, vao = ultimo - primeiro
  const x = n => esq + (vao ? (n - primeiro) / vao * util : util / 2)
  const y = v => M.cima + (1 - (Math.min(v, teto) - base) / (teto - base)) * (ALTURA - M.cima - M.baixo)
  const passo = PASSOS.find(p => vao / p * (p >= 12 ? 44 : 66) <= util) ?? 240
  const datas = Array.from({ length: vao + 1 }, (_, i) => primeiro + i).filter(n => vao < passo ? n === primeiro : n % passo === 0)

  const trechos = []      // meses seguidos
  for (const p of pontos) trechos.at(-1)?.at(-1).n === p.n - 1 ? trechos.at(-1).push(p) : trechos.push([p])
  const caminho = lista => lista.map((p, i) => `${i ? 'L' : 'M'}${x(p.n)} ${y(p.mediana)}`).join('')
  const faixa = t => `M${t.map(p => `${x(p.n)} ${y(p.maximo)}`).join('L')}L${[...t].reverse().map(p => `${x(p.n)} ${y(p.minimo)}`).join('L')}Z`
  const comPontos = vao === 0 || util / vao >= 14
  const fim = pontos.at(-1), m = marcado === null ? null : pontos[marcado]
  const frase = p => `${nomeMes(p.n)}: mediana ${preco(p.mediana)}, de ${preco(p.minimo)} a ${preco(p.maximo)}, ${compras(p.compras)}`

  function apontar(e) {
    const px = e.clientX - caixa.current.getBoundingClientRect().left
    let perto = 0
    pontos.forEach((p, i) => { if (Math.abs(x(p.n) - px) < Math.abs(x(pontos[perto].n) - px)) perto = i })
    setMarcado(perto)
  }
  function tecla(e) {
    const atual = marcado ?? pontos.length - 1
    const novo = { ArrowLeft: atual - 1, ArrowDown: atual - 1, ArrowRight: atual + 1, ArrowUp: atual + 1, PageDown: atual - 12, PageUp: atual + 12, Home: 0, End: pontos.length - 1 }[e.key]
    if (e.key === 'Escape') return setMarcado(null)
    if (novo === undefined) return
    e.preventDefault()
    setMarcado(Math.max(0, Math.min(pontos.length - 1, novo)))
  }
  return (
    <>
      <div className="legenda-p">
        <span><i />Mediana do mês</span><span><i className="faixa" />Do mínimo ao máximo</span>
        {trechos.length > 1 && <span><i className="falta" />Meses sem compra</span>}
      </div>
      <div ref={caixa} className="grafico-p" style={{ height: ALTURA }} role="slider" tabIndex={0} aria-label="Preço mês a mês. Use as setas para mudar o mês."
        aria-valuemin={0} aria-valuemax={pontos.length - 1} aria-valuenow={marcado ?? pontos.length - 1} aria-valuetext={frase(m ?? fim)}
        onPointerMove={apontar} onPointerDown={apontar} onPointerLeave={e => e.pointerType === 'mouse' && setMarcado(null)}
        onFocus={e => e.target.matches(':focus-visible') && setMarcado(v => v ?? pontos.length - 1)} onBlur={() => setMarcado(null)} onKeyDown={tecla}>
        {largura > 0 && (
          <svg width={largura} height={ALTURA} aria-hidden="true">
            {marcas.map(({ v, texto }) => <g key={v}><line className="grade" x1={esq} x2={esq + util} y1={y(v)} y2={y(v)} /><text x={esq - 8} y={y(v) + 4} textAnchor="end">{texto}</text></g>)}
            {datas.map(n => <text key={n} x={x(n)} y={ALTURA - 8} textAnchor={vao && x(n) > esq + util - 20 ? 'end' : 'middle'}>{passo >= 12 && vao >= passo ? Math.floor(n / 12) : nomeMes(n)}</text>)}
            {trechos.map(t => (t.length > 1
              ? <path key={t[0].n} className="faixa" d={faixa(t)} />
              : <rect key={t[0].n} className="faixa" x={x(t[0].n) - 3} width={6} y={y(t[0].maximo)} height={Math.max(0, y(t[0].minimo) - y(t[0].maximo))} rx={2} />))}
            {trechos.slice(1).map((t, i) => <path key={t[0].n} className="falta" d={caminho([trechos[i].at(-1), t[0]])} />)}
            {trechos.map(t => t.length > 1 && <path key={t[0].n} className="mediana" d={caminho(t)} />)}
            {m && <line className="mira" x1={x(m.n)} x2={x(m.n)} y1={M.cima} y2={ALTURA - M.baixo} />}
            {pontos.filter(p => comPontos || p === fim || p === m || trechos.some(t => t.length === 1 && t[0] === p)).map(p => <circle key={p.n} cx={x(p.n)} cy={y(p.mediana)} r={p === m ? 5.5 : comPontos || p === fim ? 4 : 3} />)}
            {!m && <text className="valor" x={Math.min(x(fim.n) + 6, largura - 4)} y={Math.max(13, y(fim.mediana) - 10)} textAnchor={vao ? 'end' : 'middle'}>{preco(fim.mediana)}</text>}
          </svg>
        )}
        {m && (
          <div className="dica-p" aria-hidden="true" style={{ left: Math.max(92, Math.min(largura - 92, x(m.n))), ...(y(m.mediana) > ALTURA / 2 ? { top: M.cima } : { bottom: M.baixo + 6 }) }}>
            <span>{nomeMes(m.n)}</span><b>{preco(m.mediana)}</b><span>de {preco(m.minimo)} a {preco(m.maximo)}</span><span>{compras(m.compras)}</span>
          </div>
        )}
      </div>
      {cortado && <p className="sutil pequeno">A faixa foi cortada em {preco(teto)}. O maior preço foi {preco(maiorPreco)}; a tabela mostra os valores inteiros.</p>}
      <details>
        <summary>Ver em tabela</summary>
        <div className="tabela-rolavel baixa">
          <table>
            <thead><tr><th>Mês</th><th className="num">Compras</th><th className="num">Mínimo</th><th className="num">Mediana</th><th className="num">Máximo</th></tr></thead>
            <tbody>{[...pontos].reverse().map(p => <tr key={p.n}><td>{nomeMes(p.n)}</td><td className="num">{numero(p.compras)}</td><td className="num">{preco(p.minimo)}</td><td className="num">{preco(p.mediana)}</td><td className="num">{preco(p.maximo)}</td></tr>)}</tbody>
          </table>
        </div>
      </details>
    </>
  )
}
