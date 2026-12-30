import { useState } from 'react'
import { Send } from 'lucide-react'
import { Ima } from '../../comum/efeitos'
import { useBora } from '../lib/dados'
import { AJUDA_INICIO_PREVISTO, CAMPOS_DATA, PRIORIDADES, ROTULOS, br, textoCampo } from '../lib/regras'
import { CampoData, CampoEscolha, CampoTexto, IconeGravar } from './Comuns'
import { EditorCampos } from './CamposCategoria'
import { BlocoApropriacoes, TextoApropriacoes, erroDasDatas, useOrcamento } from './Apropriacoes'
import { CATEGORIA_ORCAMENTO, maiorTermino, menorInicio } from '../lib/cronograma'
import '../visual-criar.css'

const CAMPOS = ['titulo', 'obra', 'categoria', 'descricao', 'data_inicio_prevista', 'prazo', 'prioridade', 'responsavel']
export const COR_SUGESTAO = { Pendente: 'amarelo', Aprovada: 'verde', 'Aprovada com ajustes': 'verde', Reprovada: 'vermelho' }

// campos de uma proposta, na ordem da tela: os da demanda e depois os da categoria
export const camposDaProposta = valores => [...[...CAMPOS, 'cancelar'].filter(k => k in valores), ...Object.keys(valores).filter(k => k !== 'cancelar' && !CAMPOS.includes(k))]

export function useTextos() {
  const { campoDe, nomeDe, obraDe } = useBora()
  const rotulo = k => campoDe(k)?.rotulo ?? (k === 'apropriacoes' ? 'Apropriações do orçamento' : ROTULOS[k]) ?? k
  const texto = (k, v, valores) => {      // valores = a proposta inteira: as apropriações precisam da obra
    if (k === 'apropriacoes') return <TextoApropriacoes valor={v} obra={valores?.obra} />
    const c = campoDe(k)
    if (c) return textoCampo(c, v) || '—'
    if (k === 'cancelar') return v === 'sim' ? 'Sim, cancelar' : ''
    if (k === 'obra') return obraDe(v) || '—'
    if (k === 'responsavel') return nomeDe(v) || '—'
    if (k === 'prazo') return br(v) || 'sem prazo'
    return (CAMPOS_DATA.includes(k) ? br(v) : v) || '—'
  }
  return { rotulo, texto }
}

// Formulário de uma sugestão (nova demanda ou alteração) e dos ajustes de quem aprova.
// Numa alteração, dos campos da categoria entram só os protegidos: os outros o responsável preenche direto.
// aoEnviar(valores, texto) devolve a mensagem de erro, se houver.
export function FormProposta({ tipo, inicial, demanda, pessoas, botao, ajustes, motivoInicial = '', aoEnviar }) {
  const { camposDa, opcoesObra, categorias, obraDe, nomeDe, gravando } = useBora()
  const edicao = tipo === 'edicao'
  const [v, setV] = useState({ ...Object.fromEntries(CAMPOS.map(k => [k, demanda?.[k] ?? ''])), ...inicial })
  const [texto, setTexto] = useState(motivoInicial)
  const [erro, setErro] = useState('')
  const mudar = (k, x) => setV(a => ({ ...a, [k]: x, ...(k === 'obra' && { apropriacoes: [] }) }))
  const orcamento = useOrcamento(edicao ? '' : v.categoria, v.obra)
  const ligadas = orcamento.linhas ? v.apropriacoes ?? [] : []
  const defs = edicao ? camposDa(demanda.categoria).filter(c => c.protegido) : camposDa(v.categoria)
  const extras = defs.filter(c => c.tipo !== 'checklist')
  async function enviar(e) {
    e.preventDefault()
    const valores = Object.fromEntries([...CAMPOS, ...extras.map(c => c.id)].map(k => [k, v[k] ?? demanda?.[k] ?? '']))
    if (edicao) valores.cancelar = v.cancelar === 'sim' ? 'sim' : ''
    if (v.apropriacoes?.length && (orcamento.carregando || orcamento.erro)) return setErro('As apropriações desta sugestão ainda não abriram. Espere um pouco e tente de novo.')
    if (ligadas.length) {
      const problema = erroDasDatas(ligadas, orcamento.linhas)
      if (problema) return setErro(problema)
      Object.assign(valores, { apropriacoes: ligadas, data_inicio_prevista: menorInicio(ligadas), prazo: maiorTermino(ligadas) })
    } else if (inicial?.apropriacoes && (!v.apropriacoes?.length || v.categoria !== CATEGORIA_ORCAMENTO)) valores.apropriacoes = []      // tirou todas: a lista vazia apaga
    setErro(await aoEnviar(valores, texto) ?? '')
  }
  const enviarBotao = <button className="com-icone principal" disabled={gravando}><IconeGravar icone={Send} gravando={gravando} /> {botao}</button>
  return (
    <form onSubmit={enviar} className={ajustes ? 'painel' : 'cartao formulario'}>
      {edicao && !ajustes && <p className="sutil pequeno">Mude só o que precisa mudar. Os campos já vêm com os valores atuais.</p>}
      <CampoTexto rotulo={edicao ? 'Título' : 'Título *'} valor={v.titulo} aoMudar={x => mudar('titulo', x)} maxLength={150} placeholder={edicao ? undefined : 'Ex.: MAPA DE SPDA DO NOW 29'} ajuda="Fica em letras maiúsculas ao salvar." />
      <div className="grade-campos c2">
        <CampoEscolha rotulo="Obra" opcoes={opcoesObra} valor={v.obra} aoMudar={x => mudar('obra', x)} nomeDoAtual={obraDe(v.obra)} vazio="Escolha a obra (ou Geral)" obrigatorio={edicao} />
        <CampoEscolha rotulo="Categoria" opcoes={categorias} valor={v.categoria} aoMudar={x => mudar('categoria', x)} />
      </div>
      <CampoTexto rotulo="Descrição" linhas={3} valor={v.descricao} aoMudar={x => mudar('descricao', x)} maxLength={1000} placeholder={edicao ? undefined : 'O que precisa ser feito e por quê'} />
      <div className="grade-campos c2">
        <CampoData rotulo={edicao ? 'Início previsto' : 'Início previsto *'} ajuda={AJUDA_INICIO_PREVISTO} valor={ligadas.length ? menorInicio(ligadas) : v.data_inicio_prevista} aoMudar={x => mudar('data_inicio_prevista', x)} disabled={ligadas.length > 0} />
        <CampoData rotulo={edicao || ajustes ? 'Prazo' : 'Prazo desejado'} valor={ligadas.length ? maiorTermino(ligadas) : v.prazo} aoMudar={x => mudar('prazo', x)} disabled={ligadas.length > 0} />
        <CampoEscolha rotulo={edicao || ajustes ? 'Prioridade' : 'Prioridade sugerida'} opcoes={PRIORIDADES} valor={v.prioridade} aoMudar={x => mudar('prioridade', x)} vazio={edicao || ajustes ? 'Escolha' : 'Opcional'} />
        <CampoEscolha rotulo={edicao || ajustes ? 'Responsável' : 'Responsável sugerido'} opcoes={pessoas} valor={v.responsavel} aoMudar={x => mudar('responsavel', x)} nomeDoAtual={nomeDe(v.responsavel)}
          vazio={edicao || ajustes ? 'Escolha' : 'Opcional'} ajuda={edicao && !ajustes ? 'Para pedir que a demanda passe para outra pessoa.' : undefined} />
      </div>
      <BlocoApropriacoes orcamento={orcamento} valor={ligadas} aoMudar={x => mudar('apropriacoes', x)} />
      {extras.length > 0 && (
        <div className="bloco-lista" key={edicao ? 'edicao' : v.categoria}>
          <h4>Dados de {edicao ? demanda.categoria : v.categoria}{!edicao && !ajustes && <span className="sutil"> (opcional)</span>}</h4>
          <EditorCampos campos={defs} valores={{ ...demanda, ...v }} mudar={mudar} />
        </div>
      )}
      {edicao && <label className="check"><input type="checkbox" checked={v.cancelar === 'sim'} onChange={e => mudar('cancelar', e.target.checked ? 'sim' : '')} /> {ajustes ? 'Cancelar a demanda' : 'Pedir o cancelamento desta demanda'}</label>}
      {ajustes && <CampoTexto rotulo="Comentário para quem sugeriu (opcional)" valor={texto} aoMudar={setTexto} maxLength={300} />}
      {edicao && !ajustes && <CampoTexto rotulo="Motivo *" linhas={3} valor={texto} aoMudar={setTexto} maxLength={500} placeholder="Por que precisa mudar? Ex.: o fornecedor só entrega dia 20." />}
      {erro && <p className="erro">{erro}</p>}
      {ajustes ? enviarBotao : <Ima>{enviarBotao}</Ima>}
    </form>
  )
}
