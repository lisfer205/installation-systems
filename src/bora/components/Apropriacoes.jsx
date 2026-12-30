import { useEffect, useState } from 'react'
import { CalendarRange, Pencil, Save, Search, TriangleAlert, X } from 'lucide-react'
import { BotaoAcao, Carregando } from '../../comum/efeitos'
import { BotaoIcone } from '../../comum/ui'
import { msgErro } from '../../comum/supabase'
import { area, useBora } from '../lib/dados'
import { br, brCurta, camposEditaveis } from '../lib/regras'
import {
  CATEGORIA_ORCAMENTO, SITUACAO, aberta, combina, diaUtil, feita, ligavel, maiorTermino, porDisciplina, preencherDatas, problemaDatas, terminoAoMudar, terminoSugerido,
} from '../lib/cronograma'
import { CampoData, CampoEscolha } from './Comuns'
import '../cronograma.css'

// As apropriações do orçamento da obra. Só busca quando a categoria é Orçamento; obra sem orçamento (ou sem permissão) = null.
// soDe = permissão a mais que a tela exige (criar direto pede cronograma_editar; sugerir, não)
export function useOrcamento(categoria, obra, soDe = 'tela_cronograma') {
  const { u } = useBora()
  const chave = u.pode(soDe) && categoria === CATEGORIA_ORCAMENTO && obra && obra !== 'geral' && u.pode('tela_cronograma') ? String(obra) : ''
  const [r, setR] = useState({})
  useEffect(() => {
    if (!chave) return
    let vale = true
    ;(async () => {
      const obras = await area.rpc('obras_cronograma')
      const tem = obras.data?.some(o => String(o.obra_id) === chave)
      const c = tem ? await area.rpc('abrir_cronograma', { p_obra: Number(chave) }) : {}
      if (vale) setR({ chave, linhas: c.data?.linhas ?? null, erro: msgErro(obras.error ?? c.error) })
    })()
    return () => { vale = false }
  }, [chave])
  return chave && r.chave === chave ? r : { linhas: null, erro: '', carregando: Boolean(chave) }
}

// Início e término de cada apropriação. valor = [{ id, inicio_previsto, fim_previsto }]
export function DatasPorApropriacao({ linhas, valor, aoMudar, aoTirar }) {
  const { hoje } = useBora()
  const [inicio, setInicio] = useState(() => diaUtil(hoje))
  const [modo, setModo] = useState('seguidas')
  const porId = Object.fromEntries(linhas.map(l => [l.id, l]))
  const mudar = (id, x) => aoMudar(valor.map(v => (v.id === id ? { ...v, ...x } : v)))
  const semSugestao = valor.filter(v => !porId[v.id]?.dias_sugeridos).length
  const preencher = () => {      // as já feitas ficam como estão
    const novas = Object.fromEntries(preencherDatas(valor.map(v => porId[v.id] ?? v).filter(l => !feita(l)), inicio, modo === 'seguidas').map(x => [x.id, x]))
    aoMudar(valor.map(v => novas[v.id] ?? v))
  }
  return (
    <div className="cr-datas-lista">
      <div className="cr-preencher">
        <CampoData rotulo="Começar em" valor={inicio} aoMudar={setInicio} />
        <CampoEscolha rotulo="Como" valor={modo} aoMudar={setModo} obrigatorio opcoes={[{ id: 'seguidas', nome: 'Uma depois da outra' }, { id: 'juntas', nome: 'Todas no mesmo início' }]} />
        <button type="button" className="secundario com-icone" disabled={!diaUtil(inicio)} onClick={preencher}><CalendarRange size={16} /> Sugerir datas</button>
      </div>
      <p className="sutil pequeno">O término sugerido conta só dias de segunda a sexta. Pode mudar qualquer data.{semSugestao > 0 && ` ${semSugestao} sem prazo sugerido: preencha o término.`}</p>
      <div className={aoTirar ? 'cr-tira' : ''}>
        <div className="cr-data-item cr-data-topo" aria-hidden="true"><span /><span>Início</span><span>Término</span></div>
        {valor.map(v => {
          const l = porId[v.id] ?? v
          const troca = v.inicio_previsto && v.fim_previsto && v.fim_previsto < v.inicio_previsto
          return (
            <div key={v.id} className="cr-data-item">
              <span className="cr-data-nome"><b>{l.numero}</b> {l.nome}{l.dias_sugeridos > 0 && <small>{l.dias_sugeridos} {l.dias_sugeridos > 1 ? 'dias úteis' : 'dia útil'}</small>}</span>
              <input type="date" aria-label={`Início de ${l.numero}`} value={v.inicio_previsto || ''} onChange={e => mudar(v.id, { inicio_previsto: e.target.value, fim_previsto: terminoAoMudar(l, v, e.target.value) ?? '' })} />
              <input type="date" aria-label={`Término de ${l.numero}`} className={troca ? 'ruim' : ''} aria-invalid={Boolean(troca)} value={v.fim_previsto || ''} title={terminoSugerido(v.inicio_previsto, l.dias_sugeridos) ? `Sugerido: ${br(terminoSugerido(v.inicio_previsto, l.dias_sugeridos))}` : undefined}
                onChange={e => mudar(v.id, { fim_previsto: e.target.value })} />
              {aoTirar && <BotaoIcone icone={X} titulo={`Tirar ${l.numero}`} aoClicar={() => aoTirar(v.id)} tamanho={16} />}
            </div>
          )
        })}
      </div>
    </div>
  )
}

// Escolher apropriações (por disciplina, com busca) e as datas de cada uma
export function SeletorApropriacoes({ linhas, valor, aoMudar, serve = aberta, desta }) {
  const [busca, setBusca] = useState('')
  const marcados = new Set(valor.map(v => v.id))
  const mostrar = linhas.filter(l => (serve(l) || marcados.has(l.id)) && combina(l, busca))
  const outras = l => (l.demandas ?? []).filter(d => d.id !== desta && d.status !== 'Cancelada')
  const tirar = ids => valor.filter(v => !ids.includes(v.id))
  function marcar(novas, sim) {
    if (!sim) return aoMudar(tirar(novas.map(l => l.id)))
    const juntas = [...valor, ...novas.filter(l => !marcados.has(l.id)).map(l => ({ id: l.id, inicio_previsto: l.inicio_previsto ?? '', fim_previsto: l.fim_previsto ?? '' }))]
    const ordem = Object.fromEntries(linhas.map((l, i) => [l.id, i]))
    aoMudar(juntas.sort((a, b) => ordem[a.id] - ordem[b.id]))
  }
  return (
    <>
      <div className="campo-busca"><Search size={18} /><input type="search" className="larga" aria-label="Buscar apropriação" placeholder="Buscar apropriação ou disciplina" value={busca} onChange={e => setBusca(e.target.value)} onKeyDown={e => e.key === 'Enter' && e.preventDefault()} /></div>
      <div className="cr-escolha" role="group" aria-label="Apropriações">
        {!mostrar.length && <p className="sutil pequeno">{busca ? 'Nenhuma com essa busca.' : 'Nenhuma apropriação por fazer nesta obra.'}</p>}
        {porDisciplina(mostrar).map(g => {
          const todas = g.linhas.every(l => marcados.has(l.id))
          return (
            <div key={g.nome}>
              <label className="check cr-disc"><input type="checkbox" checked={todas} onChange={() => marcar(g.linhas, !todas)} /> <b>{g.nome}</b></label>
              {g.linhas.map(l => (
                <label key={l.id} className="check"><input type="checkbox" checked={marcados.has(l.id)} onChange={() => marcar([l], !marcados.has(l.id))} />
                  <span>{l.numero} {l.nome}{outras(l).length > 0 && <small className="sutil"> · já na demanda {outras(l).map(d => `#${d.id}`).join(', ')}</small>}</span></label>
              ))}
            </div>
          )
        })}
      </div>
      {valor.length > 0 && <><h4>{valor.length} {valor.length > 1 ? 'escolhidas' : 'escolhida'}</h4><DatasPorApropriacao linhas={linhas} valor={valor} aoMudar={aoMudar} aoTirar={id => aoMudar(tirar([id]))} /></>}
    </>
  )
}

// Bloco dos formulários de criar e sugerir. Some quando a obra não tem orçamento.
export function BlocoApropriacoes({ orcamento, valor, aoMudar, serve }) {
  if (orcamento.carregando) return <p className="sutil pequeno" role="status">Procurando o orçamento da obra…</p>
  if (orcamento.erro) return <p className="aviso">Não consegui abrir as apropriações: {orcamento.erro}</p>
  if (!orcamento.linhas) return null
  return (
    <div className="bloco-lista cr-bloco">
      <h4>Apropriações do orçamento <span className="sutil">(opcional)</span></h4>
      <p className="sutil pequeno">Escolha o que esta demanda vai levantar. O início previsto e o prazo dela saem das datas abaixo.</p>
      <SeletorApropriacoes linhas={orcamento.linhas} valor={valor} aoMudar={aoMudar} serve={serve} />
    </div>
  )
}
export const erroDasDatas = (valor, linhas) => problemaDatas(valor, id => linhas?.find(l => l.id === id)?.numero ?? `#${id}`)

// "1.3 ENFIAÇÃO (02/01 a 05/01)" de uma sugestão. Só guarda os números: os nomes vêm do orçamento da obra.
export function TextoApropriacoes({ valor, obra }) {
  const { linhas } = useOrcamento(CATEGORIA_ORCAMENTO, obra)
  if (!Array.isArray(valor) || !valor.length) return '—'
  return (
    <span className="cr-texto">{valor.map(v => {
      const l = linhas?.find(x => x.id === v.id) ?? v
      return <span key={v.id}>{l.numero ? `${l.numero} ${l.nome}` : 'Apropriação'} ({brCurta(v.inicio_previsto)} a {brCurta(v.fim_previsto)})</span>
    })}</span>
  )
}

// Na demanda aberta: as apropriações ligadas e, para quem pode, a troca. aoGravar = a demanda mudou de versão.
export function Ligadas({ e, aoGravar }) {
  const { u, gravar, gravando, avisar } = useBora()
  const vale = e.categoria === CATEGORIA_ORCAMENTO && e.obra !== 'geral' && u.pode('tela_cronograma')
  const [lista, setLista] = useState(null)
  const [erro, setErro] = useState('')
  const [valor, setValor] = useState(null)          // null = só vendo
  const orcamento = useOrcamento(valor ? e.categoria : '', e.obra)
  useEffect(() => {
    if (!vale) return
    let vivo = true
    area.rpc('apropriacoes_da_demanda', { p_id: e.id }).then(({ data, error }) => { if (vivo) { setLista(data ?? []); setErro(msgErro(error)) } })
    return () => { vivo = false }
  }, [vale, e.id, e.versao])
  if (!vale) return null
  const edita = u.pode('cronograma_editar') && e.aberta && (e.responsavel === u.id || camposEditaveis(u, e).has('titulo'))

  async function salvar() {
    const problema = erroDasDatas(valor, orcamento.linhas)
    if (problema) { setErro(problema); return false }
    const r = await gravar('ligar_demanda', { p_id: e.id, p_versao: e.versao, p_apropriacoes: valor }, `Apropriações da #${e.id} salvas.`)
    if (r.erro && !r.conflito) { setErro(r.erro); return false }
    if (r.conflito) avisar('erro', r.erro)
    else if (e.prazo && maiorTermino(valor) > e.prazo) avisar('aviso', `O término das apropriações (${br(maiorTermino(valor))}) passa do prazo da #${e.id} (${br(e.prazo)}). O prazo dela não mudou.`)
    setErro(''); setValor(null)
    aoGravar()
    return !r.erro
  }
  return (
    <div className="bloco-lista cr-bloco">
      <h4>Apropriações do orçamento
        {!valor && edita && lista && <button type="button" className="link com-icone" onClick={() => { setErro(''); setValor(lista.map(({ id, inicio_previsto, fim_previsto }) => ({ id, inicio_previsto: inicio_previsto ?? '', fim_previsto: fim_previsto ?? '' }))) }}><Pencil size={14} /> {lista.length ? 'Mudar' : 'Escolher'}</button>}
      </h4>
      {valor ? (
        <>
          <p className="sutil pequeno">Se mudou outros campos desta demanda, salve-os antes.</p>
          {orcamento.carregando ? <Carregando linhas={3} altura={30} /> : orcamento.erro ? <p className="aviso">{orcamento.erro}</p>
            : !orcamento.linhas ? <p className="sutil pequeno">Esta obra não tem orçamento no Orçaí.</p> : <SeletorApropriacoes linhas={orcamento.linhas} valor={valor} aoMudar={setValor} serve={ligavel} desta={e.id} />}
          {erro && <p className="erro">{erro}</p>}
          <div className="acoes quebra-linha">
            <BotaoAcao disabled={gravando || !orcamento.linhas} aoClicar={salvar}><Save size={16} /> Salvar apropriações</BotaoAcao>
            <button type="button" className="secundario" onClick={() => { setValor(null); setErro('') }}>Cancelar</button>
          </div>
        </>
      ) : (
        <>
          {!lista && !erro && <Carregando linhas={2} altura={26} />}
          {erro && <p className="erro">{erro}</p>}
          {lista && !lista.length && !erro && <p className="sutil pequeno">Nenhuma ligada a esta demanda.</p>}
          {lista?.map(l => (
            <div key={l.id} className="cr-ligada">
              <span><b>{l.numero}</b> {l.nome}{l.barram > 0 && <small className="texto-aviso"><TriangleAlert size={13} className="na-linha" /> Falta preço ou quantidade no Orçaí: não dá para concluir.</small>}</span>
              <span className="cr-ligada-fim"><span className={`cr-sit ${l.situacao}`}>{SITUACAO[l.situacao]}</span><small className="sutil">{l.inicio_previsto ? `${brCurta(l.inicio_previsto)} a ${brCurta(l.fim_previsto)}` : 'sem data'}</small></span>
            </div>
          ))}
        </>
      )}
    </div>
  )
}
