import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase, msgErro } from '../lib/supabase'
import { useSistema } from '../../comum/sistema'
import { brl, num } from '../lib/util'
import { Check, CornerUpLeft, Pencil, X } from 'lucide-react'
import { TIPOS, todas, dia, hora, dataHora, resumoLocais, resumoTarefas, situacao } from '../lib/lancamento'
import { EditarLancamento } from './Lancar'
import { BotaoAlteracoes } from '../components/RegistroAlteracoes'
import { Janela } from '../../comum/ui'
import { SITUACOES_SUGESTAO } from '../components/Sugestoes'
import { BotaoAcao, BotaoSegurar, Carregando, Ima } from '../../comum/efeitos'
import '../visual-gestao.css'

// Alertas que pedem um olhar antes de aprovar (seção 7 da especificação)
function alertas(l) {
  const a = []
  const registrado = new Date(l.concluido_em ?? l.lancado_em)
  if (registrado - new Date(l.termino) > 48 * 36e5) a.push('lançado mais de 48 h depois')
  if (Number(l.horas) > 10) a.push(`${num(Number(l.horas))} h num lançamento só`)
  if (Number(l.horas_fora) > 0) a.push(`${num(Number(l.horas_fora))} h fora do expediente`)
  if (l.tipo === 'retrabalho') a.push('retrabalho (não orçado)')
  if (l.tipo === 'adicional') a.push('adicional (fora da tabela)')
  return a
}

export default function Aprovacao() {
  const { cargo } = useSistema()
  const [aba, setAba] = useState('lancamentos')
  const [obras, setObras] = useState([])
  const [obra, setObra] = useState('')
  const [contagem, setContagem] = useState({ lancamentos: null, sugestoes: null })

  useEffect(() => {
    supabase.from('obras').select('id,nome').order('nome').then(({ data }) => setObras(data ?? []))
  }, [])
  const contar = useCallback((k, n) => setContagem(c => ({ ...c, [k]: n })), [])

  return (
    <div className="gestao aprov">
      <h2>Aprovação</h2>
      <p className="sutil pequeno">
        {cargo === 'gestor'
          ? 'Você dá a aprovação final: só o que você aprova conta no Relatório. Lançamentos de membros passam antes pelo líder da obra (se houver), mas você pode aprovar direto.'
          : 'Você aprova os lançamentos dos membros das suas obras. Depois eles seguem para o gestor, que dá a aprovação final.'}
      </p>
      <div className="linha">
        <div className="segmentos" style={{ maxWidth: 460 }}>
          <button type="button" className={aba === 'lancamentos' ? 'ligado' : ''} onClick={() => setAba('lancamentos')}>
            Lançamentos {contagem.lancamentos ? <span className="contador">{contagem.lancamentos}</span> : null}
          </button>
          <button type="button" className={aba === 'sugestoes' ? 'ligado' : ''} onClick={() => setAba('sugestoes')}>
            Sugestões de ajuste {contagem.sugestoes ? <span className="contador">{contagem.sugestoes}</span> : null}
          </button>
        </div>
        <label>Obra
          <select value={obra} onChange={e => setObra(e.target.value)}>
            <option value="">Todas</option>
            {obras.map(o => <option key={o.id} value={o.id}>{o.nome}</option>)}
          </select>
        </label>
      </div>
      <ContarSugestoes obra={obra} contar={contar} />
      {aba === 'lancamentos' ? <Lancamentos obra={obra} contar={contar} /> : <SugestoesAjuste obra={obra} contar={contar} />}
    </div>
  )
}

// mantém o número da aba de sugestões em dia mesmo com a outra aba aberta
function ContarSugestoes({ obra, contar }) {
  useEffect(() => {
    let q = supabase.from('sugestoes_detalhe').select('id', { count: 'exact', head: true }).eq('pode_decidir', true)
    if (obra) q = q.eq('obra_id', obra)
    q.then(({ count }) => contar('sugestoes', count ?? 0))
  }, [obra, contar])
  return null
}

// ---------------------------------------------------------------------------
// Lançamentos na etapa de quem está olhando
// ---------------------------------------------------------------------------
function Lancamentos({ obra, contar }) {
  const { cargo } = useSistema()
  const [lista, setLista] = useState(null)
  const [extras, setExtras] = useState({ abertos: 0, devolvidos: 0 })
  const [sel, setSel] = useState(new Set())
  const [erro, setErro] = useState('')
  const [ok, setOk] = useState('')
  const [editando, setEditando] = useState(null)   // id do lançamento aberto no editor
  const [pedido, setPedido] = useState(null)       // janela de devolver ou recusar

  const carregar = useCallback(async () => {
    setErro('')
    try {
      const filtro = q => (obra ? q.eq('obra_id', obra) : q)
      const [l, a, d] = await Promise.all([
        todas(() => filtro(supabase.from('lancamentos_detalhe').select('*').eq('status', 'concluido').in('etapa', ['lider', 'gestor'])
          .eq('pode_decidir', true)).order('inicio').order('id')),
        filtro(supabase.from('lancamentos').select('id', { count: 'exact', head: true }).eq('status', 'em_execucao')),
        filtro(supabase.from('lancamentos').select('id', { count: 'exact', head: true }).eq('etapa', 'devolvido')),
      ])
      setLista(l); setExtras({ abertos: a.count ?? 0, devolvidos: d.count ?? 0 }); setSel(new Set())
      contar('lancamentos', l.length)
    } catch (e) { setErro(msgErro(e)) }
  }, [obra, contar])
  useEffect(() => { carregar() }, [carregar])

  const total = useMemo(() => (lista ?? []).filter(l => sel.has(l.id)).reduce((s, l) => s + Number(l.valor_total ?? 0), 0), [lista, sel])

  function alternar(id) {
    setSel(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })
  }

  async function aprovar() {
    setErro(''); setOk('')
    const ids = [...sel]
    if (!ids.length) return false
    const destino = cargo === 'gestor' ? '' : ' e enviar ao gestor'
    if (!confirm(`Aprovar${destino} ${ids.length} lançamento(s), ${brl(total)}?`)) return false
    const { data, error } = await supabase.rpc('aprovar_lancamentos', { p_ids: ids })
    if (error) { setErro(msgErro(error)); return false }
    setOk(cargo === 'gestor' ? `${data} lançamento(s) aprovado(s).` : `${data} lançamento(s) aprovado(s) e enviado(s) ao gestor.`)
    await carregar()
  }

  function devolver(l) {
    setErro(''); setOk('')
    setPedido({
      tipo: 'devolver', titulo: `Devolver o lançamento #${l.id}`, botao: 'Devolver para correção',
      pergunta: `O que ${l.lancado_por_nome.split(' ')[0]} precisa corrigir? (vai ver isto no Lançar)`,
      executar: motivo => decidir('devolver_lancamento', l, motivo, `Lançamento #${l.id} devolvido para correção.`),
    })
  }

  function recusar(l) {
    setErro(''); setOk('')
    setPedido({
      tipo: 'recusar', titulo: `Recusar o lançamento #${l.id}`, botao: 'Segure para recusar',
      pergunta: 'Motivo da recusa (quem lançou vai ver). Recusar encerra o lançamento e libera o saldo:',
      executar: motivo => decidir('recusar_lancamento', l, motivo, `Lançamento #${l.id} recusado.`),
    })
  }

  async function decidir(funcao, l, motivo, msg) {
    const { error } = await supabase.rpc(funcao, { p_id: l.id, p_motivo: motivo })
    if (error) return { erro: msgErro(error) }
    setPedido(null); setOk(msg)
    carregar()
  }

  return (
    <>
      <p className="sutil pequeno">
        {extras.abertos} tarefa(s) ainda em execução{extras.devolvidos ? ` · ${extras.devolvidos} devolvida(s), aguardando correção` : ''}.
      </p>
      {erro && <p className="erro">{erro}</p>}
      {ok && <p className="ok">{ok}</p>}
      {pedido && <JanelaDecisao {...pedido} aoFechar={() => setPedido(null)} />}
      {!lista ? <Carregando altura={150} linhas={3} /> : !lista.length ? <p className="cartao">Nada aguardando a sua aprovação.</p> : (
        <>
          <div className="barra-aprovar">
            <label className="check">
              <input type="checkbox" checked={sel.size === lista.length}
                onChange={e => setSel(e.target.checked ? new Set(lista.map(l => l.id)) : new Set())} />
              Todos ({lista.length})
            </label>
            <Ima><BotaoAcao className="b-aprovar" aoClicar={aprovar} disabled={!sel.size}>
              <Check size={17} /> {cargo === 'gestor' ? 'Aprovar' : 'Aprovar e enviar ao gestor'} {sel.size || ''} {sel.size ? `· ${brl(total)}` : ''}
            </BotaoAcao></Ima>
          </div>
          <div className="cascata">{lista.map(l => {
            const al = alertas(l)
            if (editando === l.id) {
              return (
                <div key={l.id} className="cartao editar-aprovacao">
                  <div className="lanc-topo">
                    <span className={`etiqueta ${l.tipo}`}>{TIPOS[l.tipo]}</span>
                    <span className="sutil pequeno">Editando #{l.id} · {l.obra_nome} · lançado por {l.lancado_por_nome}</span>
                  </div>
                  <EditarLancamento l={l} fechar={() => setEditando(null)}
                    aoSalvar={msg => { setEditando(null); setOk(msg); carregar() }} />
                </div>
              )
            }
            const sit = situacao(l)
            return (
              <div key={l.id} className={`cartao lanc aprovar tipo-${l.tipo} ${sel.has(l.id) ? 'marcado' : ''}`}>
                <label className="check marcar"><input type="checkbox" checked={sel.has(l.id)} onChange={() => alternar(l.id)} /></label>
                <div className="corpo">
                  <div className="lanc-topo">
                    <span className={`etiqueta ${l.tipo}`}>{TIPOS[l.tipo]}</span>
                    <span className="sutil pequeno">{l.obra_nome} · #{l.id}</span>
                    <span className={`status ${sit.classe}`}>{sit.texto}</span>
                    <b className="valor">{brl(Number(l.valor_total ?? 0))}</b>
                  </div>
                  <h3>{l.itens.length ? resumoTarefas(l.itens) : l.tipo === 'improdutivo' ? l.motivo_improdutivo : l.descricao}</h3>
                  {l.itens.length > 0 && <p className="locais">{resumoLocais(l.itens)}</p>}
                  {l.causa && <p className="pequeno">Causa: {l.causa}</p>}
                  {l.itens.length > 0 && l.descricao && <p className="pequeno">{l.descricao}</p>}
                  <div className="horario">
                    <span><small>Início</small>{dia(l.inicio)} {hora(l.inicio)}</span>
                    <span><small>Término</small>{dia(l.termino)} {hora(l.termino)}</span>
                    <span><small>Total</small><b>{num(Number(l.horas ?? 0))} h</b>
                      {Number(l.horas_fora) > 0 && <em className="aviso-fora"> ({num(Number(l.horas_fora))} h fora do expediente)</em>}</span>
                  </div>
                  <p className="pequeno sutil">
                    Lançado por {l.lancado_por_nome}
                    {l.aprovado_lider_nome && ` · aprovado por ${l.aprovado_lider_nome} (líder) em ${dataHora(l.aprovado_lider_em)}`}
                  </p>
                  <table className="colabs-tab">
                    <tbody>
                      {l.colaboradores.map(c => (
                        <tr key={c.id}>
                          <td>{c.nome}</td>
                          <td className="sutil">{c.funcao}</td>
                          <td className="num">{c.participacao != null ? `${num(Number(c.participacao))}%` : ''}</td>
                          <td className="num">{brl(Number(c.valor ?? 0))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {al.length > 0 && <p className="aviso pequeno">⚠ {al.join(' · ')}</p>}
                  {l.sugestoes_pendentes > 0 && <p className="aviso pequeno">💬 {l.sugestoes_pendentes} sugestão(ões) de correção para este lançamento na aba Sugestões de ajuste.</p>}
                  <div className="acoes aprov-acoes">
                    {l.pode_editar && <button className="secundario" onClick={() => { setOk(''); setEditando(l.id) }}><Pencil size={15} /> Editar</button>}
                    <button className="secundario b-devolver" onClick={() => devolver(l)} title="Volta para quem lançou corrigir e reenviar"><CornerUpLeft size={15} /> Devolver</button>
                    <BotaoAlteracoes id={l.id} />
                    <button className="secundario perigo b-recusar" onClick={() => recusar(l)}><X size={15} /> Recusar</button>
                  </div>
                </div>
              </div>
            )
          })}</div>
        </>
      )}
    </>
  )
}

// ---------------------------------------------------------------------------
// Sugestões de ajuste: correção de lançamento (aplica com um clique) e ajuste na base (gestor faz à mão)
// ---------------------------------------------------------------------------
function SugestoesAjuste({ obra, contar }) {
  const [lista, setLista] = useState(null)
  const [verDecididas, setVerDecididas] = useState(false)
  const [pedido, setPedido] = useState(null)       // janela de aceitar ou recusar
  const [erro, setErro] = useState('')
  const [ok, setOk] = useState('')

  const carregar = useCallback(async () => {
    setErro('')
    let q = supabase.from('sugestoes_detalhe').select('*')
    q = verDecididas ? q.neq('status', 'pendente').order('decidido_em', { ascending: false }).limit(40) : q.eq('pode_decidir', true).order('criado_em')
    if (obra) q = q.eq('obra_id', obra)
    const { data, error } = await q
    if (error) return setErro(msgErro(error))
    setLista(data)
    if (!verDecididas) contar('sugestoes', data.length)
  }, [obra, verDecididas, contar])
  useEffect(() => { carregar() }, [carregar])

  function decidir(s, aceitar) {
    setErro(''); setOk('')
    const correcao = s.tipo === 'lancamento'
    setPedido({
      tipo: aceitar ? 'aceitar' : 'recusar',
      titulo: !aceitar ? 'Recusar a sugestão' : correcao ? 'Aceitar e aplicar a correção' : 'Marcar como feita',
      botao: !aceitar ? 'Segure para recusar' : correcao ? 'Aceitar e aplicar' : 'Marcar como feita',
      pergunta: !aceitar ? 'Por que a sugestão não vai ser aceita? (quem sugeriu vai ver)' : correcao
        ? 'Aplicar a correção no lançamento? Resposta para quem sugeriu (opcional):'
        : 'Marcar como feita (você já fez o ajuste na obra)? Resposta para quem sugeriu (opcional):',
      executar: async resposta => {
        const { error } = await supabase.rpc('decidir_sugestao', { p_id: s.id, p_aceitar: aceitar, p_resposta: resposta || null })
        if (error) return { erro: msgErro(error) }
        setPedido(null)
        setOk(aceitar ? (correcao ? `Correção aplicada no lançamento #${s.lancamento_id}.` : 'Sugestão marcada como feita.') : 'Sugestão recusada.')
        carregar()
      },
    })
  }

  return (
    <>
      <label className="check"><input type="checkbox" checked={verDecididas} onChange={e => setVerDecididas(e.target.checked)} /> Ver as já decididas</label>
      {erro && <p className="erro">{erro}</p>}
      {ok && <p className="ok">{ok}</p>}
      {pedido && <JanelaDecisao {...pedido} aoFechar={() => setPedido(null)} />}
      {!lista ? <Carregando altura={150} linhas={3} /> : !lista.length ? <p className="cartao">{verDecididas ? 'Nenhuma sugestão decidida ainda.' : 'Nenhuma sugestão aguardando você.'}</p> : lista.map(s => (
        <div key={s.id} className="cartao">
          <div className="lanc-topo">
            <span className="etiqueta">{s.tipo === 'lancamento' ? `Correção do lançamento #${s.lancamento_id}` : s.assunto || 'Ajuste na obra'}</span>
            <span className="sutil pequeno">{s.obra_nome} · {s.criado_por_nome} · {dataHora(s.criado_em)}</span>
            {s.status !== 'pendente' && <span className={`status sug-${s.status}`}>{SITUACOES_SUGESTAO[s.status]}</span>}
          </div>
          {s.resumo?.length > 0 && <ul className="mudancas">{s.resumo.map((m, i) => <li key={i}>{m}</li>)}</ul>}
          {s.texto && <p>{s.tipo === 'lancamento' ? <><b>Motivo:</b> {s.texto}</> : s.texto}</p>}
          {s.anexo && <Anexo caminho={s.anexo} />}
          {s.resposta && <p className="resposta"><b>Resposta{s.decidido_por_nome ? ` de ${s.decidido_por_nome.split(' ')[0]}` : ''}:</b> {s.resposta}</p>}
          {s.status === 'pendente' && (
            <div className="acoes aprov-acoes">
              <button className="b-aprovar" onClick={() => decidir(s, true)}><Check size={15} /> {s.tipo === 'lancamento' ? 'Aceitar e aplicar' : 'Marcar como feita'}</button>
              {s.tipo === 'lancamento' && <BotaoAlteracoes id={s.lancamento_id} />}
              <button className="secundario perigo b-recusar" onClick={() => decidir(s, false)}><X size={15} /> Recusar</button>
            </div>
          )}
        </div>
      ))}
    </>
  )
}

// Janela de devolver (amarela), recusar (vermelha, segurando o botão) ou aceitar (verde). Só no aceitar o texto é opcional.
function JanelaDecisao({ tipo, titulo, pergunta, botao, executar, aoFechar }) {
  const [texto, setTexto] = useState('')
  const [erro, setErro] = useState('')
  const [indo, setIndo] = useState(false)
  const falta = tipo !== 'aceitar' && !texto.trim()

  async function confirmar() {
    setErro(''); setIndo(true)
    const r = await executar(texto.trim())
    if (r?.erro) { setErro(r.erro); setIndo(false) }
    return r
  }
  return (
    <Janela titulo={titulo} aoFechar={aoFechar}>
      <div className={`decisao ${tipo}`}>
        <label>{pergunta}<textarea rows="3" value={texto} onChange={e => setTexto(e.target.value)} autoFocus /></label>
        {erro && <p className="erro">{erro}</p>}
        <div className="acoes janela-fim">
          <button type="button" className="secundario" onClick={aoFechar}>Cancelar</button>
          {tipo === 'recusar'
            ? <BotaoSegurar className="perigo-cheio" aoConfirmar={confirmar} disabled={falta || indo}><X size={16} /> {botao}</BotaoSegurar>
            : <BotaoAcao className={tipo === 'devolver' ? 'secundario b-devolver' : 'b-aprovar'} aoClicar={confirmar} disabled={falta || indo}>
              {tipo === 'devolver' ? <CornerUpLeft size={16} /> : <Check size={16} />} {botao}</BotaoAcao>}
        </div>
      </div>
    </Janela>
  )
}

function Anexo({ caminho }) {
  const [url, setUrl] = useState(null)
  useEffect(() => {
    supabase.storage.from('atarefando').createSignedUrl(caminho, 3600).then(({ data }) => setUrl(data?.signedUrl ?? null))
  }, [caminho])
  if (!url) return null
  return <a href={url} target="_blank" rel="noreferrer" className="anexo-previa"><img src={url} alt="Print enviado com a sugestão" /></a>
}
