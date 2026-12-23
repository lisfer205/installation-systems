import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Lightbulb, Save } from 'lucide-react'
import { useBora } from '../lib/dados'
import { AJUDA_INICIO_PREVISTO, AJUDA_INICIO_REAL, camposEditaveis, extrasTravados, podeAndamento, podeCampos, podeCheckIn, podeSugerirEdicao, statusPermitidos } from '../lib/regras'
import { CampoData, CampoEscolha, CampoTexto, IconeGravar } from './Comuns'
import { AvisoFaltando, CamposLeitura, EditorCampos, Etapas, EtapasLeitura } from './CamposCategoria'

// A demanda como estava ao abrir a janela: a gravação recusa se alguém mudou depois, e aí a janela passa a mostrar a atual.
export function useFoto(id) {
  const { porId } = useBora()
  const [foto, setFoto] = useState(porId[id])
  return [foto ?? porId[id], () => setFoto(null)]
}

// mapa = a tela Mapas: sem o prazo e sem o pedido de sugestão
export function FormDemanda({ e, aoFechar, atualizar, mapa }) {
  const { u, camposDa, gravar, gravando, avisar } = useBora()
  const navegar = useNavigate()
  const [valores, setValores] = useState(e)
  const [justificativa, setJustificativa] = useState('')
  const [erro, setErro] = useState('')
  const mudar = (k, v) => setValores(x => ({ ...x, [k]: v }))
  const campos = camposEditaveis(u, e)
  const andamento = podeAndamento(u, e)
  const prazo = campos.has('prazo') && !mapa
  const defs = camposDa(e.categoria)
  const extras = defs.length > 0 && podeCampos(u, e)
  const marca = campos.has('etapas')
  const travados = extrasTravados(u, e, defs)
  if (!andamento && !prazo && !extras && !marca && !podeCheckIn(u, e)) return <p className="sutil">Você não pode atualizar esta demanda.</p>

  async function salvar(ev) {
    ev.preventDefault()
    const enviar = [...(andamento ? ['status', 'observacoes', 'aguardando_quem', 'data_inicio'] : []), ...(prazo ? ['prazo'] : []), ...(campos.has('data_inicio_prevista') ? ['data_inicio_prevista'] : []), ...(marca ? ['etapas'] : []),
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
      {(andamento || prazo || mapa) && (
        <div className="grade-campos c2">
          <CampoData rotulo="Início previsto" ajuda={AJUDA_INICIO_PREVISTO} valor={valores.data_inicio_prevista} aoMudar={v => mudar('data_inicio_prevista', v)} disabled={!campos.has('data_inicio_prevista')} />
          <CampoData rotulo="Início real" ajuda={AJUDA_INICIO_REAL} valor={valores.data_inicio} aoMudar={v => mudar('data_inicio', v)} disabled={!campos.has('data_inicio')} />
          {prazo && <CampoData rotulo="Prazo" valor={valores.prazo} aoMudar={v => mudar('prazo', v)} />}
          {prazo && !u.pode('prazo_sem_justificativa') && <CampoTexto rotulo="Justificativa da mudança de prazo" valor={justificativa} aoMudar={setJustificativa} maxLength={200} placeholder="Só se mudar o prazo" />}
        </div>
      )}
      {erro && <p className="erro">{erro}</p>}
      <div className="acoes quebra-linha barra-salvar">
        {(andamento || prazo || extras || marca) && <button className="com-icone" disabled={gravando}><IconeGravar icone={Save} gravando={gravando} /> Salvar</button>}
        {!mapa && podeSugerirEdicao(u, e) && (e.pendente ? <span className="sutil pequeno">Sugestão de alteração #{e.pendente.id} aguardando o gestor.</span> : (
          <button type="button" className="link com-icone" title="Início previsto, prazo, prioridade, responsável, título, descrição ou cancelamento. O gestor aprova."
            onClick={() => navegar(`/bora/sugerir?demanda=${e.id}`)}><Lightbulb size={15} /> {prazo ? 'Sugerir alteração' : 'Pedir mudança de datas ou outra alteração'}</button>
        ))}
      </div>
    </form>
  )
}
