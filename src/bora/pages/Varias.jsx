import { useRef, useState } from 'react'
import { CalendarDays, ChevronDown, ListPlus, Plus, X } from 'lucide-react'
import { BotaoIcone, SelecaoMultipla } from '../../comum/ui'
import { BotaoAcao, Ima } from '../../comum/efeitos'
import { useBora } from '../lib/dados'
import { PRIORIDADES, brCurta, obrigatorioEm, paraQuemCriar, tituloAutomatico } from '../lib/regras'
import { CampoData, CampoEscolha, CampoTexto } from '../components/Comuns'
import '../visual-criar.css'

const MAXIMO = 40
const opcoesDe = c => (c.tipo === 'lista' ? c.opcoes : ['Sim', 'Não'])

// Um lote de demandas de uma vez. O que é igual fica em cima; cada linha vira uma demanda. O título se monta sozinho
// ("MAPA DE QUADROS – NOW 29") até a pessoa editar: linha.titulo só existe depois que ela mexeu.
export default function Varias() {
  const { u, opcoesObra, categorias, responsaveis, camposDa, etapasPadrao, nomeDe, obraDe, carga, limite, gravar, gravando, avisar } = useBora()
  const numero = useRef(1)
  const [comum, setComum] = useState({ categoria: '', prioridade: 'Média', inicio: '', prazo: '', descricao: '' })
  const [linhas, setLinhas] = useState([{ n: 1 }])
  const [gerar, setGerar] = useState({ obras: [], disciplinas: [] })
  const [erro, setErro] = useState('')
  const pessoas = paraQuemCriar(u, responsaveis)
  const deCima = (k, v) => setComum(c => ({ ...c, [k]: v }))
  const nova = (valores = {}) => ({ ...valores, n: ++numero.current })
  const mudar = (n, k, v) => setLinhas(l => l.map(x => (x.n === n ? { ...x, [k]: v } : x)))

  // em cada linha entram os campos de lista sem condição e os obrigatórios desde a criação; os outros, depois, no card
  const defs = camposDa(comum.categoria).filter(c => !['fornecedores', 'checklist'].includes(c.tipo) && !c.condicoes.length && (['lista', 'sim_nao'].includes(c.tipo) || obrigatorioEm(c, 'Não Iniciada')))
  const comb = defs.find(c => c.id === 'mapa_disciplina')
  const outros = defs.filter(c => c !== comb)
  const daLinha = [...(comb ? [comb] : []), ...outros]
  const tituloDe = l => l.titulo ?? tituloAutomatico(comum.categoria, l.obra ? obraDe(l.obra) : '', comb ? l[comb.id] : '')
  const vazia = l => !['obra', 'responsavel', 'inicio', 'prazo', ...defs.map(c => c.id)].some(k => l[k]) && !l.titulo?.trim()
  const cheias = linhas.filter(l => !vazia(l))
  const padrao = etapasPadrao(comum.categoria)

  function adicionar() {      // copia a obra, o responsável e os outros campos da última; a disciplina e as datas vêm vazias
    const ultima = linhas.at(-1) ?? {}
    setLinhas([...linhas, nova(Object.fromEntries(['obra', 'responsavel', ...outros.map(c => c.id)].map(k => [k, ultima[k]])))])
  }
  const aGerar = gerar.obras.length * Math.max(1, comb ? gerar.disciplinas.length : 1)
  function gerarLinhas() {
    const { obras, disciplinas, ...comuns } = gerar
    const combinar = comb && disciplinas.length ? disciplinas : [null]
    setLinhas([...cheias, ...obras.flatMap(obra => combinar.map(d => nova({ ...comuns, obra, ...(d && { [comb.id]: d }) })))])
    setGerar({ ...comuns, obras: [], disciplinas: [] })
  }
  const alternar = k => (id, marcado) => setGerar(g => ({ ...g, [k]: marcado ? [...g[k], id] : g[k].filter(x => x !== id) }))

  async function criar() {
    if (!comum.inicio && cheias.some(l => !l.inicio)) {
      setErro('Informe o início previsto em cima (ou em cada linha).')
      return false
    }
    const lista = cheias.map(l => ({
      titulo: tituloDe(l), obra: l.obra ?? '', categoria: comum.categoria, descricao: comum.descricao, prioridade: comum.prioridade, responsavel: l.responsavel ?? '',
      data_inicio_prevista: l.inicio || comum.inicio, prazo: l.prazo || comum.prazo, ...Object.fromEntries(defs.map(c => [c.id, l[c.id] ?? ''])),
    }))
    const { erro: problema, data } = await gravar('criar_varias', { p_lista: lista })
    setErro(problema ?? '')
    if (problema) return false
    avisar('ok', `${data.length} demanda(s) criada(s): #${data[0]}${data.length > 1 ? ` a #${data.at(-1)}` : ''}.`)
    setLinhas([nova()])
  }
  return (
    <>
      <p className="sutil pequeno">Preencha uma vez o que é igual para todas e use uma linha para cada demanda. Cada linha vira uma demanda separada, com o próprio responsável.</p>
      <section className="cartao">
        <h3>Igual para todas</h3>
        <div className="grade-campos c4">
          <CampoEscolha rotulo="Categoria *" opcoes={categorias} valor={comum.categoria} aoMudar={v => deCima('categoria', v)} />
          <CampoEscolha rotulo="Prioridade *" opcoes={PRIORIDADES} valor={comum.prioridade} aoMudar={v => deCima('prioridade', v)} obrigatorio />
          <CampoData rotulo="Início previsto *" valor={comum.inicio} aoMudar={v => deCima('inicio', v)} ajuda="Vale para todas. Para mudar só uma, preencha o início previsto na linha dela." />
          <CampoData rotulo="Prazo" valor={comum.prazo} aoMudar={v => deCima('prazo', v)} ajuda="Vale para todas. Para mudar só uma, preencha o prazo na linha dela." />
        </div>
        <CampoTexto rotulo="Descrição (opcional, vai em todas)" linhas={2} valor={comum.descricao} aoMudar={v => deCima('descricao', v)} />
        {padrao.length > 0 && <p className="sutil pequeno">Cada uma nasce com as etapas padrão de {comum.categoria}: {padrao.join(' → ')}.</p>}
      </section>
      {!comum.categoria ? <p className="nada">Escolha a categoria para montar as linhas.</p> : (
        <>
          <h3>Demandas</h3>
          <details className="cartao dobra dobra-gerar">
            <summary>{comb ? 'Gerar linhas: obras × disciplinas' : 'Gerar linhas: uma por obra'} <ChevronDown size={18} className="seta" /></summary>
            <div className="grade-campos c2">
              <div className="campo">Obras<SelecaoMultipla opcoes={opcoesObra} selecionados={gerar.obras} aoAlternar={alternar('obras')} vazio="Escolha uma ou mais" /></div>
              {comb && <div className="campo">Disciplinas<SelecaoMultipla opcoes={comb.opcoes.map(x => ({ id: x, nome: x }))} selecionados={gerar.disciplinas} aoAlternar={alternar('disciplinas')} vazio="Escolha uma ou mais" /></div>}
              <CampoEscolha rotulo="Responsável" opcoes={pessoas} valor={gerar.responsavel} aoMudar={v => setGerar({ ...gerar, responsavel: v })} />
              {outros.map(c => <CampoEscolha key={c.id} rotulo={c.rotulo} opcoes={opcoesDe(c)} valor={gerar[c.id]} aoMudar={v => setGerar({ ...gerar, [c.id]: v })} />)}
            </div>
            <button type="button" className="secundario com-icone" disabled={!aGerar} onClick={gerarLinhas}><ListPlus size={16} /> {aGerar ? `Gerar ${aGerar} linha${aGerar > 1 ? 's' : ''}` : 'Gerar linhas'}</button>
          </details>
          {linhas.map((l, i) => (
            <div key={l.n} className="cartao linha-lote">
              <div className="lote-topo">
                <span className="numero">{i + 1}</span>
                <input aria-label={`Título da linha ${i + 1}`} title="Montado sozinho. Pode editar." placeholder="Título" maxLength={150} value={tituloDe(l)} onChange={e => mudar(l.n, 'titulo', e.target.value || undefined)} />
                <BotaoIcone icone={X} titulo="Tirar esta linha" aoClicar={() => setLinhas(linhas.length > 1 ? linhas.filter(x => x !== l) : [nova()])} />
              </div>
              <div className="grade-campos lote-campos">
                <CampoEscolha rotulo="Obra" opcoes={opcoesObra} valor={l.obra} aoMudar={v => mudar(l.n, 'obra', v)} vazio="Escolha (ou Geral)" />
                {daLinha.map(c => (['lista', 'sim_nao'].includes(c.tipo)
                  ? <CampoEscolha key={c.id} rotulo={c.rotulo} opcoes={opcoesDe(c)} valor={l[c.id]} aoMudar={v => mudar(l.n, c.id, v)} />
                  : c.tipo === 'data' ? <CampoData key={c.id} rotulo={c.rotulo} valor={l[c.id]} aoMudar={v => mudar(l.n, c.id, v)} />
                    : <CampoTexto key={c.id} rotulo={c.rotulo} valor={l[c.id]} aoMudar={v => mudar(l.n, c.id, v)} />))}
                <CampoEscolha rotulo="Responsável *" opcoes={pessoas} valor={l.responsavel} aoMudar={v => mudar(l.n, 'responsavel', v)} />
              </div>
              <details className="datas-linha">
                <summary title="Início previsto e prazo só desta demanda. Em branco = os de cima."><CalendarDays size={14} /> {rotuloDatas(l)}</summary>
                <div className="grade-campos c2">
                  <CampoData rotulo="Início previsto" valor={l.inicio} aoMudar={v => mudar(l.n, 'inicio', v)} />
                  <CampoData rotulo="Prazo" valor={l.prazo} aoMudar={v => mudar(l.n, 'prazo', v)} />
                </div>
              </details>
            </div>
          ))}
          <div className="acoes fim-lote">
            <button type="button" className="secundario mini com-icone" onClick={adicionar}><Plus size={15} /> Adicionar linha</button>
            <button type="button" className="link" onClick={() => setLinhas([nova()])}>Limpar linhas</button>
          </div>
          <Resumo linhas={cheias} nomeDe={nomeDe} carga={carga} limite={limite} />
          {cheias.length > MAXIMO && <p className="erro">Crie no máximo {MAXIMO} demandas por vez. Tire {cheias.length - MAXIMO} linha(s) ou divida em dois lotes.</p>}
          <div className="pe-lote">
            {erro && <p className="erro quebra">{erro}</p>}
            <Ima><BotaoAcao className="principal" disabled={gravando || !cheias.length || cheias.length > MAXIMO} aoClicar={criar}><ListPlus size={16} /> {cheias.length ? `Criar ${cheias.length} demanda${cheias.length > 1 ? 's' : ''}` : 'Criar demandas'}</BotaoAcao></Ima>
          </div>
        </>
      )}
    </>
  )
}

function rotuloDatas({ inicio, prazo }) {
  if (inicio && prazo) return `${brCurta(inicio)}–${brCurta(prazo)}`
  return inicio ? `de ${brCurta(inicio)}` : prazo ? `até ${brCurta(prazo)}` : 'Datas'
}

// quantas vão ser criadas e para quem, com a carga com que cada pessoa vai ficar
function Resumo({ linhas, nomeDe, carga, limite }) {
  if (!linhas.length) return null
  const porPessoa = {}
  linhas.forEach(l => { porPessoa[l.responsavel || ''] = (porPessoa[l.responsavel || ''] ?? 0) + 1 })
  const pessoas = Object.entries(porPessoa).sort(([a, n], [b, m]) => !a - !b || m - n || nomeDe(a).localeCompare(nomeDe(b)))
  return (
    <p className="resumo-lote"><b>Vai criar {linhas.length} demanda{linhas.length > 1 ? 's' : ''}</b>
      {pessoas.map(([id, n]) => {
        if (!id) return <span key="" className="alerta"><b>{n}</b> sem responsável</span>
        const depois = carga(id) + n
        return <span key={id} className={depois > limite ? 'alerta' : ''}>{nomeDe(id)} <b>{n}</b> · fica com {depois} abertas{depois > limite && `, acima do limite de ${limite}`}</span>
      })}
    </p>
  )
}
