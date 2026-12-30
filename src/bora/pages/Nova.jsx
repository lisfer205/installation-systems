import { useState } from 'react'
import { ListPlus } from 'lucide-react'
import { BotaoAcao, Ima } from '../../comum/efeitos'
import { useBora } from '../lib/dados'
import { AJUDA_INICIO_PREVISTO, PRIORIDADES, brCurta, paraQuemCriar } from '../lib/regras'
import { CampoData, CampoEscolha, CampoTexto, Modos } from '../components/Comuns'
import { EditorCampos, nomesDeTexto } from '../components/CamposCategoria'
import { BlocoApropriacoes, erroDasDatas, useOrcamento } from '../components/Apropriacoes'
import { ligavel, maiorTermino, menorInicio } from '../lib/cronograma'
import Varias from './Varias'
import '../visual-criar.css'

export default function Nova() {
  const { u, meusGrupos } = useBora()
  const [aba, setAba] = useState('uma')
  return (
    <>
      <h2>Nova demanda</h2>
      <p className="sutil">Cadastre já com responsável, prioridade, início previsto e prazo. Para várias de uma vez (ex.: um mapa por obra e disciplina), use Criar várias.</p>
      {!u.pode('criar') && <p className="sutil pequeno">Como líder, você cria demandas para as pessoas do seu grupo ({meusGrupos}).</p>}
      <Modos abas rotulo="Como criar" valor={aba} aoMudar={setAba} opcoes={[['uma', 'Uma demanda'], ['varias', 'Criar várias']]} />
      {/* as duas ficam montadas: trocar de aba não apaga o que foi digitado */}
      <div className="troca" hidden={aba !== 'uma'}><Uma /></div>
      <div className="troca" hidden={aba !== 'varias'}><Varias /></div>
    </>
  )
}

const VAZIA = { titulo: '', obra: '', categoria: '', descricao: '', responsavel: '', prioridade: 'Média', data_inicio_prevista: '', prazo: '' }

export const rotuloDemanda = (e, nomeDe) => `#${e.id} · ${e.titulo} · ${nomeDe(e.responsavel) || 'sem responsável'}${e.prazo ? ` · ${brCurta(e.prazo)}` : ''}`

function Uma() {
  const { u, porId, demandas, opcoesObra, categorias, responsaveis, camposDa, etapasPadrao, nomeDe, carga, limite, gravar, gravando, avisar } = useBora()
  const pessoas = paraQuemCriar(u, responsaveis)
  const [origem, setOrigem] = useState('')
  const [v, setV] = useState(VAZIA)
  const [extras, setExtras] = useState({})
  const [etapas, setEtapas] = useState('')
  const [rodada, setRodada] = useState(0)       // recomeça o formulário dos campos da categoria
  const [erro, setErro] = useState('')
  const orcamento = useOrcamento(v.categoria, v.obra, 'cronograma_editar')
  const [escolhidas, setEscolhidas] = useState([])
  const ligadas = orcamento.linhas ? escolhidas : []      // com apropriações, o início e o prazo saem delas
  const mudar = (k, x) => { setV(a => ({ ...a, [k]: x })); if (k === 'obra') setEscolhidas([]) }
  const padrao = etapasPadrao(v.categoria)
  const defs = camposDa(v.categoria)

  function trocarCategoria(categoria) {
    mudar('categoria', categoria)
    setEtapas(etapasPadrao(categoria).join('\n'))
    setRodada(rodada + 1)
  }
  function duplicar(id) {
    setOrigem(id)
    const e = porId[id]
    if (!e) return
    const naLista = { obra: opcoesObra.some(o => o.id === e.obra), categoria: categorias.includes(e.categoria), responsavel: pessoas.some(p => p.id === e.responsavel) }
    setEscolhidas([])
    setV(Object.fromEntries(Object.keys(VAZIA).map(k => [k, naLista[k] === false ? '' : e[k]])))
    setExtras(Object.fromEntries(camposDa(e.categoria).map(c => [c.id, e[c.id]])))
    setEtapas((e.etapas ?? []).map(r => r.etapa).join('\n'))
    setRodada(rodada + 1)
  }
  async function criar() {
    const p = { ...v, ...Object.fromEntries(defs.filter(c => c.tipo !== 'checklist').map(c => [c.id, extras[c.id] ?? ''])) }
    if (u.pode('editar_etapas')) p.etapas = nomesDeTexto(etapas).map(etapa => ({ etapa, feito: false }))
    const problema = erroDasDatas(ligadas, orcamento.linhas)
    if (problema) { setErro(problema); return false }
    const r = ligadas.length
      ? await gravar('criar_ligadas', { p_lista: [{ ...p, data_inicio_prevista: menorInicio(ligadas), prazo: maiorTermino(ligadas), apropriacoes: ligadas }] })
      : await gravar('criar_demanda', { p })
    setErro(r.erro ?? '')
    if (r.erro) return false
    setEscolhidas([])
    avisar('ok', `Demanda #${r.data} criada para ${nomeDe(v.responsavel)}.`)
    // mantém obra, categoria, responsável, prioridade e datas, para cadastrar em série
    setV({ ...v, titulo: '', descricao: '' })
    setOrigem('')
    setExtras({})
    setEtapas(padrao.join('\n'))
    setRodada(rodada + 1)
  }
  const abertas = v.responsavel && carga(v.responsavel)
  return (
    <div className="cartao formulario">
      {u.pode('duplicar') && (
        <div className="duplicar">
          <CampoEscolha rotulo="Duplicar uma demanda existente (opcional)" valor={origem} aoMudar={duplicar} vazio="Escolha para copiar os campos"
            opcoes={[...demandas].reverse().map(e => ({ id: String(e.id), nome: rotuloDemanda(e, nomeDe) }))} />
        </div>
      )}
      <CampoTexto rotulo="Título *" valor={v.titulo} aoMudar={x => mudar('titulo', x)} maxLength={150} ajuda="Fica em letras maiúsculas ao salvar." />
      <div className="grade-campos c2">
        <CampoEscolha rotulo="Obra" opcoes={opcoesObra} valor={v.obra} aoMudar={x => mudar('obra', x)} vazio="Escolha (ou Geral)" />
        <CampoEscolha rotulo="Categoria" opcoes={categorias} valor={v.categoria} aoMudar={trocarCategoria} />
        <CampoEscolha rotulo="Responsável *" opcoes={pessoas} valor={v.responsavel} aoMudar={x => mudar('responsavel', x)} />
        <CampoEscolha rotulo="Prioridade *" opcoes={PRIORIDADES} valor={v.prioridade} aoMudar={x => mudar('prioridade', x)} obrigatorio />
        <CampoData rotulo="Início previsto *" ajuda={AJUDA_INICIO_PREVISTO} valor={ligadas.length ? menorInicio(ligadas) : v.data_inicio_prevista} aoMudar={x => mudar('data_inicio_prevista', x)} disabled={ligadas.length > 0} />
        <CampoData rotulo="Prazo" valor={ligadas.length ? maiorTermino(ligadas) : v.prazo} aoMudar={x => mudar('prazo', x)} disabled={ligadas.length > 0} />
      </div>
      <BlocoApropriacoes orcamento={orcamento} valor={ligadas} aoMudar={setEscolhidas} serve={ligavel} />
      {v.responsavel && (abertas + 1 > limite
        ? <p className="aviso">{nomeDe(v.responsavel)} já tem {abertas} demandas abertas (limite {limite}). Dá para cadastrar mesmo assim, mas considere redistribuir.</p>
        : <p className="sutil pequeno">{nomeDe(v.responsavel)} tem {abertas} demandas abertas (limite {limite}).</p>)}
      {!v.prazo && !ligadas.length && <p className="sutil pequeno">Sem prazo, a demanda vai aparecer na Faxina.</p>}
      <CampoTexto rotulo="Descrição" linhas={4} valor={v.descricao} aoMudar={x => mudar('descricao', x)} />
      {u.pode('editar_etapas') ? (
        <CampoTexto rotulo="Etapas da demanda" linhas={5} valor={etapas} aoMudar={setEtapas} placeholder={'Uma etapa por linha, na ordem.\nEx.: Levantar quantitativos\nPedir propostas\nEnviar para aprovação'}
          ajuda="Uma etapa por linha. Se a categoria tem etapas padrão, elas já vêm aqui: acrescente, apague ou renomeie só para esta demanda. O responsável marca as feitas. Dá para editar depois em Todas as demandas."
          nota={padrao.length > 0 && `Começa com as etapas padrão de ${v.categoria}. Edite se esta demanda precisar de outras.`} />
      ) : padrao.length > 0 && <p className="sutil pequeno"><b>Etapas da demanda</b> (padrão de {v.categoria}): {padrao.join(' → ')}</p>}
      {defs.some(c => c.tipo !== 'checklist') && (
        <div className="bloco-lista" key={rodada}>
          <h4>Dados de {v.categoria}</h4>
          <EditorCampos campos={defs} valores={{ ...extras, data_inicio_prevista: v.data_inicio_prevista }} mudar={(k, x) => setExtras(a => ({ ...a, [k]: x }))} />
        </div>
      )}
      {erro && <p className="erro">{erro}</p>}
      <Ima><BotaoAcao className="principal" disabled={gravando} aoClicar={criar}><ListPlus size={16} /> Criar demanda</BotaoAcao></Ima>
    </div>
  )
}
