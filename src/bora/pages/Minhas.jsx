import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, CircleCheckBig, Lightbulb, Play, Save, ThumbsUp, Undo2 } from 'lucide-react'
import { Janela } from '../../comum/ui'
import { useBora } from '../lib/dados'
import {
  AJUDA_INICIO_PREVISTO, AJUDA_INICIO_REAL, ICONE_SITUACAO, br, brCurta, camposEditaveis, extrasTravados, maisRecente, paraOStatus, podeAndamento, podeCampos,
  podeCheckIn, podeMudarStatus, podeSugerirEdicao, porUrgencia, statusPermitidos,
} from '../lib/regras'
import { CampoData, CampoEscolha, CampoTexto, CardDemanda, Contadores, ItemLista, Modos, TopoDemanda } from '../components/Comuns'
import { AvisoFaltando, CamposLeitura, EditorCampos, Etapas, EtapasLeitura } from '../components/CamposCategoria'

export default function Minhas() {
  const { u, demandas, config } = useBora()
  const [modo, setModo] = useState('cards')
  const [janela, setJanela] = useState(null)      // { id, para }: para = status pedido no botão do card; vazio = a demanda inteira
  const minhas = demandas.filter(e => e.responsavel === u.id)
  const abertas = minhas.filter(e => e.aberta).sort(porUrgencia)
  const fechadas = minhas.filter(e => !e.aberta).sort(maisRecente)
  const atrasadas = abertas.filter(e => e.sem_atualizar).length
  const fechar = () => setJanela(null)
  return (
    <>
      <h2>Minhas demandas</h2>
      <p className="sutil">Toque em “Sem mudança” se nada mudou, ou toque no card para abrir e salvar o que mudou.</p>
      {atrasadas > 0 ? <p className="erro forte">Você tem {atrasadas} {atrasadas === 1 ? 'demanda' : 'demandas'} sem atualizar há {config.dias_alerta_vermelho} dias ou mais.</p>
        : abertas.length > 0 && <p className="ok forte">Tudo atualizado. Bom trabalho!</p>}
      <Contadores abertas={abertas} />
      {!abertas.length && <p className="cartao">Você não tem demandas abertas.</p>}
      {abertas.length > 0 && <Modos rotulo="Ver" valor={modo} aoMudar={setModo} opcoes={[['cards', 'Cards'], ['rapida', 'Atualização rápida']]} />}
      {abertas.length > 0 && (modo === 'rapida' ? <AtualizacaoRapida abertas={abertas} /> : (
        <div className="cards">
          {abertas.map(e => (
            <CardDemanda key={e.id} e={e} aoAbrir={() => setJanela({ id: e.id })}><BotoesCard e={e} pedir={para => setJanela({ id: e.id, para })} /></CardDemanda>
          ))}
        </div>
      ))}
      {fechadas.length > 0 && <Encerradas lista={fechadas} />}
      {janela && (janela.para ? <JanelaStatus key={janela.id} {...janela} aoFechar={fechar} /> : <JanelaDemanda key={janela.id} id={janela.id} aoFechar={fechar} />)}
    </>
  )
}

// Iniciar, Sem mudança e Concluir, com um toque
function BotoesCard({ e, pedir }) {
  const { u, camposDa, gravar, gravando, avisar } = useBora()
  const iniciar = e.status === 'Não Iniciada' && podeMudarStatus(u, e, 'Em Andamento')
  const checkIn = podeCheckIn(u, e)
  const concluir = podeMudarStatus(u, e, 'Concluída')
  if (!iniciar && !checkIn && !concluir) return null
  async function direto(funcao, args, sucesso) {
    const r = await gravar(funcao, { p_id: e.id, p_versao: e.versao, ...args }, sucesso)
    if (r.erro) avisar('erro', r.erro)
  }
  return (
    <div className="botoes-card">
      {iniciar && (
        <button type="button" className="secundario mini com-icone" disabled={gravando} title="Muda para Em Andamento." onClick={() => (paraOStatus(camposDa(e.categoria), e, 'Em Andamento').length
          ? pedir('Em Andamento') : direto('salvar_demanda', { p_alteracoes: { status: 'Em Andamento' } }, `#${e.id} em andamento.`))}><Play size={15} /> Iniciar</button>
      )}
      {checkIn && <button type="button" className="secundario mini com-icone" disabled={gravando} title="Olhei e continua igual: zera os dias sem atualizar." onClick={() => direto('sem_mudanca', {}, `#${e.id}: check-in registrado.`)}><ThumbsUp size={15} /> Sem mudança</button>}
      {concluir && <button type="button" className="secundario mini com-icone" title="Pede confirmação e, se faltar algum campo, só o que falta." onClick={() => pedir('Concluída')}><CircleCheckBig size={15} /> Concluir</button>}
    </div>
  )
}

// A demanda como estava ao abrir a janela: a gravação recusa se alguém mudou depois, e aí a janela passa a mostrar a atual.
function useFoto(id) {
  const { porId } = useBora()
  const [foto, setFoto] = useState(porId[id])
  return [foto ?? porId[id], () => setFoto(null)]
}

// Confirma a mudança de status e pede só os campos que faltam para ela
function JanelaStatus({ id, para, aoFechar }) {
  const { u, camposDa, gravar, gravando } = useBora()
  const [e, atualizar] = useFoto(id)
  const [mudou, setMudou] = useState({})
  const [erro, setErro] = useState('')
  if (!e) return null
  const campos = camposDa(e.categoria)
  const pedir = paraOStatus(campos, e, para)
  const deCampo = pedir.filter(c => c.tipo !== 'checklist')
  const faltaEtapa = pedir.length > deCampo.length
  const travados = extrasTravados(u, e, deCampo)
  const valores = { ...e, ...mudou }
  const mudar = (k, v) => setMudou(m => ({ ...m, [k]: v }))
  const semPermissao = deCampo.length > 0 && !podeCampos(u, e)
  async function salvar() {
    const r = await gravar('salvar_demanda', { p_id: e.id, p_alteracoes: { ...mudou, status: para }, p_versao: e.versao }, `#${e.id}: ${para.toLowerCase()}.`)
    if (!r.erro) return aoFechar()
    setErro(r.erro)
    if (r.conflito) atualizar()
  }
  return (
    <Janela titulo="Mudar o status" aoFechar={aoFechar} largura={520}>
      <p><b>{e.titulo}</b> <span className="sutil">#{e.id}</span></p>
      {pedir.length > 0 ? <p className="sutil pequeno">Para passar para {para}, preencha:</p>
        : <p>{para === 'Concluída' ? 'Concluir esta demanda? A data de conclusão fica como hoje.' : `Passar para ${para}?`}</p>}
      {semPermissao ? <p className="aviso">Você não pode preencher estes campos. Peça a quem pode, ou sugira a alteração.</p> : (
        <>
          <EditorCampos campos={deCampo} valores={valores} mudar={mudar} travados={travados} colunas={1} />
          {travados.size > 0 && <p className="sutil pequeno">Os campos com cadeado só mudam por sugestão: não dá para concluir por aqui.</p>}
          {faltaEtapa && (
            <>
              <p className="sutil pequeno">Marque todas as etapas:</p>
              <Etapas etapas={valores.etapas} aoMudar={v => mudar('etapas', v)} marcar={camposEditaveis(u, e).has('etapas')} editarLista={u.pode('editar_etapas')} />
            </>
          )}
        </>
      )}
      {erro && <p className="erro">{erro}</p>}
      <div className="acoes">
        {!semPermissao && <button type="button" className="com-icone" disabled={gravando} onClick={salvar}><Check size={16} /> {para === 'Concluída' ? 'Concluir' : `Passar para ${para}`}</button>}
        <button type="button" className="secundario" onClick={aoFechar}>Voltar</button>
      </div>
    </Janela>
  )
}

function JanelaDemanda({ id, aoFechar }) {
  const [e, atualizar] = useFoto(id)
  if (!e) return null
  return (
    <Janela titulo="Demanda" aoFechar={aoFechar} largura={760}>
      <TopoDemanda e={e} />
      <Formulario key={e.versao} e={e} aoFechar={aoFechar} atualizar={atualizar} />
    </Janela>
  )
}

function Formulario({ e, aoFechar, atualizar }) {
  const { u, camposDa, gravar, gravando, avisar } = useBora()
  const navegar = useNavigate()
  const [valores, setValores] = useState(e)
  const [justificativa, setJustificativa] = useState('')
  const [erro, setErro] = useState('')
  const mudar = (k, v) => setValores(x => ({ ...x, [k]: v }))
  const campos = camposEditaveis(u, e)
  const andamento = podeAndamento(u, e)
  const prazo = campos.has('prazo')
  const defs = camposDa(e.categoria)
  const extras = defs.length > 0 && podeCampos(u, e)
  const marca = campos.has('etapas')
  const travados = extrasTravados(u, e, defs)
  if (!andamento && !prazo && !extras && !marca && !podeCheckIn(u, e)) return <p className="sutil">Você não pode atualizar esta demanda.</p>

  async function salvar(ev) {
    ev.preventDefault()
    const enviar = [...(andamento ? ['status', 'observacoes', 'aguardando_quem', 'data_inicio'] : []), ...(prazo ? ['prazo', 'data_inicio_prevista'] : []), ...(marca ? ['etapas'] : []),
      ...(extras ? defs.filter(c => c.tipo !== 'checklist' && !travados.has(c.id)).map(c => c.id) : [])]
    const r = await gravar('salvar_demanda', {
      p_id: e.id, p_versao: e.versao, p_justificativa: justificativa, p_alteracoes: Object.fromEntries(enviar.map(k => [k, valores[k] ?? ''])),
    }, `#${e.id} salva.`)
    if (!r.erro) return aoFechar()
    if (!r.conflito) return setErro(r.erro)
    avisar('erro', r.erro)
    atualizar()
  }
  return (
    <form onSubmit={salvar}>
      {extras ? (
        <div className="bloco-lista">
          <h4>Dados de {e.categoria}</h4>
          <EditorCampos campos={defs} valores={valores} mudar={mudar} travados={travados} />
          <AvisoFaltando campos={defs} valores={valores} />
        </div>
      ) : <CamposLeitura campos={defs} valores={e} />}
      {marca ? <Etapas etapas={valores.etapas} aoMudar={v => mudar('etapas', v)} marcar editarLista={u.pode('editar_etapas')} /> : <EtapasLeitura etapas={e.etapas} />}
      {andamento && (
        <>
          <div className="grade-campos c2">
            <CampoEscolha rotulo="Status" opcoes={statusPermitidos(u, e)} valor={valores.status} aoMudar={v => mudar('status', v)} obrigatorio />
            <CampoTexto rotulo="Aguardando quem" valor={valores.aguardando_quem} aoMudar={v => mudar('aguardando_quem', v)} maxLength={120} placeholder="Obrigatório se Bloqueada" />
          </div>
          <CampoTexto rotulo="Observações" linhas={3} valor={valores.observacoes} aoMudar={v => mudar('observacoes', v)} placeholder="Anotações sobre o andamento" />
        </>
      )}
      {(andamento || prazo) && (
        <div className="grade-campos c2">
          <CampoData rotulo="Início previsto" ajuda={AJUDA_INICIO_PREVISTO} valor={valores.data_inicio_prevista} aoMudar={v => mudar('data_inicio_prevista', v)} disabled={!campos.has('data_inicio_prevista')} />
          <CampoData rotulo="Início real" ajuda={AJUDA_INICIO_REAL} valor={valores.data_inicio} aoMudar={v => mudar('data_inicio', v)} disabled={!campos.has('data_inicio')} />
          {prazo && <CampoData rotulo="Prazo" valor={valores.prazo} aoMudar={v => mudar('prazo', v)} />}
          {prazo && !u.pode('prazo_sem_justificativa') && <CampoTexto rotulo="Justificativa da mudança de prazo" valor={justificativa} aoMudar={setJustificativa} maxLength={200} placeholder="Só se mudar o prazo" />}
        </div>
      )}
      {erro && <p className="erro">{erro}</p>}
      <div className="acoes quebra-linha">
        {(andamento || prazo || extras || marca) && <button className="com-icone" disabled={gravando}><Save size={16} /> Salvar</button>}
        {podeSugerirEdicao(u, e) && (e.pendente ? <span className="sutil pequeno">Sugestão de alteração #{e.pendente.id} aguardando o gestor.</span> : (
          <button type="button" className="link com-icone" title="Início previsto, prazo, prioridade, responsável, título, descrição ou cancelamento. O gestor aprova."
            onClick={() => navegar(`/bora/sugerir?demanda=${e.id}`)}><Lightbulb size={15} /> {prazo ? 'Sugerir alteração' : 'Pedir mudança de datas ou outra alteração'}</button>
        ))}
      </div>
    </form>
  )
}

// Todas as demandas abertas numa tabela, para mudar status e observações de uma vez
const EDITAVEIS = ['status', 'observacoes', 'aguardando_quem']
function AtualizacaoRapida({ abertas }) {
  const { u, gravar, gravando, avisar } = useBora()
  const [mudou, setMudou] = useState({})          // { id: { status, observacoes, aguardando_quem, igual } }
  const linhas = abertas.filter(e => podeAndamento(u, e))
  if (!linhas.length) return <p className="cartao">Você não pode mudar o status das suas demandas. Use os cards.</p>
  const mudar = (id, k, v) => setMudou(m => ({ ...m, [id]: { ...m[id], [k]: v } }))

  async function salvar() {
    const itens = linhas.flatMap(e => {
      const m = mudou[e.id] ?? {}
      const campos = Object.fromEntries(EDITAVEIS.filter(k => k in m && m[k].trim() !== (e[k] ?? '').trim()).map(k => [k, m[k].trim()]))
      if (Object.keys(campos).length) return [{ id: e.id, versao: e.versao, alteracoes: campos }]
      return m.igual ? [{ id: e.id, versao: e.versao, alteracoes: null }] : []
    })
    if (!itens.length) return avisar('erro', 'Nada mudou na tabela. Altere uma linha ou marque “Sem mudança”.')
    const { erro, data } = await gravar('salvar_varias', { p_itens: itens })
    if (erro) return avisar('erro', erro)
    if (data.gravadas.length) avisar('ok', `${data.gravadas.length} demanda(s) salva(s).`)
    if (data.conflitos.length) avisar('erro', `Não gravadas porque mudaram enquanto a tela estava aberta: ${data.conflitos.map(i => `#${i}`).join(', ')}. Confira e salve de novo.`)
    Object.entries(data.erros).forEach(([id, texto]) => avisar('erro', `#${id} não foi salva: ${texto}`))
    // o que não deu para salvar continua digitado
    setMudou(m => Object.fromEntries(Object.entries(m).filter(([id]) => id in data.erros)))
  }
  return (
    <>
      <p className="sutil pequeno">Mude o status, as observações e o “aguardando quem” direto na tabela, ou marque “Sem mudança” no que continua igual. No fim, <b>Salvar tudo</b>. Os campos da categoria (ex.: dados do mapa) e o prazo continuam nos cards.</p>
      <div className="tabela-rolavel">
        <table className="rapida">
          <thead><tr><th>#</th><th>Demanda</th><th>Prazo</th><th title="Olhei e continua igual: zera os dias sem atualizar.">Sem mudança</th><th>Status</th><th>Observações</th><th title="Obrigatório se Bloqueada.">Aguardando quem</th></tr></thead>
          <tbody>
            {linhas.map(e => {
              const v = { ...e, ...mudou[e.id] }
              return (
                <tr key={e.id}>
                  <td>{e.id}</td><td className="titulo">{e.titulo}</td><td className="prazo">{ICONE_SITUACAO[e.situacao]} {brCurta(e.prazo) || '—'}</td>
                  <td className="centro-td"><input type="checkbox" aria-label={`Sem mudança na #${e.id}`} checked={Boolean(v.igual)} onChange={x => mudar(e.id, 'igual', x.target.checked)} /></td>
                  <td><select aria-label={`Status da #${e.id}`} value={v.status} onChange={x => mudar(e.id, 'status', x.target.value)}>{statusPermitidos(u, e).map(s => <option key={s}>{s}</option>)}</select></td>
                  <td><input className="larga" aria-label={`Observações da #${e.id}`} value={v.observacoes} onChange={x => mudar(e.id, 'observacoes', x.target.value)} /></td>
                  <td><input aria-label={`Aguardando quem na #${e.id}`} maxLength={120} value={v.aguardando_quem} onChange={x => mudar(e.id, 'aguardando_quem', x.target.value)} /></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <button type="button" className="com-icone salvar-tudo" disabled={gravando} onClick={salvar}><Save size={16} /> Salvar tudo</button>
    </>
  )
}

function Encerradas({ lista }) {
  const { u, gravar, gravando, avisar } = useBora()
  async function reabrir(e) {
    const r = await gravar('salvar_demanda', { p_id: e.id, p_alteracoes: { status: 'Em Andamento' }, p_versao: e.versao }, `#${e.id} reaberta.`)
    if (r.erro) avisar('erro', r.erro)
  }
  return (
    <details className="cartao dobra">
      <summary>Concluídas e canceladas ({lista.length})</summary>
      {lista.slice(0, 50).map(e => (
        <ItemLista key={e.id} e={e} motivo={`${e.status}${e.data_conclusao ? ` em ${br(e.data_conclusao)}` : ''}`}>
          {e.status === 'Concluída' && podeMudarStatus(u, e, 'Em Andamento') && <button type="button" className="link com-icone" disabled={gravando} onClick={() => reabrir(e)}><Undo2 size={14} /> Reabrir</button>}
        </ItemLista>
      ))}
    </details>
  )
}
