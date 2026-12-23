import { useState } from 'react'
import { ChevronDown, ChevronRight, CircleHelp, CircleUser, Hourglass, LoaderCircle } from 'lucide-react'
import { useBora } from '../lib/dados'
import {
  ATRASADA, BREVE, COR_SITUACAO, COR_STATUS, ICONE_SITUACAO, atualizacaoComIcone, br, contar, etapasFeitas, farois, linhaResumo, situacaoComIcone, textoAtualizacao, textoPrazo,
} from '../lib/regras'
import '../visual-demandas.css'

// ---------------------------------------------------------------- campos de formulário
export function Campo({ rotulo, ajuda, nota, className = '', children }) {
  const [aberta, setAberta] = useState(false)
  return (
    <label className={`campo-b ${className}`}>
      {rotulo && (
        <span>{rotulo}
          {ajuda && <button type="button" className="ajuda" title={ajuda} aria-label={`Ajuda: ${rotulo}`} aria-expanded={aberta} onClick={e => { e.preventDefault(); setAberta(!aberta) }}><CircleHelp size={14} /></button>}
        </span>
      )}
      {children}
      {aberta && <small className="texto-ajuda">{ajuda}</small>}
      {nota && <small>{nota}</small>}
    </label>
  )
}
export const CampoTexto = ({ rotulo, ajuda, nota, valor, aoMudar, linhas, ...resto }) => (
  <Campo rotulo={rotulo} ajuda={ajuda} nota={nota}>
    {linhas ? <textarea rows={linhas} value={valor ?? ''} onChange={e => aoMudar(e.target.value)} {...resto} />
      : <input value={valor ?? ''} onChange={e => aoMudar(e.target.value)} {...resto} />}
  </Campo>
)
export const CampoData = ({ rotulo, ajuda, nota, valor, aoMudar, ...resto }) => (
  <Campo rotulo={rotulo} ajuda={ajuda} nota={nota}><input type="date" value={valor || ''} onChange={e => aoMudar(e.target.value)} {...resto} /></Campo>
)
// opcoes: textos ou { id, nome }. O valor atual aparece mesmo que tenha saído da lista.
export function CampoEscolha({ rotulo, ajuda, nota, valor, aoMudar, opcoes, vazio = 'Escolha', nomeDoAtual, obrigatorio, ...resto }) {
  const lista = opcoes.map(o => (typeof o === 'string' ? { id: o, nome: o } : o))
  if (valor && !lista.some(o => o.id === valor)) lista.push({ id: valor, nome: nomeDoAtual || valor })
  return (
    <Campo rotulo={rotulo} ajuda={ajuda} nota={nota}>
      <select value={valor || ''} onChange={e => aoMudar(e.target.value)} {...resto}>
        {!(obrigatorio && valor) && <option value="">{vazio}</option>}
        {lista.map(o => <option key={o.id} value={o.id}>{o.nome}</option>)}
      </select>
    </Campo>
  )
}

// escolha entre telas ou modos: opcoes = [[valor, texto]]
// abas = as divisões da tela, sublinhadas; senão, botões lado a lado
export const Modos = ({ valor, aoMudar, opcoes, rotulo, abas }) => (
  <div className={`segmentos modos${abas ? ' abas-tela' : ''}`} role="group" aria-label={rotulo}>
    {opcoes.map(([v, texto]) => <button type="button" key={v} className={v === valor ? 'ligado' : ''} aria-pressed={v === valor} onClick={() => aoMudar(v)}>{texto}</button>)}
  </div>
)

// ícone do botão de gravar: gira enquanto grava
export const IconeGravar = ({ icone: Icone, gravando }) => (gravando ? <LoaderCircle size={16} className="girando" /> : <Icone size={16} />)

// botão que abre a confirmação logo abaixo dele
export function Confirmar({ rotulo, icone: Icone, className = 'secundario', children }) {
  const [aberto, setAberto] = useState(false)
  return (
    <div className="confirmar">
      <button type="button" className={`com-icone ${className}`} aria-expanded={aberto} onClick={() => setAberto(!aberto)}><Icone size={16} /> {rotulo} <ChevronDown size={14} className="seta" /></button>
      {aberto && <div className="painel">{children}</div>}
    </div>
  )
}

export const Etiqueta = ({ texto, cor = 'cinza' }) => <span className={`etiqueta cor-${cor}`}>{texto}</span>

// ---------------------------------------------------------------- demanda
export function Contadores({ abertas }) {
  const n = contar(abertas)
  return (
    <div className="contadores">
      {[['Atrasadas', n.atrasadas, 'vermelho'], ['Sem atualizar', n.semAtualizar, 'vermelho'], ['Vence em breve', n.breve, 'amarelo']].map(([rotulo, v, cor]) => (
        <div key={rotulo} className={`cor-${cor}`}><b>{v}</b><span>{rotulo}</span></div>
      ))}
    </div>
  )
}

export function Progresso({ etapas }) {
  if (!etapas?.length) return null
  const feitas = etapasFeitas({ etapas })
  const pct = Math.round(100 * feitas / etapas.length)
  return (
    <span className="progresso" title={`${feitas} de ${etapas.length} etapas feitas`}>
      <span className="trilha"><span style={{ transform: `scaleX(${pct / 100})` }} /></span>{pct}% · {feitas}/{etapas.length} etapas
    </span>
  )
}

// resumo dos campos da categoria e os faróis
function Extras({ e }) {
  const { camposDa, hoje } = useBora()
  const campos = camposDa(e.categoria)
  const resumo = linhaResumo(campos, e)
  const sinais = farois(campos, e, hoje)
  return (
    <>
      {resumo && <span>{resumo}</span>}
      {sinais.map(s => <span key={s.nome} className="farol" title={`${s.nome}: ${s.texto}`}><i className={`cor-${s.cor}`} />{s.nome}</span>)}
    </>
  )
}

// extra = no lugar do resumo da categoria e dos faróis. A borda mostra só o prazo (ou roxo, se Bloqueada); os faróis ficam nas bolinhas da última linha.
export function CardDemanda({ e, responsavel, aoAbrir, extra, children }) {
  const { nomeDe, obraDe, camposDa, hoje } = useBora()
  const detalhe = textoPrazo(e)
  const corPrazo = { [ATRASADA]: 'vermelho', [BREVE]: 'amarelo' }[e.situacao]
  const corAtualizacao = e.aberta && { vermelho: 'vermelho', nunca: 'vermelho', amarelo: 'amarelo' }[e.nivel]
  const campos = camposDa(e.categoria)
  const temExtras = e.etapas?.length || linhaResumo(campos, e) || farois(campos, e, hoje).length
  const corpo = (
    <>
      <span className="l1"><b>{e.titulo} <span className="sutil pequeno">#{e.id}</span></b><Etiqueta texto={e.status} cor={COR_STATUS[e.status]} />{aoAbrir && <ChevronRight size={18} className="abrir" aria-hidden="true" />}</span>
      <span className="l2">
        {responsavel && <><CircleUser size={14} className="na-linha" /> {nomeDe(e.responsavel) || 'sem responsável'} · </>}
        {obraDe(e.obra)} · {e.prazo ? `prazo ${br(e.prazo)}` : 'sem prazo'}
        {detalhe && <> (<b className={corPrazo && `texto-${corPrazo}`}>{detalhe}</b>)</>}
        {' · '}<span className={corAtualizacao && `forte texto-${corAtualizacao}`}>{textoAtualizacao(e)}</span>
      </span>
      {e.status === 'Bloqueada' && e.aguardando_quem && <span className="l3"><Hourglass size={14} className="na-linha" /> Aguardando: {e.aguardando_quem}</span>}
      {extra ?? (Boolean(temExtras) && <span className="l4"><Progresso etapas={e.etapas} /><Extras e={e} /></span>)}
    </>
  )
  const cor = `cor-${e.status === 'Bloqueada' ? 'roxo' : COR_SITUACAO[e.situacao] ?? 'cinza'}`
  return (
    <article className="demanda">
      {aoAbrir ? <button type="button" className={`card elevar ${cor}`} onClick={aoAbrir}>{corpo}</button> : <div className={`card ${cor}`}>{corpo}</div>}
      {children}
    </article>
  )
}

export function TopoDemanda({ e, semFarois }) {
  const { nomeDe, obraDe } = useBora()
  return (
    <div className="topo-demanda">
      <h3>{e.titulo} <span className="sutil">#{e.id}</span></h3>
      <p><Etiqueta texto={e.status} cor={COR_STATUS[e.status]} /> {obraDe(e.obra)} · <CircleUser size={14} className="na-linha" /> {nomeDe(e.responsavel) || 'sem responsável'} · {e.prazo ? `prazo ${br(e.prazo)}` : 'sem prazo'} · {situacaoComIcone(e)} · {atualizacaoComIcone(e)}</p>
      {!semFarois && <p className="l4"><Extras e={e} /></p>}
      {e.descricao && <p className="sutil pequeno quebra">{e.descricao}</p>}
    </div>
  )
}

export function ItemLista({ e, motivo, children }) {
  const { nomeDe, obraDe } = useBora()
  return (
    <div className="item-lista">
      <div>{e.status === 'Bloqueada' ? '🟣' : ICONE_SITUACAO[e.situacao]} <b>#{e.id}</b> {e.titulo}
        <small>{nomeDe(e.responsavel) || 'sem responsável'} · {obraDe(e.obra)}{motivo && ` · ${motivo}`}</small>
      </div>
      {children}
    </div>
  )
}
