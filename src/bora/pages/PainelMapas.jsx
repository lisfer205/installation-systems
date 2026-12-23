import { useState } from 'react'
import { X } from 'lucide-react'
import { useBora } from '../lib/dados'
import { ESTADOS, br, contagemBi, eixoMeses, escolhidosBi, linhasBi, ordemBi, rotuloMes } from '../lib/regras'
import { Filtro } from '../components/Filtros'
import { Barras, Legenda, Pedaco, useDica } from '../components/Graficos'
import '../visual-painel.css'

const COR = { [ESTADOS[0]]: 'bi1', [ESTADOS[1]]: 'bi2', [ESTADOS[2]]: 'bi3' }
const FILTROS = [['obra', 'Obra', 'Todas'], ['disciplina', 'Disciplina', 'Todas'], ['responsavel', 'Responsável', 'Todos'], ['tipo', 'Tipo do mapa', 'Todas']]
const mesmo = (a, b) => a[0] === b[0] && a[1] === b[1]

// Clicar escolhe só aquele pedaço (de novo, limpa); com Shift, soma ou tira da escolha
const trocar = (pontos, ponto, shift) => {
  const tem = pontos.some(p => mesmo(p, ponto))
  if (shift) return tem ? pontos.filter(p => !mesmo(p, ponto)) : [...pontos, ponto]
  return tem && pontos.length === 1 ? [] : [ponto]
}

// B.I. dos mapas: indicadores e dois gráficos que filtram ao clicar
export default function PainelMapas() {
  const { demandas, categoriaMapas, obraDe, nomeDe, hoje } = useBora()
  const [f, setF] = useState({})
  const [pontos, setPontos] = useState({ obra: [], mes: [] })
  const todos = linhasBi(demandas.filter(e => e.categoria === categoriaMapas), obraDe, nomeDe)
  if (!todos.length) return <p className="cartao">Nenhuma demanda na categoria {categoriaMapas} ainda.</p>

  const itens = todos.filter(i => FILTROS.every(([k]) => !f[k]?.length || f[k].includes(i[k])))
  const existe = (conta, p) => Boolean(conta[p[0]]?.[p[1]])       // uma escolha que sumiu com os filtros não vale mais
  const porObra = contagemBi(itens, 'obra')
  const escolhaObra = pontos.obra.filter(p => existe(porObra, p))
  const daObra = escolhidosBi(itens, 'obra', escolhaObra)
  const porMes = contagemBi(daObra, 'mes')
  const escolhaMes = pontos.mes.filter(p => existe(porMes, p))
  const escolhidos = escolhidosBi(daObra, 'mes', escolhaMes)
  const n = teste => itens.filter(teste).length
  const executados = n(i => i.estado === 'Executado')
  // os pedaços de uma barra ou coluna
  const partes = (conta, valor, eixo, escolha) => ESTADOS.filter(s => conta[valor]?.[s]).map(s => {
    const { mapas, atrasados } = conta[valor][s]
    return {
      n: mapas, cor: COR[s], apagado: escolha.length > 0 && !escolha.some(p => mesmo(p, [valor, s])),
      texto: `${valor} · ${s}: ${mapas} mapa${mapas > 1 ? 's' : ''}${atrasados ? ` (${atrasados} atrasado${atrasados > 1 ? 's' : ''})` : ''}`,
      aoClicar: shift => setPontos(x => ({ ...x, [eixo]: trocar(escolha, [valor, s], shift) })),
    }
  })
  const total = o => Object.values(porObra[o]).reduce((s, c) => s + c.mapas, 0)
  return (
    <>
      <div className="filtros">
        {FILTROS.map(([k, rotulo, vazio]) => (
          <Filtro key={k} rotulo={rotulo} vazio={vazio} opcoes={[...new Set(todos.map(i => i[k]))].sort((a, b) => a.localeCompare(b, 'pt-BR'))} escolhidos={f[k] ?? []} aoMudar={v => setF(x => ({ ...x, [k]: v }))} />
        ))}
      </div>
      {!itens.length ? <p className="cartao">Nenhum mapa com esses filtros.</p> : (
        <>
          <div className="medidas cascata">
            {[['Mapas', itens.length, 'Sem os cancelados.'], ['Executados', `${executados} (${Math.round(100 * executados / itens.length)}%)`, 'Status Concluída.'],
              ['Em andamento', n(i => i.estado === 'Em andamento'), 'Em Andamento, Em Revisão e Bloqueada.'], ['Não iniciados', n(i => i.estado === 'Não iniciado')],
              ['Atrasados', n(i => i.atrasado), 'Não executados com o prazo vencido.', n(i => i.atrasado) > 0]].map(([rotulo, valor, dica, quente]) => <div key={rotulo} title={dica} className={quente ? 'cor-vermelho quente' : undefined}><span>{rotulo}</span><b>{valor}</b></div>)}
          </div>
          <div className="dica-escolha">
            <p className="sutil pequeno">Clique numa barra para filtrar o resto da tela; clique de novo (ou num espaço vazio) para limpar. Com Shift, escolhe mais de uma.</p>
            {(escolhaObra.length > 0 || escolhaMes.length > 0) && <button type="button" className="secundario com-icone" onClick={() => setPontos({ obra: [], mes: [] })}><X size={15} /> Limpar escolha</button>}
          </div>
          <Legenda itens={ESTADOS.map(s => [s, COR[s]])} />
          <div className="duas-colunas largas">
            <section onClick={() => setPontos(x => ({ ...x, obra: [] }))}>
              <h3>Por obra</h3>
              <Barras linhas={Object.keys(porObra).sort((a, b) => total(b) - total(a) || a.localeCompare(b, 'pt-BR')).map(o => ({ nome: o, partes: partes(porObra, o, 'obra', escolhaObra) }))} />
            </section>
            <section onClick={() => setPontos(x => ({ ...x, mes: [] }))}>
              <h3>Por mês do prazo</h3>
              {escolhaObra.length > 0 && <p className="sutil pequeno">Mostrando só o que foi escolhido em “Por obra”.</p>}
              <Colunas eixo={eixoMeses(daObra.filter(i => i.prazo).map(i => i.prazo), hoje)} atual={rotuloMes(hoje)} partes={m => partes(porMes, m, 'mes', escolhaMes)} />
            </section>
          </div>
          <h3>{escolhaObra.length || escolhaMes.length ? `Mapas escolhidos (${escolhidos.length})` : 'Mapas'}</h3>
          <Tabela itens={escolhidos} />
          <p className="sutil pequeno">Atrasado = não executado e com o prazo vencido. Bloqueada e Em Revisão contam como em andamento.</p>
        </>
      )}
    </>
  )
}

// O que está à esquerda do mês atual e não foi executado está atrasado.
function Colunas({ eixo, atual, partes }) {
  const [dica, balao] = useDica()
  const colunas = eixo.map(m => ({ m, p: partes(m) }))
  const soma = c => c.p.reduce((s, x) => s + x.n, 0)
  const maior = Math.max(1, ...colunas.map(soma))
  return (
    <div className="colunas">
      {colunas.map(c => (
        <div key={c.m} className={c.m === atual ? 'mes-atual' : ''}>
          {c.m === atual && <small className="marca">mês atual</small>}
          <div className="area-coluna">
            {soma(c) > 0 && <b>{soma(c)}</b>}
            <span className="pilha" style={{ height: `${85 * soma(c) / maior}%` }}>{c.p.map(({ texto, ...x }) => <Pedaco key={x.cor} {...x} {...dica(texto)} />)}</span>
          </div>
          <span className="nome">{c.m}</span>
        </div>
      ))}
      {balao}
    </div>
  )
}

const Tabela = ({ itens }) => (
  <div className="tabela-rolavel">
    <table>
      <thead><tr><th>#</th><th>Mapa</th><th>Obra</th><th>Prazo</th><th>Atrasado</th><th>Estado</th><th>Disciplina</th><th>Responsável</th><th>Status</th></tr></thead>
      <tbody>
        {[...itens].sort(ordemBi).map(i => (
          <tr key={i.id}><td>{i.id}</td><td>{i.titulo}</td><td>{i.obra}</td><td className="prazo">{br(i.prazo) || 'sem prazo'}</td><td className="prazo">{i.atrasado && '🔴 sim'}</td>
            <td className="prazo">{i.estado}</td><td>{i.disciplina}</td><td>{i.responsavel}</td><td className="prazo">{i.status}</td></tr>
        ))}
      </tbody>
    </table>
  </div>
)
