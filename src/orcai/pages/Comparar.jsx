import { Fragment, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowDown, ArrowUp, ChevronDown, Equal, Minus, Search } from 'lucide-react'
import { supabase, msgErro } from '../lib/supabase'
import { brl, buscarTudo, mesAno, normalizar, num, porNumero } from '../lib/util'
import { Chave } from '../../comum/ui'
import { Carregando } from '../../comum/efeitos'
import '../visual-obras.css'
import '../comparar.css'

// Compara cada apropriação desta obra com a mesma apropriação das outras obras:
// custo por apartamento, por m² ou total. A referência é a mediana das outras (uma obra fora da curva não puxa o valor).
const MEDIDAS = {
  apto: { nome: 'Por apartamento', curto: '/apto', falta: 'o número de apartamentos', divide: r => +r.aptos || 0 },
  m2: { nome: 'Por m²', curto: '/m²', falta: 'a área total construída', divide: r => +r.area_construida || 0 },
  total: { nome: 'Custo total', curto: '', falta: '', divide: () => 1 },
}
const FAIXAS = {
  muito_acima: { nome: 'Muito acima', explica: 'mais de 30% acima', icone: ArrowUp, de: .3 },
  acima: { nome: 'Acima', explica: 'de 10% a 30% acima', icone: ArrowUp, de: .1 },
  perto: { nome: 'Perto', explica: 'até 10% para mais ou para menos', icone: Equal, de: -.1 },
  abaixo: { nome: 'Abaixo', explica: 'mais de 10% abaixo', icone: ArrowDown, de: -Infinity },
  sem: { nome: 'Sem comparação', explica: 'nenhuma outra obra tem valor', icone: Minus },
}
const faixa = d => (d == null ? 'sem' : Object.keys(FAIXAS).find(k => d >= FAIXAS[k].de - 1e-9))
const mediana = ls => {
  if (!ls.length) return null
  const o = [...ls].sort((a, b) => a - b), m = o.length >> 1
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2
}
// a mesma apropriação: a da lista padrão ou, nas que só existem numa obra, o nome dentro da disciplina
const chaveApr = a => (a.padrao_id ? `p${a.padrao_id}` : `${a.disciplina_id}:${normalizar(a.nome)}`)
const comSinal = v => `${v > 0 ? '+' : v < 0 ? '−' : ''}${num(Math.abs(v) * 100, 0)}%`

export default function Comparar({ rev }) {
  const [dados, setDados] = useState(null)
  const [erro, setErro] = useState('')
  const [fora, setFora] = useState(() => new Set())      // obras tiradas da comparação
  const [medida, setMedida] = useState(+rev.aptos > 0 ? 'apto' : +rev.area_construida > 0 ? 'm2' : 'total')
  const [corrige, setCorrige] = useState(true)
  const [filtro, setFiltro] = useState('todas')
  const [ordem, setOrdem] = useState('impacto')
  const [texto, setTexto] = useState('')
  const [busca, setBusca] = useSearchParams()
  const aberta = busca.get('apr')
  const abrir = n => setBusca(n ? { apr: n } : {}, { replace: true })

  useEffect(() => {
    Promise.all([
      supabase.from('revisoes_calc').select('id,obra_id,numero,obra,ativa,mes_incc,indice_incc,area_construida,aptos').order('obra').order('numero')
        .then(({ data, error }) => { if (error) throw error; return data }),
      buscarTudo(() => supabase.from('apropriacoes_calc').select('id,revisao_id,padrao_id,disciplina_id,numero,nome,material,servico,mao_obra,total').gt('total', 0).order('id')),
    ]).then(([revs, aprs]) => {
      const obras = [...new Map(revs.map(r => [r.obra_id, r])).values()].filter(r => r.ativa && r.obra_id !== rev.obra_id)   // só a revisão mais nova
      const porRev = new Map()
      for (const a of aprs) {
        if (!porRev.has(a.revisao_id)) porRev.set(a.revisao_id, new Map())
        porRev.get(a.revisao_id).set(chaveApr(a), { ...a, mat: +a.material, mo: +a.servico + +a.mao_obra, total: +a.total })
      }
      setDados({ obras: obras.filter(o => porRev.has(o.id)), porRev })
    }).catch(e => setErro(msgErro(e)))
  }, [rev.id, rev.obra_id, rev.total])

  const M = MEDIDAS[medida]
  const linhas = useMemo(() => {
    if (!dados) return []
    const usadas = dados.obras.filter(o => !fora.has(o.id) && M.divide(o) > 0)
    const meu = M.divide(rev)
    const valor = (o, a) => {
      const f = (corrige ? rev.indice_incc / o.indice_incc : 1) / M.divide(o)
      return { obra: o, a, mat: a.mat * f, mo: a.mo * f, v: a.total * f }
    }
    return [...(dados.porRev.get(rev.id)?.values() ?? [])].map(a => {
      const chave = chaveApr(a)
      const outras = usadas.filter(o => dados.porRev.get(o.id).has(chave)).map(o => valor(o, dados.porRev.get(o.id).get(chave)))
      const eu = meu > 0 ? valor(rev, a) : null
      const ref = mediana(outras.map(x => x.v))
      const dif = eu && ref ? eu.v / ref - 1 : null
      return { ...a, eu, outras, ref, dif, faixa: faixa(dif), impacto: dif == null ? 0 : (eu.v - ref) * meu }
    }).sort(porNumero)
  }, [dados, fora, M, corrige, rev])

  if (erro) return <p className="erro">{erro}</p>
  if (!dados) return <Carregando linhas={3} altura={130} />
  if (!dados.obras.length) return <div className="cartao vazio"><p>Ainda não há outra obra com orçamento para comparar.</p></div>

  const palavras = normalizar(texto).split(' ').filter(Boolean)
  const contagem = Object.fromEntries(Object.keys(FAIXAS).map(k => [k, linhas.filter(l => l.faixa === k).length]))
  const vistas = linhas.filter(l => (filtro === 'todas' || l.faixa === filtro) && palavras.every(p => normalizar(`${l.numero} ${l.nome}`).includes(p)))
  if (ordem === 'impacto') vistas.sort((a, b) => b.impacto - a.impacto)
  if (ordem === 'percentual') vistas.sort((a, b) => (b.dif ?? -9) - (a.dif ?? -9))
  const semDado = medida !== 'total' && !(M.divide(rev) > 0)
  const obrasSemDado = dados.obras.filter(o => !(M.divide(o) > 0))
  const trocar = id => setFora(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })

  return (
    <div className="resumo comparar">
      <div className="linha comparar-controles">
        <div className="segmentos" role="group" aria-label="Medida da comparação">
          {Object.entries(MEDIDAS).map(([k, m]) => <button type="button" key={k} className={medida === k ? 'ligado' : ''} aria-pressed={medida === k} onClick={() => setMedida(k)}>{m.nome}</button>)}
        </div>
        <label className="comparar-ordem">Ordem
          <select value={ordem} onChange={e => setOrdem(e.target.value)}>
            <option value="impacto">Maior diferença em R$</option><option value="percentual">Maior diferença em %</option><option value="numero">Número da apropriação</option>
          </select>
        </label>
        <Chave ligado={corrige} aoMudar={setCorrige} rotulo={`Corrigir pelo INCC até ${mesAno(rev.mes_incc)}`} />
      </div>
      <details className="comparar-obras">
        <summary>Comparando com {num(dados.obras.length - fora.size, 0)} de {num(dados.obras.length, 0)} obras <span className="sutil">(clique para escolher)</span></summary>
        <div className="chips">{dados.obras.map(o => <button type="button" key={o.id} className={`chip ${fora.has(o.id) ? '' : 'ligado'}`} aria-pressed={!fora.has(o.id)} onClick={() => trocar(o.id)}>{o.obra}</button>)}</div>
        <div className="linha">
          <button type="button" className="secundario mini" onClick={() => setFora(new Set())}>Marcar todas</button>
          <button type="button" className="secundario mini" onClick={() => setFora(new Set(dados.obras.map(o => o.id)))}>Desmarcar todas</button>
        </div>
      </details>
      {semDado && <p className="aviso">Para comparar {M.nome.toLowerCase()}, preencha {M.falta} em <Link to={`/orcai/obras/${rev.obra_id}/dados`}>Dados da obra</Link>.</p>}
      {!semDado && obrasSemDado.length > 0 && <p className="sutil pequeno">Fora desta medida, por faltar {M.falta}: {obrasSemDado.map(o => o.obra).join(', ')}.</p>}
      {medida === 'total' && <p className="sutil pequeno">O custo total depende do tamanho da obra. Para saber se está caro, use por apartamento ou por m².</p>}

      <div className="linha">
        <div className="busca-base"><Search size={18} aria-hidden="true" /><input className="busca" value={texto} onChange={e => setTexto(e.target.value)} placeholder="Procurar apropriação por número ou nome…" aria-label="Procurar apropriação" /></div>
      </div>
      <div className="chips">
        <button type="button" className={`chip ${filtro === 'todas' ? 'ligado' : ''}`} onClick={() => setFiltro('todas')}>Todas ({num(linhas.length, 0)})</button>
        {Object.entries(FAIXAS).map(([k, f]) => <button type="button" key={k} title={f.explica} className={`chip ${filtro === k ? 'ligado' : ''}`} onClick={() => setFiltro(k)}>{f.nome} ({num(contagem[k], 0)})</button>)}
      </div>

      <div className="tabela-rolavel">
        <table className="tabela-resumo tabela-comparar">
          <thead><tr>
            <th>Nº</th><th>Apropriação</th><th className="num">Total</th><th className="num">Esta obra{M.curto && ` (${M.curto})`}</th>
            <th className="num" title="Valor do meio entre as outras obras: metade custa mais, metade custa menos">Mediana das outras</th>
            <th className="num" title="Menor e maior valor entre as outras obras">Menor e maior</th><th className="num">Diferença</th>
            <th className="num" title="Quanto esta obra gasta a mais ou a menos do que gastaria na mediana">Diferença em R$</th><th>Situação</th><th />
          </tr></thead>
          <tbody>{vistas.map(l => {
            const F = FAIXAS[l.faixa], vs = l.outras.map(x => x.v), sim = aberta === l.numero
            return (
              <Fragment key={l.id}>
                <tr className={sim ? 'aberta' : ''}>
                  <td>{l.numero}</td>
                  <td><button type="button" className="comparar-nome" aria-expanded={sim} onClick={() => abrir(sim ? null : l.numero)}>{l.nome}</button></td>
                  <td className="num">{brl(l.total)}</td><td className="num forte">{l.eu ? brl(l.eu.v) : '—'}</td>
                  <td className="num">{l.ref == null ? '—' : brl(l.ref)}<span className="sutil pequeno bloco">{num(vs.length, 0)} {vs.length === 1 ? 'obra' : 'obras'}</span></td>
                  <td className="num">{vs.length ? <>{brl(Math.min(...vs))}<span className="bloco">{brl(Math.max(...vs))}</span></> : '—'}</td>
                  <td className="num forte">{l.dif == null ? '—' : comSinal(l.dif)}</td>
                  <td className="num">{l.dif == null ? '—' : `${l.impacto > 0 ? '+' : ''}${brl(l.impacto)}`}</td>
                  <td><span className={`situacao-comp ${l.faixa}`} title={F.explica}><F.icone size={14} aria-hidden="true" />{F.nome}</span></td>
                  <td className="fim"><button type="button" className="icone" aria-label={`${sim ? 'Fechar' : 'Ver'} obra por obra: ${l.nome}`} onClick={() => abrir(sim ? null : l.numero)}><ChevronDown size={17} className={sim ? 'virada' : ''} /></button></td>
                </tr>
                {sim && <tr className="detalhe"><td colSpan={10}><Detalhe l={l} rev={rev} M={M} corrige={corrige} /></td></tr>}
              </Fragment>
            )
          })}</tbody>
        </table>
      </div>
      {!vistas.length && <p className="sutil">Nenhuma apropriação neste filtro.</p>}
      <p className="sutil pequeno">Só entram valores maiores que zero. {corrige ? `Os valores das outras obras foram levados pelo INCC até ${mesAno(rev.mes_incc)}.` : 'Os valores estão na data de cada orçamento, sem correção pelo INCC.'} O nome da apropriação é o mesmo, mas o escopo pode variar de uma obra para outra: abra o detalhe antes de concluir.</p>
    </div>
  )
}

// Obra por obra, da mais cara para a mais barata, com material e mão de obra separados
function Detalhe({ l, rev, M, corrige }) {
  const todas = [...(l.eu ? [l.eu] : []), ...l.outras].sort((a, b) => b.v - a.v)
  const maior = todas[0]?.v || 1
  return (
    <div className="barras comparar-detalhe">
      <div className="barras-topo">
        <h3>{l.numero} {l.nome}: {M.nome.toLowerCase()}</h3>
        <div className="legenda" aria-hidden="true"><span><span className="chave-cor material" />Material</span><span><span className="chave-cor mo" />Mão de obra</span></div>
      </div>
      {!l.outras.length && <p className="sutil">Nenhuma outra obra marcada tem valor nesta apropriação.</p>}
      <div className="tabela-rolavel">
        <table>
          <thead><tr><th>Obra</th><th className="col-barra"><span className="so-leitor">Gráfico</span></th><th className="num">Valor{M.curto && ` ${M.curto}`}</th><th className="num">Material</th><th className="num">Mão de obra</th><th className="num" title="Valor do orçamento, sem correção">Total no orçamento</th><th>INCC</th></tr></thead>
          <tbody>{todas.map(x => {
            const esta = x.obra.id === rev.id
            return (
              <tr key={x.obra.id} className={esta ? 'esta-obra' : ''}>
                <td><Link to={`/orcai/obras/${x.obra.obra_id}/levantamento/${x.a.numero}`} title="Abrir esta apropriação no levantamento da obra">{x.obra.obra}</Link>{esta && <span className="selo">esta obra</span>}</td>
                <td className="col-barra" title={`Material ${brl(x.mat)} · Mão de obra ${brl(x.mo)}`}>
                  <span className="barra" style={{ width: `${x.v / maior * 100}%` }}>
                    {x.mat > 0 && <span className="seg material" style={{ flexGrow: x.mat }} />}{x.mo > 0 && <span className="seg mo" style={{ flexGrow: x.mo }} />}
                  </span>
                </td>
                <td className="num forte">{brl(x.v)}</td><td className="num">{brl(x.mat)}</td><td className="num">{brl(x.mo)}</td><td className="num">{brl(x.a.total)}</td><td className="sutil">{mesAno(x.obra.mes_incc)}</td>
              </tr>
            )
          })}</tbody>
        </table>
      </div>
      {corrige && <p className="sutil pequeno">Valor, material e mão de obra corrigidos pelo INCC até {mesAno(rev.mes_incc)}.</p>}
    </div>
  )
}
