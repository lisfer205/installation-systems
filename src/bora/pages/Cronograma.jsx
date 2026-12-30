import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CalendarRange, ChevronDown, ExternalLink, ListPlus, Plus, Save, Search, SearchX, TriangleAlert, X } from 'lucide-react'
import { useAuth } from '../../comum/auth'
import { BotaoAcao, Carregando, Ima, MenuBotao } from '../../comum/efeitos'
import { BotaoIcone, Janela } from '../../comum/ui'
import { msgErro } from '../../comum/supabase'
import { area, useBora } from '../lib/dados'
import { PRIORIDADES, br, brCurta, paraQuemCriar } from '../lib/regras'
import {
  AVISOS, CATEGORIA_ORCAMENTO, SITUACAO, aberta, aplica, atrasada, combina, demandaAberta, diasDeAtraso, feita, ligavel, maiorTermino, menorInicio, pessoasDe, porDisciplina,
  semData, semDemanda, situacoesPara, terminoAoMudar, tituloSugerido,
} from '../lib/cronograma'
import { CampoEscolha, CampoTexto, Modos, TopoDemanda } from '../components/Comuns'
import { Filtro } from '../components/Filtros'
import { FormDemanda, useFoto } from '../components/FormDemanda'
import { DatasPorApropriacao, Ligadas, erroDasDatas } from '../components/Apropriacoes'
import '../cronograma.css'

const ninguem = { id: 'sem', nome: 'Sem responsável' }

export default function Cronograma() {
  const [obras, setObras] = useState(null)
  const [erro, setErro] = useState('')
  const [parametros, setParametros] = useSearchParams()
  const buscar = useCallback(async () => {
    setErro('')
    const { data, error } = await area.rpc('obras_cronograma')
    if (error) setErro(msgErro(error)); else setObras(data ?? [])
  }, [])
  useEffect(() => { buscar() }, [buscar])
  const pedida = Number(parametros.get('obra'))
  const obra = obras?.find(o => o.obra_id === pedida) ?? obras?.find(o => !o.entregue) ?? obras?.[0]
  return (
    <div className="crono">
      <h2>Cronograma do orçamento</h2>
      <p className="sutil">Quem levanta cada apropriação e até quando. A situação é a mesma do Orçaí e das demandas.</p>
      {erro && <div className="cartao"><p className="erro">{erro}</p><button type="button" onClick={buscar}>Tentar de novo</button></div>}
      {!obras && !erro && <Carregando />}
      {obras && !obras.length && <p className="cartao vazio">Nenhuma obra com orçamento no Orçaí ainda.</p>}
      {obra && (
        <>
          <div className="cr-obra"><CampoEscolha rotulo="Obra" obrigatorio valor={String(obra.obra_id)} aoMudar={id => setParametros({ obra: id }, { replace: true })}
            opcoes={obras.map(o => ({ id: String(o.obra_id), nome: `${o.nome}${o.entregue ? ' (entregue)' : ''}` }))} /></div>
          <Obra key={obra.obra_id} obra={obra} />
        </>
      )}
    </div>
  )
}

function Obra({ obra }) {
  const { u, demandas, hoje, nomeDe, gravar, avisar } = useBora()
  const [d, setD] = useState(null)
  const [erro, setErro] = useState('')
  const [f, setF] = useState({ busca: '', pessoas: [], situacoes: [], atalho: '', naoAplica: false })
  const [abertas, setAbertas] = useState({})          // { disciplina: true|false }; sem escolha, abre só quando há filtro
  const [marcados, setMarcados] = useState([])
  const [janela, setJanela] = useState(null)          // 'criar', 'lote' ou o número de uma demanda
  const atual = useRef(null)
  const pedido = useRef(0)
  const fila = useRef(Promise.resolve())

  const carregar = useCallback(async () => {
    const n = ++pedido.current
    const { data, error } = await area.rpc('abrir_cronograma', { p_obra: obra.obra_id })
    if (n !== pedido.current) return
    setErro(msgErro(error))
    if (!error) { atual.current = data; setD(data) }
  }, [obra.obra_id])
  // as demandas foram relidas (criou, concluiu, voltou para a aba): o cronograma acompanha
  useEffect(() => { carregar() }, [carregar, demandas])

  // Uma gravação por vez, sempre com a versão mais nova da linha: mudar dois campos seguidos não vira conflito. Devolve o erro.
  function salvarLinhas(mudancas) {
    const vez = fila.current.then(async () => {
      const versao = id => atual.current.linhas.find(l => l.id === id)?.versao
      const { error } = await area.rpc('salvar_linhas_cronograma', { p_linhas: mudancas.map(m => ({ ...m, versao: versao(m.id) })) })
      await carregar()
      return msgErro(error)
    }).catch(e => msgErro(e))
    fila.current = vez
    return vez
  }
  const mudarSituacao = async (ids, situacao) => (await gravar('mudar_situacao', { p_apropriacoes: ids, p_situacao: situacao })).erro ?? ''

  if (!d) return erro ? <div className="cartao"><p className="erro">{erro}</p><button type="button" onClick={carregar}>Tentar de novo</button></div> : <Carregando />
  const valem = d.linhas.filter(aplica)
  const ATALHOS = [['atrasadas', 'Atrasadas', l => atrasada(l, hoje)], ['sem_data', 'Sem data', semData], ['sem_demanda', 'Sem demanda', semDemanda], ['barradas', 'Falta preço ou quantidade', l => aberta(l) && l.barram > 0]]
  const teste = ATALHOS.find(([id]) => id === f.atalho)?.[2]
  const filtrando = Boolean(f.busca.trim() || f.pessoas.length || f.situacoes.length || f.atalho)
  const filtrar = x => { setF(a => ({ ...a, ...x })); setAbertas({}) }
  const lista = d.linhas.filter(l => (aplica(l) || f.naoAplica || f.situacoes.includes('nao_se_aplica')) && combina(l, f.busca) && (!teste || teste(l))
    && (!f.situacoes.length || f.situacoes.includes(l.situacao))
    && (!f.pessoas.length || (pessoasDe(l).length ? pessoasDe(l).some(p => f.pessoas.includes(p)) : f.pessoas.includes('sem'))))
  const grupos = porDisciplina(lista)
  const podeCriar = d.edita && u.podeAlgum('criar', 'criar_grupo')
  const podeMarcar = d.edita || podeCriar || d.linhas.some(l => l.muda_situacao)
  const escolhidas = lista.filter(l => marcados.includes(l.id))
  const marcar = (ids, sim) => setMarcados(m => (sim ? [...new Set([...m, ...ids])] : m.filter(i => !ids.includes(i))))
  const pessoas = [...new Set(d.linhas.flatMap(pessoasDe))].map(id => ({ id, nome: nomeDe(id) || 'Outra pessoa' })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
  const naoAplica = d.linhas.length - valem.length
  return (
    <>
      {erro && <p className="erro">{erro}</p>}
      {obra.entregue && <p className="aviso">Obra entregue.{!d.aceita_edicao && ' Só o gestor do Orçaí muda a situação e as datas.'}</p>}
      <Resumo linhas={valem} hoje={hoje} />
      <div className="linha-form atalhos">
        {ATALHOS.map(([id, nome, passa]) => <button key={id} type="button" className={`chip ${f.atalho === id ? 'ligado' : ''}`} aria-pressed={f.atalho === id} onClick={() => filtrar({ atalho: f.atalho === id ? '' : id })}>{nome} <b>{valem.filter(passa).length}</b></button>)}
      </div>
      <div className="cr-filtros">
        <div className="campo-busca"><Search size={18} /><input type="search" className="larga" aria-label="Buscar" placeholder="Buscar apropriação ou disciplina" value={f.busca} onChange={e => filtrar({ busca: e.target.value })} /></div>
        <Filtro rotulo="Responsável ou apoio" opcoes={[...pessoas, ninguem]} escolhidos={f.pessoas} aoMudar={v => filtrar({ pessoas: v })} />
        <Filtro rotulo="Situação" vazio="Todas" opcoes={Object.entries(SITUACAO).map(([id, nome]) => ({ id, nome }))} escolhidos={f.situacoes} aoMudar={v => filtrar({ situacoes: v })} />
      </div>
      <div className="cr-barra">
        <span className="sutil pequeno" role="status">{lista.length} de {d.linhas.length} apropriações</span>
        {naoAplica > 0 && <label className="check"><input type="checkbox" checked={f.naoAplica} onChange={e => setF({ ...f, naoAplica: e.target.checked })} /> Mostrar as que não se aplicam ({naoAplica})</label>}
        <button type="button" className="link" onClick={() => setAbertas(Object.fromEntries(grupos.map(g => [g.nome, true])))}>Abrir todas</button>
        <button type="button" className="link" onClick={() => setAbertas(Object.fromEntries(grupos.map(g => [g.nome, false])))}>Recolher todas</button>
      </div>
      {!lista.length && <p className="cartao vazio"><SearchX size={28} />{d.linhas.length ? 'Nenhuma apropriação com esses filtros.' : 'O orçamento desta obra ainda não tem apropriações.'}</p>}
      {grupos.map(g => (
        <Disciplina key={g.nome} g={g} todas={valem.filter(l => l.disciplina === g.nome)} hoje={hoje} aberta={abertas[g.nome] ?? filtrando} aoAbrir={x => setAbertas(a => ({ ...a, [g.nome]: x }))}
          marcados={marcados} marcar={podeMarcar && marcar}>
          {l => <Linha key={l.id} l={l} d={d} obra={obra} marcada={marcados.includes(l.id)} aoMarcar={podeMarcar && (sim => marcar([l.id], sim))} salvarLinhas={salvarLinhas} mudarSituacao={mudarSituacao} aoAbrirDemanda={setJanela} />}
        </Disciplina>
      ))}
      {escolhidas.length > 0 && <Marcadas linhas={escolhidas} d={d} podeCriar={podeCriar} mudarSituacao={mudarSituacao} aoLimpar={() => setMarcados([])} abrir={setJanela} />}
      {janela === 'lote' && <Lote linhas={escolhidas} salvarLinhas={salvarLinhas} aoFechar={certo => { setJanela(null); if (certo === true) { avisar('ok', `${escolhidas.length} apropriação(ões) salva(s).`); setMarcados([]) } }} />}
      {janela === 'criar' && <CriarDemandas linhas={escolhidas} obra={obra} aoFechar={certo => { setJanela(null); if (certo === true) setMarcados([]) }} />}
      {typeof janela === 'number' && <JanelaDemanda id={janela} aoFechar={() => setJanela(null)} />}
    </>
  )
}

function Resumo({ linhas, hoje }) {
  const feitas = linhas.filter(feita).length
  const pct = linhas.length ? Math.floor(100 * feitas / linhas.length) : 0
  const atrasadas = linhas.filter(l => atrasada(l, hoje)).length
  return (
    <section className="cartao cr-resumo" aria-label="Avanço">
      <div className="cr-avanco">
        <span><b>{pct}%</b> {feitas} de {linhas.length} feitas</span>
        <span className="cr-trilha"><span style={{ transform: `scaleX(${pct / 100})` }} /></span>
      </div>
      <dl>
        {[['Aprovadas', linhas.filter(l => l.situacao === 'aprovada').length], ['Fazendo', linhas.filter(l => l.situacao === 'fazendo').length], ['A fazer', linhas.filter(l => l.situacao === 'a_fazer').length], ['Atrasadas', atrasadas, atrasadas > 0]]
          .map(([nome, n, ruim]) => <div key={nome} className={ruim ? 'texto-vermelho' : ''}><dt>{nome}</dt><dd>{n}</dd></div>)}
      </dl>
    </section>
  )
}

function Disciplina({ g, todas, hoje, aberta: abriu, aoAbrir, marcados, marcar, children }) {
  const feitas = todas.filter(feita).length
  const tarde = todas.filter(l => atrasada(l, hoje)).length
  const ids = g.linhas.map(l => l.id)
  const n = ids.filter(i => marcados.includes(i)).length
  return (
    <section className={`cr-grupo${abriu ? ' aberto' : ''}`}>
      <div className="cr-topo">
        {marcar && <label className="alvo"><input type="checkbox" aria-label={`Marcar ${g.nome}`} checked={n === ids.length} ref={x => { if (x) x.indeterminate = n > 0 && n < ids.length }} onChange={() => marcar(ids, n < ids.length)} /></label>}
        <button type="button" aria-expanded={abriu} onClick={() => aoAbrir(!abriu)}>
          <b>{g.nome}</b>
          {tarde > 0 && <span className="texto-vermelho pequeno">{tarde} atrasada{tarde > 1 ? 's' : ''}</span>}
          {todas.length > 0 ? <span className="cr-conta"><span className="cr-trilha"><span style={{ transform: `scaleX(${feitas / todas.length})` }} /></span>{feitas}/{todas.length}</span> : <span className="cr-conta sutil">não se aplica</span>}
          <ChevronDown size={18} className="seta" />
        </button>
      </div>
      {abriu && <div className="cr-corpo">
        <div className={`cr-cabeca${marcar ? '' : ' sem-marca'}`} aria-hidden="true"><span /><span>Apropriação</span><span>Situação</span><span>Responsável</span><span>Início previsto</span><span>Término previsto</span><span /></div>
        {g.linhas.map(children)}
      </div>}
    </section>
  )
}

// Campo que grava ao sair dele (ou no Enter). Se o banco recusar, volta ao que era.
function CampoSolto({ valor, aoSalvar, tipo = 'date', ...resto }) {
  const [v, setV] = useState(valor ?? '')
  const [antes, setAntes] = useState(valor)
  if (valor !== antes) { setAntes(valor); setV(valor ?? '') }
  async function soltar(e) {
    const novo = v.trim()
    if (e.target.validity.badInput || (tipo === 'date' && novo && !novo.startsWith('20'))) return setV(valor ?? '')
    if (novo !== (valor ?? '') && await aoSalvar(novo || null)) setV(valor ?? '')
  }
  return <input type={tipo} value={v} onChange={e => setV(e.target.value)} onBlur={soltar} onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()} {...resto} />
}

function EscolhaPessoa({ valor, aoMudar, vazio, ...resto }) {
  const { responsaveis, nomeDe } = useBora()
  return (
    <select value={valor ?? ''} onChange={e => aoMudar(e.target.value || null)} {...resto}>
      <option value="">{vazio}</option>
      {valor && !responsaveis.some(p => p.id === valor) && <option value={valor}>{nomeDe(valor)}</option>}
      {responsaveis.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
    </select>
  )
}

function Linha({ l, d, obra, marcada, aoMarcar, salvarLinhas, mudarSituacao, aoAbrirDemanda }) {
  const { hoje, nomeDe, porId, gravando } = useBora()
  const { acessos } = useAuth()
  const [abriu, setAbriu] = useState(false)
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const tarde = atrasada(l, hoje)
  const nomes = (l.responsaveis?.length ? l.responsaveis : [l.responsavel]).filter(Boolean).map(id => nomeDe(id) || 'Outra pessoa').join(', ')
  async function fazer(acao) {
    setSalvando(true)
    const e = await acao()
    setErro(e); setSalvando(false)
    return e
  }
  const salvar = x => fazer(() => salvarLinhas([{ id: l.id, ...x }]))
  const mudarInicio = inicio => {
    const fim = inicio ? terminoAoMudar(l, l, inicio) ?? null : l.fim_previsto
    return salvar({ inicio_previsto: inicio, ...(fim !== l.fim_previsto && { fim_previsto: fim }) })
  }
  const opcoes = situacoesPara(l, d.gestor_orcai)
  return (
    <div className={`cr-linha${marcada ? ' marcada' : ''}${aoMarcar ? '' : ' sem-marca'}${aplica(l) ? '' : ' fora'}`} aria-busy={salvando}>
      {aoMarcar && <label className="alvo cr-marca"><input type="checkbox" aria-label={`Marcar ${l.numero} ${l.nome}`} checked={marcada} onChange={e => aoMarcar(e.target.checked)} /></label>}
      <div className="cr-nome"><span><b>{l.numero}</b> {l.nome}</span>
        <small>
          {tarde && <span className="texto-vermelho forte">atrasada {diasDeAtraso(l, hoje)} dia{diasDeAtraso(l, hoje) > 1 ? 's' : ''}</span>}
          {aberta(l) && l.barram > 0 && <span className="texto-aviso"><TriangleAlert size={13} className="na-linha" /> {l.barram} {l.barram > 1 ? 'itens' : 'item'} sem preço ou quantidade: não pode ficar pronta</span>}
          {l.demandas.map(x => {
            const texto = `#${x.id} ${x.status}`
            return porId[x.id] ? <button key={x.id} type="button" className="link" title={x.titulo} onClick={() => aoAbrirDemanda(x.id)}>{texto}</button> : <span key={x.id} title={x.titulo}>{texto}</span>
          })}
          {l.aviso && <span className="texto-aviso"><TriangleAlert size={13} className="na-linha" /> {AVISOS[l.aviso] ?? l.aviso}</span>}
        </small>
      </div>
      <div className="cr-c-sit" data-rotulo="Situação">
        {l.muda_situacao && opcoes.length > 1 ? (
          <select className={`cr-sit ${l.situacao}`} aria-label={`Situação de ${l.numero}`} value={l.situacao} disabled={gravando || salvando} onChange={e => fazer(() => mudarSituacao([l.id], e.target.value))}>
            {opcoes.map(s => <option key={s} value={s}>{SITUACAO[s]}</option>)}
          </select>
        ) : <span className={`cr-sit ${l.situacao}`}>{SITUACAO[l.situacao]}</span>}
      </div>
      <div className="cr-c-resp" data-rotulo="Responsável">
        {d.edita ? <EscolhaPessoa aria-label={`Responsável por ${l.numero}`} valor={l.responsavel} title={!l.responsavel && nomes ? `${nomes}, pela demanda` : undefined} vazio={!l.responsavel && nomes ? nomes : 'Escolha'} disabled={salvando} aoMudar={v => salvar({ responsavel: v })} /> : nomes || <span className="sutil">—</span>}
      </div>
      {[['inicio_previsto', 'Início', mudarInicio], ['fim_previsto', 'Término', v => salvar({ fim_previsto: v })]].map(([k, nome, gravar]) => (
        <div key={k} className="cr-c-data" data-rotulo={`${nome} previsto`}>
          {d.edita ? <CampoSolto aria-label={`${nome} previsto de ${l.numero}`} valor={l[k]} aoSalvar={gravar} /> : l[k] ? <span className={tarde && k === 'fim_previsto' ? 'texto-vermelho forte' : ''}>{br(l[k])}</span> : <span className="sutil">—</span>}
        </div>
      ))}
      <BotaoIcone icone={ChevronDown} titulo={`${abriu ? 'Fechar' : 'Mais de'} ${l.numero}`} className={`cr-mais${abriu ? ' aberta' : ''}`} aria-expanded={abriu} aoClicar={() => setAbriu(!abriu)} />
      {erro && <p className="erro cr-toda" role="alert">{erro} <BotaoIcone icone={X} titulo="Fechar" tamanho={14} aoClicar={() => setErro('')} /></p>}
      {abriu && (
        <div className="cr-toda cr-detalhe">
          {d.edita ? (
            <>
              <label>Apoio<EscolhaPessoa valor={l.apoio} vazio="Ninguém" disabled={salvando} aoMudar={v => salvar({ apoio: v })} /></label>
              <label>Início real<CampoSolto valor={l.inicio_real} aoSalvar={v => salvar({ inicio_real: v })} /></label>
              <label>Término real<CampoSolto disabled={!feita(l)} title={feita(l) ? undefined : 'Preenche quando ficar pronta.'} valor={l.fim_real} aoSalvar={v => salvar({ fim_real: v })} /></label>
              <label className="cr-obs">Observação<CampoSolto tipo="text" maxLength={500} valor={l.obs} aoSalvar={v => salvar({ obs: v ?? '' })} /></label>
            </>
          ) : (
            <dl>{[['Apoio', nomeDe(l.apoio)], ['Início real', br(l.inicio_real)], ['Término real', br(l.fim_real)], ['Observação', l.obs]].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v || '—'}</dd></div>)}</dl>
          )}
          <p className="pequeno sutil cr-pe">
            {l.dias_sugeridos > 0 && <span>Prazo sugerido: {l.dias_sugeridos} {l.dias_sugeridos > 1 ? 'dias úteis' : 'dia útil'}</span>}
            {l.demandas.map(x => <span key={x.id}>#{x.id} {x.titulo} · {nomeDe(x.responsavel) || 'sem responsável'}{x.prazo && ` · prazo ${brCurta(x.prazo)}`}{demandaAberta(x) && x.falta && ` · para concluir falta: ${x.falta}`}</span>)}
            {acessos.some(a => a.sistema_id === 'orcai') && <Link className="com-icone" to={`/orcai/obras/${obra.obra_id}/levantamento/${l.numero}`}><ExternalLink size={14} /> Abrir no Orçaí</Link>}
          </p>
        </div>
      )}
    </div>
  )
}

// presa embaixo da tela enquanto houver linha marcada
function Marcadas({ linhas, d, podeCriar, mudarSituacao, aoLimpar, abrir }) {
  const [erro, setErro] = useState('')
  const barradas = linhas.filter(l => aberta(l) && l.barram > 0).length
  const paraCriar = linhas.filter(ligavel).length
  const mudam = linhas.every(l => l.muda_situacao)
  const comuns = Object.keys(SITUACAO).filter(s => linhas.every(l => situacoesPara(l, d.gestor_orcai).includes(s)))
  async function mudar(s) {
    const e = await mudarSituacao(linhas.map(l => l.id), s)
    setErro(e)
    if (!e) aoLimpar()
  }
  return (
    <div className="cartao cr-marcadas" role="group" aria-label="Apropriações marcadas">
      <b>{linhas.length} marcada{linhas.length > 1 ? 's' : ''}</b>
      <button type="button" className="link" onClick={aoLimpar}>Desmarcar</button>
      <span className="cr-acoes">
        {mudam && <MenuBotao rotulo="Situação" icone={ChevronDown} opcoes={comuns.map(s => ({ nome: SITUACAO[s], aoClicar: () => mudar(s) }))} />}
        {d.edita && <button type="button" className="secundario com-icone" onClick={() => abrir('lote')}><CalendarRange size={16} /> Responsável e datas</button>}
        {podeCriar && <button type="button" className="com-icone" disabled={!paraCriar} title={paraCriar ? undefined : 'As marcadas já estão feitas, não se aplicam ou você não pode editá-las no Orçaí.'} onClick={() => abrir('criar')}><Plus size={16} /> Criar demanda</button>}
      </span>
      {barradas > 0 && mudam && <small className="texto-aviso">{barradas} com itens sem preço ou quantidade: não {barradas > 1 ? 'podem' : 'pode'} ficar pronta{barradas > 1 ? 's' : ''}.</small>}
      {erro && <p className="erro" role="alert">{erro}</p>}
    </div>
  )
}

function Lote({ linhas: recebidas, salvarLinhas, aoFechar }) {
  const { responsaveis } = useBora()
  const [linhas] = useState(recebidas)
  const [quem, setQuem] = useState({ responsavel: '', apoio: '' })
  const [datas, setDatas] = useState(() => linhas.map(l => ({ id: l.id, inicio_previsto: l.inicio_previsto ?? '', fim_previsto: l.fim_previsto ?? '' })))
  const [erro, setErro] = useState('')
  const pessoas = [...responsaveis, { id: 'tirar', nome: 'Deixar sem ninguém' }]
  async function salvar() {
    const mudancas = linhas.flatMap((l, i) => {
      const x = {}
      for (const k of ['responsavel', 'apoio']) if (quem[k]) x[k] = quem[k] === 'tirar' ? null : quem[k]
      for (const k of ['inicio_previsto', 'fim_previsto']) if (datas[i][k] !== (l[k] ?? '')) x[k] = datas[i][k] || null
      return Object.keys(x).length ? [{ id: l.id, ...x }] : []
    })
    const e = mudancas.length ? await salvarLinhas(mudancas) : 'Nada mudou.'
    setErro(e)
    if (e) return false
    aoFechar(true)
  }
  return (
    <Janela titulo={`Responsável e datas de ${linhas.length} apropriaç${linhas.length > 1 ? 'ões' : 'ão'}`} aoFechar={aoFechar} largura={760}>
      <div className="grade-campos c2">
        <CampoEscolha rotulo="Responsável" vazio="Não mudar" opcoes={pessoas} valor={quem.responsavel} aoMudar={v => setQuem({ ...quem, responsavel: v })} />
        <CampoEscolha rotulo="Apoio" vazio="Não mudar" opcoes={pessoas} valor={quem.apoio} aoMudar={v => setQuem({ ...quem, apoio: v })} />
      </div>
      <DatasPorApropriacao linhas={linhas} valor={datas} aoMudar={setDatas} />
      {erro && <p className="erro" role="alert">{erro}</p>}
      <div className="barra-salvar"><BotaoAcao aoClicar={salvar}><Save size={16} /> Salvar</BotaoAcao></div>
    </Janela>
  )
}

function CriarDemandas({ linhas: recebidas, obra, aoFechar }) {
  const { u, responsaveis, nomeDe, carga, limite, gravar, gravando, avisar } = useBora()
  const [linhas] = useState(() => recebidas.filter(ligavel))
  const deFora = useState(recebidas.length - linhas.length)[0]
  const pessoas = paraQuemCriar(u, responsaveis)
  const grupos = porDisciplina(linhas)
  const [modo, setModo] = useState('uma')
  const [datas, setDatas] = useState(() => linhas.map(l => ({ id: l.id, inicio_previsto: l.inicio_previsto ?? '', fim_previsto: l.fim_previsto ?? '' })))
  const [prioridade, setPrioridade] = useState('Média')
  const [descricao, setDescricao] = useState('')
  const [mudou, setMudou] = useState({})             // { chave da demanda: { titulo, responsavel } }: só o que a pessoa trocou
  const [erro, setErro] = useState('')
  const lista = (modo === 'uma' ? [{ chave: 'uma', linhas }] : grupos.map(g => ({ chave: g.nome, linhas: g.linhas }))).map(x => {
    const donos = [...new Set(x.linhas.map(l => l.responsavel ?? ''))]
    return { ...x, titulo: tituloSugerido(x.linhas, obra.nome), responsavel: donos.length === 1 && pessoas.some(p => p.id === donos[0]) ? donos[0] : '', ...mudou[x.chave] }
  })
  const mudar = (chave, x) => setMudou(m => ({ ...m, [chave]: { ...m[chave], ...x } }))
  const repetidas = linhas.filter(l => l.demandas.some(demandaAberta))
  async function criar() {
    const semDono = lista.some(x => !x.responsavel)
    const problema = semDono ? 'Escolha o responsável.' : lista.some(x => !x.titulo.trim()) ? 'Informe o título.' : erroDasDatas(datas, linhas)
    if (problema) { setErro(problema); return false }
    const p_lista = lista.map(x => {
      const apropriacoes = datas.filter(v => x.linhas.some(l => l.id === v.id))
      return { titulo: x.titulo, obra: String(obra.obra_id), categoria: CATEGORIA_ORCAMENTO, descricao, prioridade, responsavel: x.responsavel, data_inicio_prevista: menorInicio(apropriacoes), prazo: maiorTermino(apropriacoes), apropriacoes }
    })
    const r = await gravar('criar_ligadas', { p_lista })
    setErro(r.erro ?? '')
    if (r.erro) return false
    avisar('ok', r.data.length > 1 ? `${r.data.length} demandas criadas: ${r.data.map(i => `#${i}`).join(', ')}.` : `Demanda #${r.data[0]} criada para ${nomeDe(lista[0].responsavel)}.`)
    aoFechar(true)
  }
  return (
    <Janela titulo="Criar demanda do cronograma" aoFechar={aoFechar} largura={820}>
      <p className="sutil">{obra.nome} · categoria {CATEGORIA_ORCAMENTO} · {linhas.length} apropriaç{linhas.length > 1 ? 'ões' : 'ão'}</p>
      {deFora > 0 && <p className="sutil pequeno">{deFora} marcada{deFora > 1 ? 's' : ''} fica{deFora > 1 ? 'm' : ''} de fora: já feita, não se aplica ou você não pode editar no Orçaí.</p>}
      {repetidas.length > 0 && <p className="aviso">Já em demanda aberta: {repetidas.slice(0, 5).map(l => `${l.numero} (#${l.demandas.find(demandaAberta).id})`).join(', ')}{repetidas.length > 5 && ` e mais ${repetidas.length - 5}`}.</p>}
      {grupos.length > 1 && <Modos rotulo="Quantas demandas" valor={modo} aoMudar={setModo} opcoes={[['uma', 'Uma para todas'], ['disciplina', `Uma por disciplina (${grupos.length})`]]} />}
      {lista.map(x => (
        <div key={x.chave} className={`cr-nova${modo === 'uma' ? '' : ' varias'}`}>
          <CampoTexto rotulo="Título *" maxLength={150} valor={x.titulo} aoMudar={v => mudar(x.chave, { titulo: v })} />
          <CampoEscolha rotulo="Responsável *" opcoes={pessoas} valor={x.responsavel} aoMudar={v => mudar(x.chave, { responsavel: v })} />
        </div>
      ))}
      <div className="grade-campos c2">
        <CampoEscolha rotulo="Prioridade *" opcoes={PRIORIDADES} valor={prioridade} aoMudar={setPrioridade} obrigatorio />
        <CampoTexto rotulo="Descrição" valor={descricao} aoMudar={setDescricao} />
      </div>
      {pessoas.map(p => [p, lista.filter(x => x.responsavel === p.id).length]).filter(([p, n]) => n && carga(p.id) + n > limite).map(([p, n]) => <p key={p.id} className="aviso">{p.nome} fica com {carga(p.id) + n} demandas abertas (limite {limite}).</p>)}
      <h4>Datas de cada apropriação *</h4>
      <DatasPorApropriacao linhas={linhas} valor={datas} aoMudar={setDatas} />
      {erro && <p className="erro" role="alert">{erro}</p>}
      <div className="barra-salvar"><Ima><BotaoAcao disabled={gravando || !linhas.length} aoClicar={criar}><ListPlus size={16} /> Criar {lista.length > 1 ? `${lista.length} demandas` : 'demanda'}</BotaoAcao></Ima></div>
    </Janela>
  )
}

function JanelaDemanda({ id, aoFechar }) {
  const [e, atualizar] = useFoto(id)
  if (!e) return null
  return (
    <Janela titulo="Demanda" aoFechar={aoFechar} largura={760}>
      <TopoDemanda e={e} />
      <Ligadas e={e} aoGravar={atualizar} />
      <FormDemanda key={e.versao} e={e} aoFechar={aoFechar} atualizar={atualizar} />
    </Janela>
  )
}
