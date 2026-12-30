import { useState } from 'react'
import { Download, Save, Search, SearchX, Trash2 } from 'lucide-react'
import { Janela, SelecaoMultipla } from '../../comum/ui'
import { BotaoAcao, BotaoSegurar, Carregando } from '../../comum/efeitos'
import { normalizar } from '../../comum/util'
import { msgErro } from '../../comum/supabase'
import { useBora } from '../lib/dados'
import {
  ABERTOS, AJUDA_INICIO_PREVISTO, AJUDA_INICIO_REAL, CAMPOS_DATA, PRIORIDADES, ROTULOS, SITUACOES, STATUS, br, brHora, camposEditaveis, extrasTravados, maisRecente,
  paraQuemPassar, podeCampos, porUrgencia, statusPermitidos,
} from '../lib/regras'
import { exportar } from '../lib/excel'
import { Ligadas } from '../components/Apropriacoes'
import { CampoData, CampoEscolha, CampoTexto, CardDemanda, Confirmar, Contadores, IconeGravar, TopoDemanda } from '../components/Comuns'
import { AvisoFaltando, CamposLeitura, EditorCampos, Etapas, EtapasLeitura } from '../components/CamposCategoria'

const POR_VEZ = 30
const SEM_GRUPO = 'sem'
const deTextos = lista => lista.map(x => ({ id: x, nome: x }))

export default function Todas() {
  const bora = useBora()
  const { u, demandas, pessoas, obras, categorias, grupos, camposDa, grupoDe, avisar } = bora
  const [busca, setBusca] = useState('')
  // o líder já abre com os grupos dele marcados (dá para tirar)
  const [f, setF] = useState({ status: ABERTOS, grupo: grupos.filter(g => g.lidero).map(g => g.id) })
  const [quantas, setQuantas] = useState(POR_VEZ)
  const [aberta, setAberta] = useState(null)
  const escolhidos = k => f[k] ?? []
  const alternar = k => (id, marcado) => setF(x => ({ ...x, [k]: marcado ? [...(x[k] ?? []), id] : x[k].filter(y => y !== id) }))

  // quem pode ser responsável e as obras e categorias da lista, mais o que as demandas já usam
  const usados = k => new Set(demandas.map(e => e[k]))
  const opcoesResp = pessoas.filter(p => p.responsavel || usados('responsavel').has(p.id))
  const opcoesObra = [...obras.filter(o => o.ativa || usados('obra').has(o.id)), { id: 'geral', nome: 'Geral' }]
  const opcoesCat = [...categorias, ...[...usados('categoria')].filter(c => c && !categorias.includes(c)).sort()]
  // uma categoria só, com campos de lista (ex.: Mapa): filtros desses campos
  const extras = escolhidos('categoria').length === 1 ? camposDa(f.categoria[0]).filter(c => c.tipo === 'lista' || c.tipo === 'sim_nao') : []

  const passa = e => {
    for (const k of ['responsavel', 'obra', 'categoria', 'status', 'prioridade', 'situacao', ...extras.map(c => c.id)]) {
      if (escolhidos(k).length && !f[k].includes(e[k])) return false
    }
    if (escolhidos('grupo').length && !f.grupo.includes(grupoDe(e.responsavel) ?? SEM_GRUPO)) return false
    const termo = busca.trim().replace(/^#+/, '')
    if (!termo) return true
    return String(e.id) === termo || normalizar([e.titulo, e.descricao, e.observacoes, e.aguardando_quem].join(' ')).includes(normalizar(termo))
  }
  const filtradas = demandas.filter(passa)
  const abertas = filtradas.filter(e => e.aberta).sort(porUrgencia)
  const lista = [...abertas, ...filtradas.filter(e => !e.aberta).sort(maisRecente)]
  const editaAlgo = camposEditaveis(u, {}).size > 0 || u.podeAlgum('andamento_todas', 'prazo_todas') || u.equipe.length > 0
  const filtro = (rotulo, k, opcoes, vazio) => (
    <div className={`campo ${escolhidos(k).length ? 'com-escolha' : ''}`} key={k}>{rotulo}<SelecaoMultipla opcoes={opcoes} selecionados={escolhidos(k)} aoAlternar={alternar(k)} vazio={vazio} /></div>
  )
  return (
    <>
      <h2>Todas as demandas</h2>
      <p className="sutil">Filtre, busque e toque no card para ver o detalhe{editaAlgo ? ' e editar.' : '.'}</p>
      <div className="campo-busca"><Search size={18} aria-hidden="true" /><input className="busca larga" type="search" aria-label="Buscar" placeholder="Título, descrição, observações ou #ID" value={busca} onChange={e => setBusca(e.target.value)} /></div>
      <div className="filtros">
        {filtro('Responsável', 'responsavel', opcoesResp, 'Todos')}
        {filtro('Obra', 'obra', opcoesObra, 'Todas')}
        {filtro('Categoria', 'categoria', deTextos(opcoesCat), 'Todas')}
        {filtro('Status', 'status', deTextos(STATUS), 'Todos')}
        {filtro('Prioridade', 'prioridade', deTextos(PRIORIDADES), 'Todas')}
        {filtro('Situação do prazo', 'situacao', deTextos(SITUACOES), 'Todas')}
        {grupos.length > 0 && filtro('Grupo', 'grupo', [...grupos, { id: SEM_GRUPO, nome: 'Sem grupo' }], 'Todos')}
        {extras.map(c => filtro(c.rotulo, c.id, deTextos(c.tipo === 'lista' ? c.opcoes : ['Sim', 'Não']), 'Todos'))}
      </div>
      <Contadores abertas={abertas} />
      <div className="linha separado">
        <span className="sutil pequeno">{lista.length} de {demandas.length} demandas.</span>
        {u.pode('exportar') && <BotaoAcao className="secundario mini com-icone" aoClicar={() => exportar(lista, bora).catch(e => { avisar('erro', msgErro(e)); return false })}><Download size={15} /> Exportar para Excel</BotaoAcao>}
      </div>
      {!lista.length && <p className="cartao vazio"><SearchX size={28} />Nenhuma demanda com esses filtros.</p>}
      <div className="cards">{lista.slice(0, quantas).map(e => <CardDemanda key={e.id} e={e} responsavel aoAbrir={() => setAberta(e)} />)}</div>
      {lista.length > quantas && <button type="button" className="secundario larga" onClick={() => setQuantas(quantas + POR_VEZ)}>Mostrar mais ({lista.length - quantas} restantes)</button>}
      {aberta && <JanelaDetalhe key={aberta.id} foto={aberta} aoFechar={() => setAberta(null)} />}
    </>
  )
}

// A demanda como estava ao abrir: a gravação recusa se alguém mudou depois, e aí a janela passa a mostrar a atual.
function JanelaDetalhe({ foto, aoFechar }) {
  const { porId, nomeDe } = useBora()
  const [atual, setAtual] = useState(false)
  const e = atual ? porId[foto.id] : foto
  if (!e) return null
  return (
    <Janela titulo="Demanda" aoFechar={aoFechar} largura={900}>
      <TopoDemanda e={e} />
      <p className="sutil pequeno">
        Criada em {br(e.data_criacao) || '—'} por {e.criado_por || '—'} · prazo original {br(e.prazo_original) || '—'} · {e.qtd_reprogramacoes} reprogramação(ões)
        {e.tempo_gasto !== null && ` · tempo gasto ${e.tempo_gasto} dias`}{e.pendente && ` · sugestão #${e.pendente.id} de ${e.pendente.autor} aguardando decisão`}
      </p>
      {e.revisao && <p className="aviso">Revisão pendente: {e.revisao}</p>}
      <Ligadas e={e} aoGravar={() => setAtual(true)} />
      <Detalhe key={e.versao} e={e} aoFechar={aoFechar} aoConflito={() => setAtual(true)} nome={nomeDe(e.responsavel)} />
      <Historico id={e.id} />
      <Excluir e={e} aoFechar={aoFechar} aoConflito={() => setAtual(true)} />
    </Janela>
  )
}

const LEITURA = ['obra', 'categoria', 'responsavel', 'prioridade', 'status', 'prazo', 'aguardando_quem', 'data_inicio_prevista', 'data_inicio', 'data_conclusao', 'descricao', 'observacoes']

function Detalhe({ e, nome, aoFechar, aoConflito }) {
  const { u, camposDa, obraDe, opcoesObra, categorias, responsaveis, nomeDe, carga, limite, gravar, gravando, avisar } = useBora()
  const [valores, setValores] = useState(e)
  const [justificativa, setJustificativa] = useState('')
  const [erro, setErro] = useState('')
  const mudar = (k, v) => setValores(x => ({ ...x, [k]: v }))
  const campos = camposEditaveis(u, e)
  const defs = camposDa(e.categoria)
  const extras = defs.length > 0 && podeCampos(u, e)
  const travados = extrasTravados(u, e, defs)

  if (!campos.size && !extras) {      // só leitura
    const texto = k => (k === 'obra' ? obraDe(e.obra) : k === 'responsavel' ? nome : CAMPOS_DATA.includes(k) ? br(e[k]) : e[k])
    return (
      <>
        <div className="bloco-lista">{LEITURA.filter(texto).map(k => <div key={k} className="quebra"><b>{ROTULOS[k]}:</b> {texto(k)}</div>)}</div>
        <EtapasLeitura etapas={e.etapas} />
        <CamposLeitura campos={defs} valores={e} />
      </>
    )
  }
  const props = k => ({ rotulo: ROTULOS[k], valor: valores[k], aoMudar: v => mudar(k, v), disabled: !campos.has(k) })
  const pedeJustificativa = campos.has('prazo') && !u.pode('prazo_sem_justificativa')

  async function salvar(ev) {
    ev.preventDefault()
    const enviar = [...campos, ...(extras ? defs.filter(c => c.tipo !== 'checklist' && !travados.has(c.id)).map(c => c.id) : [])]
    const r = await gravar('salvar_demanda', {
      p_id: e.id, p_versao: e.versao, p_justificativa: justificativa, p_alteracoes: Object.fromEntries(enviar.map(k => [k, valores[k] ?? ''])),
    }, `#${e.id} salva.`)
    if (r.erro) {
      if (!r.conflito) return setErro(r.erro)
      avisar('erro', r.erro)
      return aoConflito()
    }
    const novo = valores.responsavel
    if (campos.has('responsavel') && novo && novo !== e.responsavel && e.aberta && carga(novo) + 1 > limite) {
      avisar('erro', `${nomeDe(novo)} agora tem ${carga(novo) + 1} demandas abertas, acima do limite.`)
    }
    aoFechar()
  }
  return (
    <form onSubmit={salvar}>
      {extras ? (
        <div className="bloco-lista">
          <h4>Dados de {e.categoria}</h4>
          <EditorCampos campos={defs} valores={valores} mudar={mudar} travados={travados} colunas={3} />
          <AvisoFaltando campos={defs} valores={valores} />
        </div>
      ) : <CamposLeitura campos={defs} valores={e} />}
      {campos.has('etapas') ? (
        <>
          <Etapas etapas={valores.etapas} aoMudar={v => mudar('etapas', v)} marcar editarLista={u.pode('editar_etapas')} />
          {!e.etapas?.length && !u.pode('editar_etapas') && <p className="sutil pequeno">Esta demanda não tem etapas.</p>}
        </>
      ) : <EtapasLeitura etapas={e.etapas} />}
      <CampoTexto {...props('titulo')} maxLength={150} ajuda="Fica em letras maiúsculas ao salvar." />
      <div className="grade-campos c3">
        <CampoEscolha {...props('obra')} opcoes={opcoesObra} nomeDoAtual={obraDe(e.obra)} obrigatorio />
        <CampoEscolha {...props('categoria')} opcoes={categorias} />
        <CampoEscolha {...props('responsavel')} opcoes={paraQuemPassar(u, responsaveis)} nomeDoAtual={nome} />
        <CampoEscolha {...props('prioridade')} opcoes={PRIORIDADES} />
        <CampoEscolha {...props('status')} opcoes={statusPermitidos(u, e)} obrigatorio />
        <CampoData {...props('prazo')} />
      </div>
      <CampoTexto {...props('aguardando_quem')} maxLength={120} ajuda="Obrigatório se Bloqueada." />
      <div className="grade-campos c4">
        <CampoData {...props('data_inicio_prevista')} ajuda={AJUDA_INICIO_PREVISTO} />
        <CampoData {...props('data_inicio')} ajuda={AJUDA_INICIO_REAL} />
        <CampoData {...props('data_conclusao')} rotulo="Data de conclusão" ajuda="Vazia ao concluir = hoje." />
        <CampoTexto rotulo="Justificativa (se mudar o prazo)" valor={justificativa} aoMudar={setJustificativa} maxLength={200} disabled={!pedeJustificativa} />
      </div>
      <CampoTexto {...props('descricao')} linhas={3} />
      <CampoTexto {...props('observacoes')} linhas={3} />
      <CampoTexto {...props('revisao')} ajuda="Apague o texto para tirar a demanda da Faxina." />
      {erro && <p className="erro">{erro}</p>}
      <div className="barra-salvar"><button className="com-icone larga" disabled={gravando}><IconeGravar icone={Save} gravando={gravando} /> Salvar alterações</button></div>
    </form>
  )
}

function Historico({ id }) {
  const { u, historico } = useBora()
  const [linhas, setLinhas] = useState(null)
  const [erro, setErro] = useState('')
  if (!u.pode('ver_historico')) return null
  async function abrir(ev) {
    if (!ev.currentTarget.open || linhas) return
    const { data, error } = await historico(id)
    if (error) setErro(msgErro(error)); else setLinhas(data)
  }
  return (
    <details className="dobra" onToggle={abrir}>
      <summary>Ver histórico de alterações</summary>
      {erro && <p className="erro">{erro}</p>}
      {!linhas && !erro && <Carregando linhas={3} altura={28} />}
      {linhas && !linhas.length && <p className="sutil pequeno">Sem registros.</p>}
      {linhas?.length > 0 && (
        <div className="tabela-rolavel baixa">
          <table>
            <thead><tr><th>Quando</th><th>Quem</th><th>Campo</th><th>Antes</th><th>Depois</th></tr></thead>
            <tbody>{linhas.map((h, i) => <tr key={i}><td className="prazo">{brHora(h.em)}</td><td>{h.quem}</td><td>{ROTULOS[h.campo] ?? h.campo}</td><td>{h.antes}</td><td>{h.depois}</td></tr>)}</tbody>
          </table>
        </div>
      )}
    </details>
  )
}

function Excluir({ e, aoFechar, aoConflito }) {
  const { u, gravar, gravando, avisar } = useBora()
  if (!u.pode('excluir')) return null
  async function excluir() {
    const r = await gravar('excluir_demanda', { p_id: e.id, p_versao: e.versao }, `#${e.id} excluída.`)
    if (!r.erro) return aoFechar()
    avisar('erro', r.erro)
    if (r.conflito) aoConflito()
  }
  return (
    <Confirmar rotulo="Excluir" icone={Trash2} className="perigo mini">
      <p>Excluir <b>#{e.id}</b> de vez? Para guardar o registro, prefira o status Cancelada.</p>
      <BotaoSegurar className="perigo-cheio mini" disabled={gravando} aoConfirmar={excluir}><Trash2 size={15} /> Segure para excluir</BotaoSegurar>
    </Confirmar>
  )
}
