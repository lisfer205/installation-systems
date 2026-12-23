import { useState } from 'react'
import { ChevronDown, Search, SlidersHorizontal } from 'lucide-react'
import { Janela } from '../../comum/ui'
import { normalizar } from '../../comum/util'
import { useBora } from '../lib/dados'
import { ICONE_FAROL, STATUS, aguardandoFornecedor, br, piorCor, podeAndamento, podeCampos, porUrgencia, resumoFornecedores, separar, sinaisMapa } from '../lib/regras'
import { CardDemanda, Modos, TopoDemanda } from '../components/Comuns'
import { CamposLeitura, EtapasLeitura, LinhaFornecedor } from '../components/CamposCategoria'
import { FormDemanda, useFoto } from '../components/FormDemanda'
import { Filtro, useFiltroGrupo } from '../components/Filtros'
import '../visual-painel.css'

const SEM_DISCIPLINA = '(sem disciplina)'
const ordenar = lista => [...lista].sort((a, b) => a.localeCompare(b, 'pt-BR'))
const FILTROS = [['nomeObra', 'Obra', 'Todas'], ['mapa_disciplina', 'Disciplina', 'Todas'], ['nomeResp', 'Responsável', 'Todos'], ['mapa_tipo', 'Tipo', 'Todos'], ['mapa_plataforma', 'Plataforma', 'Todas']]
// indicadores que filtram: só mapas abertos
const ATALHOS = {
  Abertos: () => true,
  'Faróis vermelhos': e => piorCor(e.sinais) === 'vermelho',
  'Aguardando fornecedor': aguardandoFornecedor,
  'Em aprovação': e => Boolean(e.mapa_enviado_aprovacao),
  'Frequenza sem ID': e => e.mapa_plataforma === 'Frequenza' && !e.mapa_id_frequenza,
}
const ORDENS = {
  'Urgência': porUrgencia,
  Obra: (a, b) => a.nomeObra.localeCompare(b.nomeObra, 'pt-BR') || (a.mapa_disciplina || '').localeCompare(b.mapa_disciplina || '', 'pt-BR') || a.id - b.id,
  Prazo: (a, b) => (a.prazo || '9999').localeCompare(b.prazo || '9999') || a.id - b.id,
}

export default function Mapas() {
  const { demandas, categoriaMapas: categoria, camposDa, obraDe, nomeDe, hoje } = useBora()
  const campos = camposDa(categoria)
  const [atalho, setAtalho] = useState('')
  const [busca, setBusca] = useState('')
  const [f, setF] = useState({})
  const [doGrupo, campoGrupo, gruposMarcados] = useFiltroGrupo()
  const [ordem, setOrdem] = useState('Urgência')
  const [fechados, setFechados] = useState(false)
  const [aba, setAba] = useState('cards')
  const [aberto, setAberto] = useState(null)

  const mapas = demandas.filter(e => e.categoria === categoria).map(e => ({ ...e, sinais: sinaisMapa(campos, e, hoje), nomeObra: obraDe(e.obra), nomeResp: nomeDe(e.responsavel) }))
  if (!mapas.length) return <><h2>Mapas</h2><p className="cartao">Nenhuma demanda na categoria {categoria} ainda.</p></>

  // opções da lista do campo, na ordem configurada, mais os valores antigos que não estão mais nela
  const opcoes = k => {
    const lista = campos.find(c => c.id === k)?.opcoes ?? []
    return [...lista, ...ordenar(new Set(mapas.map(e => e[k]).filter(v => v && !lista.includes(v))))]
  }
  const ativos = [...FILTROS.map(([k]) => k), 'status'].filter(k => f[k]?.length).length + (gruposMarcados ? 1 : 0)
  const termo = busca.trim().replace(/^#+/, '')
  const passa = e => {
    if (atalho && !(e.aberta && ATALHOS[atalho](e))) return false
    if (!doGrupo(e)) return false
    if (f.status?.length ? !f.status.includes(e.status) : !fechados && !e.aberta) return false
    if (FILTROS.some(([k]) => f[k]?.length && !f[k].includes(e[k] || ''))) return false
    if (!termo || (/^\d+$/.test(termo) && [String(e.id), ...separar(e.mapa_id_frequenza)].includes(termo))) return true
    return normalizar([e.titulo, e.descricao, e.mapa_id_frequenza].join(' ')).includes(normalizar(termo))
  }
  const lista = mapas.filter(passa).sort(ORDENS[ordem])
  const filtro = ([k, rotulo, vazio], lista) => <Filtro key={k} rotulo={rotulo} vazio={vazio} opcoes={lista} escolhidos={f[k] ?? []} aoMudar={v => setF(x => ({ ...x, [k]: v }))} />
  return (
    <>
      <h2>Mapas</h2>
      <p className="sutil">Andamento de cada mapa: faróis, fornecedores e dados do Frequenza. Toque num card para ver tudo.</p>
      <div className="chips atalhos" role="group" aria-label="Indicadores">
        {Object.entries(ATALHOS).map(([a, teste]) => (
          <button type="button" key={a} className={`chip ${a === atalho ? 'ligado' : ''}`} aria-pressed={a === atalho} title="Toque para filtrar. Toque de novo para tirar o filtro."
            onClick={() => setAtalho(a === atalho ? '' : a)}>{a} <b>{mapas.filter(e => e.aberta && teste(e)).length}</b></button>
        ))}
      </div>
      <div className="busca-mapas">
        <Search size={18} aria-hidden="true" />
        <input className="busca larga" type="search" aria-label="Buscar" placeholder="Título, #ID da demanda ou ID do Frequenza" value={busca} onChange={e => setBusca(e.target.value)} />
      </div>
      <details className="dobra cartao filtros-mapas">
        <summary><SlidersHorizontal size={17} /> Filtros e ordem{ativos > 0 && <span className="quantos">{ativos} ativo{ativos > 1 ? 's' : ''}</span>}<ChevronDown size={18} className="seta" /></summary>
        <div className="filtros">
          {FILTROS.map(x => filtro(x, opcoes(x[0])))}
          {filtro(['status', 'Status', 'Abertos'], STATUS)}
          {campoGrupo}
        </div>
        <div className="linha-form">
          <Modos rotulo="Ordenar por" valor={ordem} aoMudar={setOrdem} opcoes={Object.keys(ORDENS).map(o => [o, o])} />
          <label className="check" title="Por padrão, só os abertos aparecem."><input type="checkbox" checked={fechados} onChange={e => setFechados(e.target.checked)} /> Mostrar concluídos e cancelados</label>
        </div>
      </details>
      <p className="sutil pequeno">{lista.length} de {mapas.length} mapas.</p>
      <Modos abas rotulo="Ver" valor={aba} aoMudar={setAba} opcoes={[['cards', 'Cards'], ['grade', 'Obra × Disciplina']]} />
      {!lista.length ? <p className="cartao">Nenhum mapa com esses filtros.</p>
        : aba === 'grade' ? <Grade lista={lista} />
          : <div className="cards dois cards-mapas">{lista.map(e => <CardDemanda key={e.id} e={e} aoAbrir={() => setAberto(e.id)} extra={<ResumoMapa e={e} />} />)}</div>}
      {aberto && <Detalhe key={aberto} id={aberto} aoFechar={() => setAberto(null)} />}
    </>
  )
}

function ResumoMapa({ e }) {
  const partes = [e.mapa_disciplina, e.mapa_tipo, e.mapa_plataforma && [e.mapa_plataforma, ...separar(e.mapa_id_frequenza).map(v => `#${v}`)].join(' '), e.nomeResp || 'sem responsável',
    resumoFornecedores(e.mapa_fornecedores), e.mapa_enviado_aprovacao && `enviado p/ aprovação ${br(e.mapa_enviado_aprovacao)}`]
  return (
    <>
      <span className="l2">{partes.filter(Boolean).join(' · ')}</span>
      {e.sinais.length > 0 && <span className="l4">{e.sinais.map(s => <span key={s.nome} className="farol" title={`${s.nome}: ${s.texto}`}><i className={`cor-${s.cor}`} />{s.nome}</span>)}</span>}
    </>
  )
}

// cada célula: os mapas daquela obra e disciplina, com a cor do pior farol
function Grade({ lista }) {
  const celulas = {}
  for (const e of lista) {
    const icone = e.status === 'Concluída' ? '✅' : e.status === 'Cancelada' ? '⚫' : ICONE_FAROL[piorCor(e.sinais)] ?? '⚪'
    const daObra = (celulas[e.nomeObra] ??= {})
    ;(daObra[e.mapa_disciplina || SEM_DISCIPLINA] ??= []).push(`${icone} #${e.id}`)
  }
  const disciplinas = ordenar(new Set(lista.map(e => e.mapa_disciplina || SEM_DISCIPLINA))).sort((a, b) => (a === SEM_DISCIPLINA) - (b === SEM_DISCIPLINA))
  return (
    <>
      <p className="sutil pequeno">Cada célula mostra os mapas daquela obra e disciplina, com a cor do pior farol (✅ concluído, ⚪ sem farol). Segue os mesmos filtros acima.</p>
      <div className="tabela-rolavel rolagem-grade">
        <table className="grade-mapas">
          <thead><tr><th>Obra</th>{disciplinas.map(d => <th key={d}>{d}</th>)}</tr></thead>
          <tbody>{ordenar(Object.keys(celulas)).map(o => <tr key={o}><td><b>{o}</b></td>{disciplinas.map(d => <td key={d}>{celulas[o][d]?.map(x => <span key={x}>{x}</span>)}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </>
  )
}

function Detalhe({ id, aoFechar }) {
  const { u, camposDa, hoje } = useBora()
  const [e, atualizar] = useFoto(id)
  if (!e) return null
  const campos = camposDa(e.categoria)
  const sinais = sinaisMapa(campos, e, hoje)
  const fornecedores = campos.find(c => c.id === 'mapa_fornecedores')
  const linhas = e.mapa_fornecedores || []
  const grupos = [['Aguardando resposta', linhas.filter(r => r.solicitado && !r.recebido)], ['Recebidos', linhas.filter(r => r.recebido)], ['Ainda não solicitados', linhas.filter(r => !r.solicitado)]]
  return (
    <Janela titulo="Detalhes do mapa" aoFechar={aoFechar} largura={820}>
      <TopoDemanda e={e} semFarois />
      {sinais.length > 0 && <div className="sinais sinais-mapa">{sinais.map(s => <div key={s.nome} className={`cor-${s.cor}`}>{ICONE_FAROL[s.cor]} <b>{s.nome}:</b> {s.texto}</div>)}</div>}
      {fornecedores && linhas.length > 0 && (
        <div className="bloco-lista">
          <h4>{fornecedores.rotulo}</h4>
          <p className="sutil pequeno">{grupos.map(([nome, l]) => `${nome}: ${l.length}`).join(' · ')}</p>
          {grupos.flatMap(([, l]) => l).map((r, i) => <LinhaFornecedor key={i} r={r} farol={fornecedores.farol} />)}
        </div>
      )}
      {podeCampos(u, e) || podeAndamento(u, e) ? <FormDemanda key={e.versao} e={e} aoFechar={aoFechar} atualizar={atualizar} mapa /> : (
        <>
          <CamposLeitura campos={campos.filter(c => c.tipo !== 'fornecedores')} valores={e} />
          <EtapasLeitura etapas={e.etapas} />
          <p className="sutil pequeno">Você só pode editar os mapas em que é o responsável{u.equipe.length > 0 ? ' e os do seu grupo.' : '.'}</p>
        </>
      )}
    </Janela>
  )
}
