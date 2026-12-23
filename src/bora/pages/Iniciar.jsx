import { useState } from 'react'
import { Ban, ChevronDown, CircleCheck, Plus, X } from 'lucide-react'
import { BotaoAcao, Ima } from '../../comum/efeitos'
import { Janela } from '../../comum/ui'
import { normalizar } from '../../comum/util'
import { useBora } from '../lib/dados'
import { PRIORIDADES, br, paraQuemCriar, tituloAutomatico } from '../lib/regras'
import { CampoData, CampoEscolha, CampoTexto, Etiqueta } from '../components/Comuns'
import '../visual-painel.css'

const dias = (de, ate) => Math.round((Date.parse(ate) - Date.parse(de)) / 86400000)
const GRUPOS = [['Prazo vencido', 'vermelho'], ['Iniciar já', 'amarelo'], ['Iniciar nos próximos 30 dias', 'azul'], ['Mais para a frente', 'cinza'], ['Sem data no cronograma', 'cinza']]
const DECISOES = { nao_se_aplica: 'Não se aplica', concluido: 'Já concluído' }
const ICONES = { nao_se_aplica: Ban, concluido: CircleCheck }
const grupoDe = (m, hoje) => (!m.servico ? 4 : m.prazo < hoje ? 0 : m.inicio <= hoje ? 1 : dias(hoje, m.inicio) <= 30 ? 2 : 3)

// Mapas de concorrência que ainda não têm demanda, do mais urgente para o menos. Vêm do MapaPro.
export default function Iniciar() {
  const { u, pendentes, hoje, gravarMapa, gravando, avisar } = useBora()
  const [obra, setObra] = useState('')
  const [busca, setBusca] = useState('')
  const [marcados, setMarcados] = useState([])
  const [motivo, setMotivo] = useState('')
  const [criar, setCriar] = useState(null)
  const [erro, setErro] = useState('')
  const obras = [...new Set(pendentes.map(m => m.obra))].sort((a, b) => a.localeCompare(b, 'pt-BR'))
  const lista = pendentes.filter(m => (!obra || m.obra === obra) && normalizar(`${m.mapa} ${m.obra}`).includes(normalizar(busca)))
  const escolhidos = lista.filter(m => marcados.includes(m.id)).map(m => m.id)       // só os que estão à vista
  const podeCriar = u.podeAlgum('criar', 'criar_grupo')
  // devolve o erro, se houver, para aparecer ao lado do botão tocado
  async function decidir(ids, decisao, porque) {
    const r = await gravarMapa('decidir', { p_mapas: ids, p_decisao: decisao, p_motivo: porque })
    if (r.erro) return r.erro
    avisar('ok', `${ids.length} mapa(s): ${DECISOES[decisao].toLowerCase()}.`)
    setMarcados(x => x.filter(i => !ids.includes(i)))
  }
  async function decidirMarcados(decisao) {
    const e = await decidir(escolhidos, decisao, motivo)
    setErro(e ?? '')
    if (!e) setMotivo('')
    return !e
  }
  const alternar = id => setMarcados(x => (x.includes(id) ? x.filter(i => i !== id) : [...x, id]))
  return (
    <>
      <h2>Mapas a iniciar</h2>
      <p className="sutil">Mapas de concorrência que ainda não têm demanda. O prazo é a data do cronograma menos a antecipação. Ao criar a demanda, o mapa sai daqui.</p>
      <div className="grade-campos c2">
        <CampoEscolha rotulo="Obra" vazio="Todas" opcoes={obras} valor={obra} aoMudar={setObra} />
        <CampoTexto rotulo="Buscar" type="search" valor={busca} aoMudar={setBusca} placeholder="Mapa ou obra" />
      </div>
      {!lista.length && <p className="cartao">{pendentes.length ? 'Nenhum mapa com esses filtros.' : 'Nenhum mapa pendente.'}</p>}
      {GRUPOS.map(([nome, cor], g) => {
        const itens = lista.filter(m => grupoDe(m, hoje) === g)
        if (!itens.length) return null
        const todos = itens.every(m => marcados.includes(m.id))
        const ids = itens.map(m => m.id)
        return (
          <details key={nome} className={`cartao grupo-mapas cor-${cor}`} open={g < 3 || undefined}>
            <summary><Etiqueta texto={nome} cor={cor} /> {itens.length}<ChevronDown size={18} className="seta" /></summary>
            <label className="check marcar-todos"><input type="checkbox" checked={todos} onChange={() => setMarcados(x => (todos ? x.filter(i => !ids.includes(i)) : [...new Set([...x, ...ids])]))} /> Marcar todos deste grupo</label>
            {itens.map(m => <Linha key={m.id} m={m} marcado={marcados.includes(m.id)} aoMarcar={() => alternar(m.id)} aoCriar={podeCriar && (() => setCriar(m))} decidir={decidir} />)}
          </details>
        )
      })}
      {/* fica presa embaixo da tela: marcar um mapa não empurra a lista */}
      {escolhidos.length > 0 && (
        <div className="cartao marcar-mapas" role="group" aria-label="Mapas marcados">
          <b>{escolhidos.length} marcado{escolhidos.length > 1 ? 's' : ''}</b>
          <button type="button" className="secundario discreto com-icone" onClick={() => setMarcados([])}><X size={15} /> Desmarcar</button>
          <input value={motivo} maxLength={500} placeholder="Motivo (opcional)" aria-label="Motivo" onChange={e => setMotivo(e.target.value)} />
          {Object.entries(DECISOES).map(([d, texto]) => {
            const Icone = ICONES[d]
            return <BotaoAcao key={d} disabled={gravando} aoClicar={() => decidirMarcados(d)}><Icone size={16} /> {texto}</BotaoAcao>
          })}
          {erro && <p className="erro">{erro}</p>}
        </div>
      )}
      {criar && <Criar m={criar} aoFechar={() => setCriar(null)} />}
    </>
  )
}

// Um mapa. "Não se aplica" e "Já concluído" abrem a confirmação ali mesmo, com o motivo opcional.
function Linha({ m, marcado, aoMarcar, aoCriar, decidir }) {
  const { gravando } = useBora()
  const [decisao, setDecisao] = useState('')
  const [motivo, setMotivo] = useState('')
  const [erro, setErro] = useState('')
  const abrir = d => { setDecisao(d === decisao ? '' : d); setErro('') }
  async function confirmar(e) {
    e.preventDefault()
    const falha = await decidir([m.id], decisao, motivo)
    setErro(falha ?? '')
    if (!falha) setDecisao('')
  }
  return (
    <div className={`mapa-pendente${marcado ? ' marcado' : ''}`}>
      <label className="mapa-nome">
        <input type="checkbox" aria-label={`Marcar ${m.mapa}, ${m.obra}`} checked={marcado} onChange={aoMarcar} />
        <span><b>{m.mapa}</b> · {m.obra}
          <small>{m.servico ? <>Iniciar até <b>{br(m.inicio)}</b> · prazo <b>{br(m.prazo)}</b> · serviço na obra em {br(m.servico)}</> : m.observacao || 'O cronograma não trouxe data para este mapa.'}</small></span>
      </label>
      <div className="mapa-acoes">
        {Object.entries(DECISOES).map(([d, texto]) => {
          const Icone = ICONES[d]
          return <button key={d} type="button" className="secundario discreto com-icone" aria-expanded={d === decisao} disabled={gravando} onClick={() => abrir(d)}><Icone size={16} /> {texto}</button>
        })}
        {aoCriar && <button type="button" className="com-icone" onClick={aoCriar}><Plus size={16} /> Criar demanda</button>}
      </div>
      {decisao && (
        <form className="mapa-confirmar" onSubmit={confirmar} onKeyDown={e => e.key === 'Escape' && setDecisao('')}>
          <input value={motivo} maxLength={500} placeholder="Motivo (opcional)" aria-label="Motivo" onChange={e => setMotivo(e.target.value)} />
          <button key={decisao} autoFocus disabled={gravando}>Confirmar: {DECISOES[decisao].toLowerCase()}</button>
          <button type="button" className="secundario" onClick={() => setDecisao('')}>Cancelar</button>
          {erro && <p className="erro">{erro}</p>}
        </form>
      )}
    </div>
  )
}

function Criar({ m, aoFechar }) {
  const { u, hoje, responsaveis, categoriaMapas, campoDe, gravar, gravarMapa, gravando, avisar, nomeDe } = useBora()
  const opcoes = campoDe('mapa_disciplina')?.opcoes ?? []
  const disciplina = m.disciplinas.map(d => opcoes.find(o => normalizar(o) === normalizar(d))).find(Boolean) ?? ''
  const vencido = m.prazo && m.prazo < hoje
  const inicio = m.inicio && m.inicio > hoje ? m.inicio : hoje
  const [v, setV] = useState({
    titulo: tituloAutomatico('Mapa', m.obra, disciplina || m.mapa), responsavel: '', prioridade: vencido ? 'Urgente' : m.inicio && m.inicio <= hoje ? 'Alta' : 'Média',
    data_inicio_prevista: inicio, prazo: vencido ? '' : m.prazo ?? '', descricao: '',
  })
  const [erro, setErro] = useState('')
  const mudar = k => x => setV(a => ({ ...a, [k]: x }))
  async function criar() {
    const r = await gravar('criar_demanda', { p: { ...v, obra: String(m.obra_id), categoria: categoriaMapas, mapa_disciplina: disciplina, mapa_tipo: 'Criação' } })
    if (r.erro) { setErro(r.erro); return false }
    // tipo de mapa sem disciplina no Bora Instal: liga direto
    const l = disciplina ? {} : await gravarMapa('ligar', { p_demanda: r.data, p_mapa: m.id })
    avisar(l.erro ? 'aviso' : 'ok', l.erro ? `Demanda #${r.data} criada, mas não foi ligada ao mapa: ${l.erro}` : `Demanda #${r.data} criada para ${nomeDe(v.responsavel)}.`)
    aoFechar()
  }
  return (
    <Janela titulo="Criar demanda do mapa" aoFechar={aoFechar} largura={620}>
      <p className="sutil">{m.mapa} · {m.obra}{disciplina && ` · disciplina ${disciplina}`}</p>
      {vencido && <p className="aviso">O prazo recomendado era {br(m.prazo)} e já passou. Combine um prazo novo. O serviço na obra é em {br(m.servico)}.</p>}
      <CampoTexto rotulo="Título *" valor={v.titulo} aoMudar={mudar('titulo')} maxLength={150} />
      <div className="grade-campos c2">
        <CampoEscolha rotulo="Responsável *" opcoes={paraQuemCriar(u, responsaveis)} valor={v.responsavel} aoMudar={mudar('responsavel')} />
        <CampoEscolha rotulo="Prioridade *" opcoes={PRIORIDADES} valor={v.prioridade} aoMudar={mudar('prioridade')} obrigatorio />
        <CampoData rotulo="Início previsto *" valor={v.data_inicio_prevista} aoMudar={mudar('data_inicio_prevista')} />
        <CampoData rotulo="Prazo" valor={v.prazo} aoMudar={mudar('prazo')} />
      </div>
      <CampoTexto rotulo="Descrição" linhas={2} valor={v.descricao} aoMudar={mudar('descricao')} />
      {erro && <p className="erro">{erro}</p>}
      <Ima><BotaoAcao className="criar-mapa" disabled={gravando} aoClicar={criar}><Plus size={17} /> Criar demanda</BotaoAcao></Ima>
    </Janela>
  )
}
