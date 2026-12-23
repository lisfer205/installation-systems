import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, msgErro } from '../lib/supabase'
import { brl, brl0, num, porNumero } from '../lib/util'
import { Carregando } from '../../comum/efeitos'
import '../visual-obras.css'

// Resumo da obra: custo de material e de mão de obra por apropriação, por m² e por unidade,
// para as apropriações principais (o "grupo macro" das planilhas) e para todas.
// Mão de obra = serviços e contratos + equipe própria, como a coluna "Mão de obra" do resumo das planilhas.
const GRUPOS = {
  principais: { nome: 'Apropriações principais', explica: 'Vistorias, custos administrativos, elétrica, sistemas, SPDA, hidrossanitárias e incêndio. É o grupo macro de instalações do resumo das planilhas.' },
  todas: { nome: 'Apropriações gerais', explica: 'Todas as apropriações: o orçamento completo de instalações.' },
}
const LIMITE = 15

export default function Resumo({ rev }) {
  const [dados, setDados] = useState(null)
  const [erro, setErro] = useState('')
  const [grupo, setGrupo] = useState('principais')

  useEffect(() => {
    Promise.all([
      supabase.from('apropriacoes_calc').select('id,numero,nome,disciplina_id,padrao_id,situacao,material,servico,mao_obra,total').eq('revisao_id', rev.id),
      supabase.from('apropriacoes_padrao').select('id,principal'),
      supabase.from('disciplinas').select('id,numero,nome'),
    ]).then(([a, p, d]) => {
      const e = a.error || p.error || d.error
      if (e) return setErro(msgErro(e))
      const principais = new Set(p.data.filter(x => x.principal).map(x => x.id))
      const linhas = a.data.map(x => ({ ...x, mat: +x.material, mo: +x.servico + +x.mao_obra, total: +x.total, principal: principais.has(x.padrao_id) })).sort(porNumero)
      setDados({ linhas, disciplinas: d.data })
    })
  }, [rev.id, rev.total])

  const area = +rev.area_construida || 0, uh = +rev.aptos || 0
  const visao = useMemo(() => {
    if (!dados) return null
    const doGrupo = dados.linhas.filter(l => grupo === 'todas' || l.principal)
    const porDisc = new Map()
    for (const l of doGrupo) {
      const d = porDisc.get(l.disciplina_id) ?? { chave: l.disciplina_id, mat: 0, mo: 0 }
      d.mat += l.mat; d.mo += l.mo; porDisc.set(l.disciplina_id, d)
    }
    const disc = [...porDisc.values()].map(d => {
      const x = dados.disciplinas.find(y => y.id === d.chave)
      return { ...d, numero: x?.numero ?? 99, rotulo: x ? `${x.numero} ${x.nome}` : 'Sem disciplina', total: d.mat + d.mo }
    })
    return { doGrupo, disc }
  }, [dados, grupo])

  if (erro) return <p className="erro">{erro}</p>
  if (!dados) return <Carregando linhas={3} altura={130} />
  const soma = ls => ls.reduce((s, l) => ({ mat: s.mat + l.mat, mo: s.mo + l.mo, total: s.total + l.total }), { mat: 0, mo: 0, total: 0 })
  const geral = soma(dados.linhas), princ = soma(dados.linhas.filter(l => l.principal))
  const { doGrupo, disc } = visao
  const totalGrupo = grupo === 'todas' ? geral.total : princ.total
  const comValor = doGrupo.filter(l => l.total > 0)
  const porM2 = v => (area > 0 ? brl0(v / area) : '—'), porUH = v => (uh > 0 ? brl0(v / uh) : '—')

  return (
    <div className="resumo">
      <div className="resumo-filtro">
        <div className="segmentos" role="group" aria-label="Quais apropriações mostrar">
          {Object.entries(GRUPOS).map(([k, g]) => <button type="button" key={k} className={grupo === k ? 'ligado' : ''} aria-pressed={grupo === k} onClick={() => setGrupo(k)}>{g.nome}</button>)}
        </div>
      </div>
      <Bloco key={grupo} titulo={GRUPOS[grupo].nome} explica={GRUPOS[grupo].explica} v={grupo === 'todas' ? geral : princ} geral={grupo === 'todas' ? 0 : geral.total} area={area} uh={uh} />
      {(!area || !uh) && <p className="aviso-linha pequeno">Para ver o custo por m² e por unidade, preencha {!area && 'a área total construída'}{!area && !uh && ' e '}{!uh && 'o número de apartamentos'} em <Link to={`/orcai/obras/${rev.obra_id}/dados`}>Dados da obra</Link>.</p>}

      <div className="resumo-graficos">
        <Barras titulo="Custo por apropriação" itens={comValor.map(l => ({ chave: l.id, rotulo: `${l.numero} ${l.nome}`, mat: l.mat, mo: l.mo, total: l.total }))}
          limite={LIMITE} totalGrupo={totalGrupo} area={area} uh={uh} />
        <Barras titulo="Custo por disciplina" itens={disc.filter(d => d.total > 0)} totalGrupo={totalGrupo} area={area} uh={uh} />
      </div>

      <div className="cartao">
        <h3>Apropriações</h3>
        <div className="tabela-rolavel">
          <table className="tabela-resumo">
            <thead><tr><th>Nº</th><th>Apropriação</th><th className="num">Material</th><th className="num" title="Serviços e contratos + equipe própria">Mão de obra</th><th className="num">Total</th><th className="num">Por m²</th><th className="num">Por unidade</th><th className="num" title={grupo === 'todas' ? 'Parte do total da obra' : 'Parte do total das principais'}>%</th></tr></thead>
            <tbody>{comValor.map(l => (
              <tr key={l.id}>
                <td>{l.numero}</td>
                <td><Link to={`/orcai/obras/${rev.obra_id}/levantamento/${l.numero}`}>{l.nome}</Link>{grupo === 'todas' && l.principal && <span className="selo">principal</span>}</td>
                <td className="num">{brl(l.mat)}</td><td className="num">{brl(l.mo)}</td><td className="num forte">{brl(l.total)}</td>
                <td className="num">{porM2(l.total)}</td><td className="num">{porUH(l.total)}</td>
                <td className="num">{totalGrupo > 0 ? `${num(l.total / totalGrupo * 100, 1)}%` : '—'}</td>
              </tr>
            ))}</tbody>
            <tfoot>{(() => { const t = soma(doGrupo); return (
              <tr><td /><td>Total {grupo === 'todas' ? 'geral' : 'das principais'}</td><td className="num">{brl(t.mat)}</td><td className="num">{brl(t.mo)}</td><td className="num">{brl(t.total)}</td><td className="num">{porM2(t.total)}</td><td className="num">{porUH(t.total)}</td><td className="num">100%</td></tr>
            ) })()}</tfoot>
          </table>
        </div>
        {doGrupo.length > comValor.length && <p className="sutil pequeno">{doGrupo.length - comValor.length} apropriações sem valor não aparecem.</p>}
      </div>
    </div>
  )
}

function Bloco({ titulo, explica, v, geral, area, uh }) {
  return (
    <section className="cartao resumo-bloco">
      <h3>{titulo}</h3>
      <p className="sutil pequeno">{explica}</p>
      <div className="resumo-total" title={brl(v.total)}>{brl0(v.total)}{geral > 0 && <span className="sutil">{num(v.total / geral * 100, 1)}% do total geral</span>}</div>
      <dl className="resumo-numeros">
        <div><dt>Por m²</dt><dd>{area > 0 ? brl0(v.total / area) : '—'}</dd></div>
        <div><dt>Por unidade</dt><dd>{uh > 0 ? brl0(v.total / uh) : '—'}</dd></div>
        <div><dt><span className="chave-cor material" />Material</dt><dd>{brl0(v.mat)}</dd></div>
        <div><dt><span className="chave-cor mo" />Mão de obra</dt><dd>{brl0(v.mo)}</dd></div>
      </dl>
    </section>
  )
}

const compacto = v => (v >= 1e6 ? `R$ ${num(v / 1e6, 2)} mi` : v >= 1e3 ? `R$ ${num(v / 1e3, 0)} mil` : brl0(v))

// Barras deitadas, material + mão de obra empilhados, do maior para o menor.
function Barras({ titulo, itens, limite, totalGrupo, area, uh }) {
  const [todas, setTodas] = useState(false)
  const [ativa, setAtiva] = useState(null)
  const ordem = [...itens].sort((a, b) => b.total - a.total)
  const mostra = limite && !todas ? ordem.slice(0, limite) : ordem
  const maior = ordem[0]?.total || 1
  return (
    <section className="cartao barras">
      <div className="barras-topo">
        <h3>{titulo}</h3>
        <div className="legenda" aria-hidden="true"><span><span className="chave-cor material" />Material</span><span><span className="chave-cor mo" />Mão de obra</span></div>
      </div>
      {!mostra.length && <p className="sutil">Nada lançado ainda.</p>}
      <ul onPointerLeave={() => setAtiva(null)}>
        {mostra.map(i => {
          const parte = totalGrupo > 0 ? `${num(i.total / totalGrupo * 100, 1)}%` : ''
          const descricao = `${i.rotulo}: total ${brl0(i.total)}, material ${brl0(i.mat)}, mão de obra ${brl0(i.mo)}`
          return (
            <li key={i.chave} tabIndex={0} aria-label={descricao} className={ativa === i.chave ? 'ativa' : ''}
              onPointerEnter={() => setAtiva(i.chave)} onFocus={() => setAtiva(i.chave)} onBlur={() => setAtiva(null)}>
              <span className="barra-nome" title={i.rotulo}>{i.rotulo}</span>
              <span className="barra-trilho">
                <span className="barra" style={{ width: `${(i.total / maior) * 100}%` }}>
                  {i.mat > 0 && <span className="seg material" style={{ flexGrow: i.mat }} />}
                  {i.mo > 0 && <span className="seg mo" style={{ flexGrow: i.mo }} />}
                </span>
                <span className="barra-valor">{compacto(i.total)}</span>
              </span>
              {ativa === i.chave && (
                <span className="dica" role="tooltip">
                  <b>{brl(i.total)}</b> <span className="sutil">{i.rotulo}{parte && ` · ${parte}`}</span>
                  <span className="dica-linha"><span className="traco material" /><b>{brl(i.mat)}</b> <span className="sutil">material</span></span>
                  <span className="dica-linha"><span className="traco mo" /><b>{brl(i.mo)}</b> <span className="sutil">mão de obra</span></span>
                  {(area > 0 || uh > 0) && <span className="sutil">{area > 0 && `${brl0(i.total / area)}/m²`}{area > 0 && uh > 0 && ' · '}{uh > 0 && `${brl0(i.total / uh)}/unidade`}</span>}
                </span>
              )}
            </li>
          )
        })}
      </ul>
      {limite && ordem.length > limite && <button type="button" className="secundario" onClick={() => setTodas(!todas)}>{todas ? `Mostrar só as ${limite} maiores` : `Mostrar todas as ${ordem.length}`}</button>}
    </section>
  )
}
