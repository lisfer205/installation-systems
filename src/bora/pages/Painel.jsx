import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Ban, CalendarDays, Check, CircleCheck, CircleUser, Clock, History, Inbox, Lightbulb, X } from 'lucide-react'
import { useBora } from '../lib/dados'
import { ABERTOS, COR_FAIXA, COR_STATUS, FAIXAS, faixa, indicadores, motivosAtencao, porPessoa, precisaDeAtencao, textoFaixa } from '../lib/regras'
import { Modos } from '../components/Comuns'
import { useFiltroGrupo } from '../components/Filtros'
import { Barras, Legenda } from '../components/Graficos'
import PainelMapas from './PainelMapas'
import '../visual-painel.css'

const SEM_RESPONSAVEL = '(sem responsável)'
const contarPor = (lista, chave) => lista.reduce((s, e) => ({ ...s, [chave(e)]: (s[chave(e)] ?? 0) + 1 }), {})

export default function Painel() {
  const [aba, setAba] = useState('geral')
  return (
    <>
      <h2>Painel</h2>
      <p className="sutil">Quem está atrasado, bloqueado ou sem atualizar, e o que precisa de atenção agora.</p>
      <Modos abas rotulo="Painel" valor={aba} aoMudar={setAba} opcoes={[['geral', 'Geral'], ['mapas', 'B.I. dos Mapas']]} />
      <div key={aba} className="aba-painel">{aba === 'geral' ? <Geral /> : <PainelMapas />}</div>
    </>
  )
}

function Geral() {
  const { u, demandas, responsaveis, config, hoje, sugestoes_pendentes: pendentes, limite, nomeDe } = useBora()
  const [doGrupo, campoGrupo] = useFiltroGrupo()
  const [pessoa, setPessoa] = useState(null)        // escolhida no cartão: filtra a atenção e os gráficos ('' = sem responsável)
  const lista = demandas.filter(doGrupo)
  const ind = indicadores(lista, hoje)
  const nome = id => nomeDe(id) || SEM_RESPONSAVEL
  const linhas = porPessoa(lista, responsaveis.map(p => p.id).filter(id => doGrupo({ responsavel: id })), limite)
  const comAbertas = linhas.filter(p => p.abertas)
    .sort((a, b) => b.atrasadas - a.atrasadas || b.sem_atualizar - a.sem_atualizar || b.abertas - a.abertas || nome(a.id).localeCompare(nome(b.id), 'pt-BR'))
  const sem = linhas.filter(p => !p.abertas).map(p => nome(p.id)).sort((a, b) => a.localeCompare(b, 'pt-BR'))
  const escolhida = comAbertas.some(p => p.id === pessoa) ? pessoa : null
  const filtradas = escolhida === null ? lista : lista.filter(e => (e.responsavel || '') === escolhida)
  return (
    <>
      {campoGrupo && <div className="filtros">{campoGrupo}</div>}
      <Indicadores ind={ind} dias={config.dias_alerta_vermelho} pendentes={pendentes} hoje={hoje} />
      {u.podeAlgum('aprovar_sugestoes', 'aprovar_sugestoes_grupo') && pendentes > 0 && (
        <p><Link className="com-icone atalho-sugestoes" to="/bora/sugestoes"><Inbox size={16} /> {pendentes} sugestão(ões) aguardando decisão</Link></p>
      )}

      <h3>Por pessoa</h3>
      {!comAbertas.length ? <p className="cartao">Ninguém tem demandas abertas.</p> : (
        <>
          <Legenda itens={FAIXAS.map(f => [f, COR_FAIXA[f]])} />
          <div className="pessoas cascata">
            {comAbertas.map(p => <CartaoPessoa key={p.id} p={p} nome={nome(p.id)} dias={config.dias_alerta_vermelho} escolhida={p.id === escolhida} aoTocar={() => setPessoa(p.id === escolhida ? null : p.id)} />)}
          </div>
          <p className="sutil pequeno">Toque numa pessoa para ver só as demandas dela. “Acima do limite” = mais de {limite} abertas.{sem.length > 0 && ` Sem demandas abertas: ${sem.join(', ')}.`}</p>
        </>
      )}

      {escolhida !== null && (
        <div className="linha-form separado so-pessoa"><span>Mostrando só as demandas de <b>{nome(escolhida)}</b> em “Precisa de atenção” e nos gráficos.</span>
          <button type="button" className="secundario mini com-icone" onClick={() => setPessoa(null)}><X size={15} /> Mostrar todos</button>
        </div>
      )}
      <div className="duas-colunas largas">
        <section><h3>Precisa de atenção</h3><Atencao lista={filtradas} /></section>
        <section><Abertas lista={filtradas.filter(e => e.aberta)} /></section>
      </div>
    </>
  )
}

function Indicadores({ ind, dias, pendentes, hoje }) {
  const pct = ind.pct_no_prazo
  const mes = new Date(`${hoje}T12:00`).toLocaleDateString('pt-BR', { month: 'long' })
  const itens = [
    ['Abertas', ind.abertas, 'azul', Inbox, `${ind.vence_em_breve} vencem em breve`],
    ['Atrasadas', ind.atrasadas, 'vermelho', Clock, 'passaram do prazo', ind.atrasadas > 0, 'Inclui as bloqueadas que passaram do prazo.'],
    ['Bloqueadas', ind.bloqueadas, 'roxo', Ban, 'dependem de terceiros', ind.bloqueadas > 0],
    [`Sem atualizar ${dias}+ dias`, ind.sem_atualizar, 'vermelho', History, `${ind.nunca_atualizadas} nunca atualizadas`, ind.sem_atualizar > 0],
    ['Sem prazo', ind.sem_prazo, 'amarelo', CalendarDays, 'abertas sem data de entrega', ind.sem_prazo > 0],
    ['Concluídas no mês', ind.concluidas_mes, 'verde', CircleCheck, `em ${mes}`],
    ['Entregues no prazo', pct === null ? '—' : `${Math.round(pct * 100)}%`, 'verde', Check, `de ${ind.base_pct_no_prazo} concluídas com prazo`, false, 'Entre as concluídas que têm prazo e data de conclusão.', pct],
    ['Sugestões pendentes', pendentes, 'amarelo', Lightbulb, 'aguardando decisão', pendentes > 0],
  ]
  return (
    <div className="indicadores cascata">
      {itens.map(([rotulo, valor, cor, Icone, apoio, quente, dica, medidor]) => (
        <div key={rotulo} className={`indicador cor-${cor}${quente ? ' quente' : ''}`} title={dica}>
          <span className="icone-ind"><Icone size={20} /></span>
          <div><span className="rotulo">{rotulo}</span><b>{valor}</b>
            {typeof medidor === 'number' && <span className="medidor"><span style={{ width: `${medidor * 100}%` }} /></span>}
            <small>{apoio}</small>
          </div>
        </div>
      ))}
    </div>
  )
}

const iniciais = nome => {
  const p = nome.replace('(', '').split(' ').filter(Boolean)
  return (p[0][0] + (p.length > 1 ? p.at(-1)[0] : '')).toUpperCase()
}
function CartaoPessoa({ p, nome, dias, escolhida, aoTocar }) {
  const ultima = p.ultima_atualizacao
  const faixas = FAIXAS.filter(f => p.faixas[f])
  return (
    <button type="button" className={`pessoa elevar${escolhida ? ' escolhida' : ''}`} aria-pressed={escolhida} onClick={aoTocar}>
      <span className="topo-pessoa"><span className="avatar">{iniciais(nome)}</span>
        <span><b>{nome}</b><small>última atualização: {ultima ? `${ultima.slice(8, 10)}/${ultima.slice(5, 7)} ${ultima.slice(11, 16)}` : 'nunca'}</small></span>
      </span>
      <span className="quantas"><b>{p.abertas}</b> {p.abertas === 1 ? 'aberta' : 'abertas'}{p.acima_do_limite && <span className="acima">acima do limite</span>}</span>
      <span className="pilha">{faixas.map(f => <span key={f} className={`pedaco cor-${COR_FAIXA[f]}`} style={{ flexGrow: p.faixas[f] }} title={textoFaixa(f, p.faixas[f])} />)}</span>
      <span className="legenda">
        {faixas.map(f => <span key={f}><i className={`cor-${COR_FAIXA[f]}`} />{textoFaixa(f, p.faixas[f])}</span>)}
        {p.sem_atualizar > 0 && <span title={`Sem atualizar há ${dias} dias ou mais`}>⏱ {p.sem_atualizar} sem atualizar</span>}
      </span>
    </button>
  )
}

function Atencao({ lista }) {
  const { nomeDe, obraDe } = useBora()
  const itens = precisaDeAtencao(lista, 8)
  if (!itens.length) return <p className="ok">Nada crítico agora.</p>
  return itens.map(e => (
    <div key={e.id} className={`card atencao cor-${COR_FAIXA[faixa(e)]}`}>
      <b>{e.titulo} <span className="sutil">#{e.id}</span></b>
      <small><CircleUser size={14} className="na-linha" /> {nomeDe(e.responsavel) || 'sem responsável'} · {obraDe(e.obra)}</small>
      <span className="motivos">{motivosAtencao(e).map(m => <span key={m}>{m}</span>)}</span>
    </div>
  ))
}

function Abertas({ lista }) {
  const { obraDe } = useBora()
  const status = contarPor(lista, e => e.status)
  const obras = [...new Set(lista.map(e => obraDe(e.obra)))].map(o => [o, lista.filter(e => obraDe(e.obra) === o)]).sort(([a, x], [b, y]) => y.length - x.length || a.localeCompare(b, 'pt-BR'))
  return (
    <>
      <h3>Abertas por status</h3>
      {!lista.length ? <p className="sutil">Nenhuma demanda aberta.</p>
        : <Barras linhas={ABERTOS.filter(s => status[s]).map(s => ({ nome: s, partes: [{ n: status[s], cor: COR_STATUS[s] ?? 'cinza', texto: `${s}: ${status[s]}` }] }))} />}
      <h3>Abertas por obra</h3>
      {!lista.length ? <p className="sutil">Nenhuma demanda aberta.</p> : (
        <>
          <Legenda itens={FAIXAS.map(f => [f, COR_FAIXA[f]])} />
          <Barras linhas={obras.map(([nome, da]) => {
            const n = contarPor(da, faixa)
            return { nome, partes: FAIXAS.filter(f => n[f]).map(f => ({ n: n[f], cor: COR_FAIXA[f], texto: `${nome}: ${textoFaixa(f, n[f])}` })) }
          })} />
        </>
      )}
    </>
  )
}
