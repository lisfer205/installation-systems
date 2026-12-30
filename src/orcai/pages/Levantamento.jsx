import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Ban, ChevronRight, Circle, CircleCheck, CircleDot, ClipboardPaste, Copy, CopyPlus, FolderInput, PanelLeftClose, PanelLeftOpen, Pencil, Plus, ShieldCheck, Trash2, TriangleAlert } from 'lucide-react'
import { supabase, msgErro } from '../lib/supabase'
import { useSistema } from '../../comum/sistema'
import { carregarInsumos } from '../lib/base'
import { aceitaEdicao, BARRAM, brl, buscarTudo, normalizar, porNumero, qtd, resumoBarram, SITUACOES } from '../lib/util'
import { BotaoIcone, Chave } from '../../comum/ui'
import BuscaInsumo from '../components/BuscaInsumo'
import Multiplicador from '../components/Multiplicador'
import ColarExcel from '../components/ColarExcel'
import CopiarDe from '../components/CopiarDe'
import MoverPara from '../components/MoverPara'
import Itens from '../components/Itens'
import { TarefasDaApropriacao } from '../components/Tarefas'
import { EditarApropriacao, EditarSub, Verba } from '../components/FormulariosLev'
import { BotaoAjuda } from '../components/Ajuda'
import { CampoBusca, ConfirmarExclusao } from '../components/Visual'
import { BotaoAcao, Carregando, Ima } from '../../comum/efeitos'

// Tela estreita: a lista começa recolhida e fecha ao escolher. Tela larga: fica como a pessoa deixou neste aparelho.
const CHAVE_LISTA = 'orcai_lista_apropriacoes'
const estreita = () => matchMedia('(max-width: 900px)').matches

const ICONE = { a_fazer: Circle, fazendo: CircleDot, pronta: CircleCheck, aprovada: ShieldCheck, nao_se_aplica: Ban }

export default function Levantamento({ rev, aoMudar }) {
  const { apr } = useParams()
  const ir = useNavigate()
  const [lista, setLista] = useState(null)
  const [disciplinas, setDisciplinas] = useState([])
  const [parametros, setParametros] = useState([])
  const [usuarios, setUsuarios] = useState([])
  const [filtro, setFiltro] = useState('')
  const [todas, setTodas] = useState(false)
  const [aberta, setAberta] = useState(() => !estreita() && localStorage.getItem(CHAVE_LISTA) !== 'recolhida')
  const [erro, setErro] = useState('')

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.from('apropriacoes_calc').select('*').eq('revisao_id', rev.id).order('id')
    error ? setErro(msgErro(error)) : setLista(data.sort(porNumero))
  }, [rev.id])
  useEffect(() => { carregarInsumos().catch(() => {}) }, [])   // a busca já encontra a base pronta
  useEffect(() => {
    carregar()
    supabase.from('disciplinas').select('*').order('numero').then(({ data }) => setDisciplinas(data ?? []))
    supabase.from('parametros').select('id,nome,grupo,valor').eq('revisao_id', rev.id).order('id').then(({ data }) => setParametros(data ?? []))
    supabase.rpc('pessoas_do_sistema').then(({ data }) => setUsuarios(data ?? []))
  }, [carregar, rev.id])

  // depois de salvar vários itens seguidos, atualiza os totais uma vez só
  const espera = useRef(null)
  const mudou = useCallback(() => {
    clearTimeout(espera.current)
    espera.current = setTimeout(() => { carregar(); aoMudar() }, 700)
  }, [carregar, aoMudar])
  useEffect(() => () => clearTimeout(espera.current), [])

  function mostrarLista(v) {
    setAberta(v)
    if (!estreita()) localStorage.setItem(CHAVE_LISTA, v ? 'aberta' : 'recolhida')
  }

  if (erro) return <p className="erro">{erro}</p>
  if (!lista) return <Carregando linhas={6} altura={42} />
  const sel = apr ? lista.find(a => a.numero === apr) : lista.find(a => a.situacao !== 'nao_se_aplica')
  const f = normalizar(filtro)
  const visiveis = lista.filter(a => (f ? normalizar(`${a.numero} ${a.nome}`).includes(f) : todas || a.situacao !== 'nao_se_aplica' || a.id === sel?.id))
  const quantas = s => lista.filter(a => a.situacao === s).length
  const escondidas = quantas('nao_se_aplica'), prontas = quantas('pronta'), aprovadas = quantas('aprovada')
  return (
    <div className={`lev revelar ${aberta ? '' : 'recolhida'}`}>
      {!aberta && (
        <button type="button" className="secundario com-icone lev-mostrar" aria-expanded={false} onClick={() => mostrarLista(true)}>
          <PanelLeftOpen size={17} /> Apropriações
        </button>
      )}
      {aberta && <aside className="lev-menu">
        <div className="lev-busca">
          <CampoBusca value={filtro} onChange={e => setFiltro(e.target.value)} placeholder="Procurar apropriação…" aria-label="Procurar apropriação" />
          <BotaoIcone icone={PanelLeftClose} titulo="Recolher a lista de apropriações" aria-expanded aoClicar={() => mostrarLista(false)} />
        </div>
        <p className="sutil pequeno lev-conta">{prontas} {prontas === 1 ? 'pronta' : 'prontas'} · {aprovadas} {aprovadas === 1 ? 'aprovada' : 'aprovadas'} · {lista.length - escondidas} no total</p>
        <div className="lev-lista">
          {disciplinas.map(d => {
            const aprs = visiveis.filter(a => a.disciplina_id === d.id)
            if (!aprs.length) return null
            return (
              <div key={d.id}>
                <div className="lev-disc"><span>{d.numero} {d.nome}</span><span>{brl(aprs.reduce((s, a) => s + a.total, 0))}</span></div>
                {aprs.map(a => {
                  const Icone = ICONE[a.situacao]
                  return (
                    <button type="button" key={a.id} className={`lev-apr ${a.id === sel?.id ? 'sel' : ''} ${a.situacao}`} onClick={() => { ir(`/orcai/obras/${rev.obra_id}/levantamento/${a.numero}`); if (estreita()) setAberta(false) }}>
                      <Icone size={15} className="situacao" aria-label={SITUACOES[a.situacao]} />
                      <span className="nome">{a.numero} {a.nome}</span>
                      <span className="valor">{a.pendencias > 0 && <TriangleAlert size={13} className="alerta" aria-label={`${a.pendencias} pendências`} />}{a.itens || a.tarefas ? brl(a.total) : '–'}</span>
                    </button>
                  )
                })}
              </div>
            )
          })}
          {!visiveis.length && <p className="sutil pequeno">Nada encontrado.</p>}
        </div>
        {escondidas > 0 && !f && <Chave ligado={todas} aoMudar={setTodas} rotulo={`Mostrar ${escondidas} que não se aplicam`} />}
      </aside>}
      <section className="lev-corpo">
        {sel ? <Apropriacao key={sel.id} apr={sel} lista={lista} rev={rev} parametros={parametros} usuarios={usuarios} aoMudar={mudou} aoMudarJa={carregar} />
          : <div className="cartao vazio"><p>Escolha uma apropriação na lista.</p></div>}
      </section>
    </div>
  )
}

function Apropriacao({ apr, lista, rev, parametros, usuarios, aoMudar, aoMudarJa }) {
  const { usuario, pode, gestor } = useSistema()
  const [busca] = useSearchParams()
  const alvoSub = +busca.get('sub') || null
  const alvoItem = +busca.get('item') || null
  const alvoTarefa = +busca.get('tarefa') || null
  const [subs, setSubs] = useState(null)
  const [itens, setItens] = useState([])
  const [maoObra, setMaoObra] = useState(0)
  const [abertas, setAbertas] = useState(new Set())
  const [janela, setJanela] = useState(null)      // 'nova' | 'copiar' | 'editar'
  const [erro, setErro] = useState('')
  const [barrada, setBarrada] = useState(null)    // { acao, falta }: pendências que impediram a mudança de situação
  const [indo, setIndo] = useState(null)          // situação escolhida, enquanto confere e grava
  const [desfazer, setDesfazer] = useState(null)  // { texto, acao }
  const [saindo, setSaindo] = useState(null)      // subapropriação que espera a confirmação para sair
  const [movendo, setMovendo] = useState(null)    // subapropriação que vai para outra apropriação

  const podeEditar = a => aceitaEdicao(rev, gestor) && (a.situacao !== 'aprovada' || gestor) && (pode('editar_todas')
    || (pode('editar_levantamento') && (!a.responsavel_id || a.responsavel_id === usuario.id)))
  const edita = podeEditar(apr)
  const estrutura = aceitaEdicao(rev, gestor) && (apr.situacao !== 'aprovada' || gestor) && pode('estrutura')

  const carregar = useCallback(async abrir => {
    try {
      const [s, i] = await Promise.all([
        buscarTudo(() => supabase.from('subapropriacoes').select('*').eq('apropriacao_id', apr.id).order('ordem').order('id')),
        buscarTudo(() => supabase.from('itens_calc').select('*').eq('apropriacao_id', apr.id).order('ordem').order('id')),
      ])
      setSubs(s); setItens(i)
      // muita coisa: abre só a primeira (ou a que veio do link)
      setAbertas(v => (abrir ? new Set([...v, abrir]) : v.size ? v : new Set(i.length <= 150 ? s.map(x => x.id) : [alvoSub ?? s[0]?.id])))
    } catch (e) { setSubs([]); setErro(msgErro(e)) }
  }, [apr.id, alvoSub])
  useEffect(() => { carregar() }, [carregar])
  useEffect(() => { setBarrada(null) }, [apr.pendencias])   // corrigiu algo: o aviso ficou velho
  useEffect(() => { if (alvoSub) setAbertas(v => new Set([...v, alvoSub])) }, [alvoSub])
  useEffect(() => {
    if (!desfazer) return
    const t = setTimeout(() => setDesfazer(null), 10000)
    return () => clearTimeout(t)
  }, [desfazer])

  const porSub = useMemo(() => {
    const m = new Map()
    for (const i of itens) { if (!m.has(i.subapropriacao_id)) m.set(i.subapropriacao_id, []); m.get(i.subapropriacao_id).push(i) }
    return m
  }, [itens])
  const totais = useMemo(() => itens.reduce((t, i) => { t[i.classe] += i.total; return t }, { material: 0, servico: 0 }), [itens])

  // recarrega só os itens que mudaram
  const recarregarItens = useCallback(async ids => {
    const { data, error } = await supabase.from('itens_calc').select('*').in('id', ids)
    if (error) return setErro(msgErro(error))
    setItens(v => {
      const novos = new Map(data.map(i => [i.id, i]))
      const fica = v.filter(i => !ids.includes(i.id) || novos.has(i.id)).map(i => novos.get(i.id) ?? i)
      const ja = new Set(fica.map(i => i.id))
      return [...fica, ...data.filter(i => !ja.has(i.id))].sort((a, b) => a.ordem - b.ordem || a.id - b.id)
    })
    aoMudar()
  }, [aoMudar])

  // devolve a mensagem de erro, ou nada se deu certo
  async function mudarApr(campos, esperar) {
    setErro('')
    const { error } = await supabase.from('apropriacoes').update(campos).eq('id', apr.id)
    if (error) return msgErro(error)
    const lida = aoMudarJa()
    if (esperar) await lida
  }
  // Pronta e aprovada não aceitam item sem preço, sem quantidade ou sem multiplicador. Se não der, o seletor volta sozinho.
  async function mudarSituacao(nova) {
    setErro(''); setBarrada(null); setIndo(nova)
    const falha = await (async () => {
      if (nova === 'aprovada' || (nova === 'pronta' && apr.situacao !== 'aprovada')) {
        const { data, error } = await supabase.from('pendencias').select('problema,tarefa_id').eq('revisao_id', rev.id).eq('apropriacao_id', apr.id).in('problema', BARRAM)
        if (error) return msgErro(error)
        if (data.length) return setBarrada({ acao: nova === 'pronta' ? 'marcar como pronta' : 'aprovar', falta: resumoBarram(data) })
      }
      return mudarApr({ situacao: nova }, true)
    })()
    if (falha) setErro(falha)
    setIndo(null)
  }
  async function duplicar(s) {
    setErro('')
    const { data, error } = await supabase.rpc('copiar_sub', { p_sub: s.id, p_apropriacao: apr.id, p_nome: `${s.nome} (CÓPIA)` })
    if (error) { setErro(msgErro(error)); return false }
    await carregar(data); aoMudar()
  }
  // devolve a mensagem de erro, ou nada se deu certo
  async function trocarApr(s, destino, ordem) {
    const { error } = await supabase.from('subapropriacoes').update({ apropriacao_id: destino, ordem }).eq('id', s.id).select('id').single()
    if (error) return msgErro(error)
  }
  // entra no fim do destino; Desfazer devolve para o mesmo lugar
  async function moverSub(s, destino) {
    const { data, error } = await supabase.from('subapropriacoes').select('ordem').eq('apropriacao_id', destino.id).order('ordem', { ascending: false }).limit(1)
    if (error) return msgErro(error)
    const falha = await trocarApr(s, destino.id, (data[0]?.ordem ?? 0) + 1)
    if (falha) return falha
    const voltou = destino.situacao === 'nao_se_aplica'
    if (voltou) {
      const { error: e } = await supabase.from('apropriacoes').update({ situacao: 'fazendo' }).eq('id', destino.id)
      if (e) setErro(`${s.nome} foi movida, mas ${destino.numero} continua como "não se aplica": ${msgErro(e)}`)
    }
    await carregar(); aoMudar()
    setDesfazer({
      texto: `${s.nome} foi para ${destino.numero} ${destino.nome}.`,
      acao: async () => {
        const f = await trocarApr(s, apr.id, s.ordem)
        if (f) return setErro(f)
        if (voltou) await supabase.from('apropriacoes').update({ situacao: 'nao_se_aplica' }).eq('id', destino.id)
        await carregar(s.id); aoMudar()
      },
    })
  }
  // devolve a mensagem de erro, ou nada se deu certo
  async function excluirSub(s) {
    const { error } = await supabase.from('subapropriacoes').delete().eq('id', s.id)
    if (error) return msgErro(error)
    await carregar(); aoMudar()
  }
  // vazia sai direto; com itens, confirma antes
  async function pedirExclusao(s) {
    const n = porSub.get(s.id)?.length
    if (n) return setSaindo({ id: s.id, nome: s.nome, n })
    const falha = await excluirSub(s)
    if (falha) setErro(falha)
  }

  const aprovada = apr.situacao === 'aprovada'
  const indicador = parametros.find(p => p.id === apr.indicador_id)
  const total = totais.material + totais.servico + maoObra
  const proximaOrdem = Math.max(0, ...(subs ?? []).map(s => s.ordem)) + 1
  return (
    <>
      <div className="apr-topo">
        <div className="apr-titulo">
          <h3>{apr.numero} {apr.nome} <BotaoAjuda apr={apr} usuarios={usuarios} />{estrutura && <BotaoIcone icone={Pencil} titulo="Editar apropriação" aoClicar={() => setJanela('editar')} tamanho={15} />}</h3>
          <span className="sutil pequeno">
            {apr.codigo_sienge ? `Sienge ${apr.codigo_sienge}` : <span className="texto-aviso">sem código do Sienge</span>}
            {apr.grupo && ` · ${apr.grupo}`}
            {indicador && !indicador.valor && <span className="texto-aviso"> · {indicador.nome.toLowerCase()} sem valor em Dados da obra</span>}
            {apr.responsavel_id && ` · ${usuarios.find(u => u.id === apr.responsavel_id)?.nome ?? ''}`}
          </span>
        </div>
        <dl className="numeros">
          <div><dt>Material</dt><dd>{brl(totais.material)}</dd></div>
          {totais.servico > 0 && <div><dt>Serviço</dt><dd>{brl(totais.servico)}</dd></div>}
          {maoObra > 0 && <div><dt>Mão de obra</dt><dd>{brl(maoObra)}</dd></div>}
          {indicador?.valor > 0 && indicador.nome !== 'VERBA' && <div><dt title={`${qtd(indicador.valor)} no total`}>Por {indicador.nome.toLowerCase()}</dt><dd>{brl(total / indicador.valor)}</dd></div>}
          <div className="forte"><dt>Total</dt><dd>{brl(total)}</dd></div>
        </dl>
        <span className="campo-situacao">
          {aprovada && <ShieldCheck size={18} className="selo-aprovada" aria-hidden="true" />}
          <select value={indo ?? apr.situacao} disabled={!edita || indo != null || (aprovada && !gestor)} aria-label="Situação" className={`sel-situacao ${indo ?? apr.situacao}`}
            title={aprovada && !gestor ? 'Só o gestor tira a aprovação' : undefined} onChange={e => mudarSituacao(e.target.value)}>
            {Object.entries(SITUACOES).filter(([k]) => k !== 'aprovada' || gestor || aprovada).map(([k, v]) => (
              <option key={k} value={k} disabled={k === 'aprovada' && !['pronta', 'aprovada'].includes(apr.situacao)}>{v}</option>
            ))}
          </select>
        </span>
      </div>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {barrada && <p className="erro" role="alert">Não dá para {barrada.acao}: {barrada.falta}. <Link to={`/orcai/obras/${rev.obra_id}/pendencias`}>Ver em Pendências</Link></p>}
      {!edita && <p className="aviso pequeno">{rev.situacao === 'fechada' ? 'Revisão fechada: só leitura.' : rev.entregue_em && !gestor ? 'Obra entregue: só o gestor edita.' : aprovada && !gestor ? 'Aprovada: só o gestor edita.' : 'Você pode ver, mas não editar esta apropriação.'}</p>}

      {!subs ? <Carregando linhas={3} /> : subs.map(s => (
        <Sub key={s.id} sub={s} itens={porSub.get(s.id) ?? []} parametros={parametros} edita={edita} rev={rev} alvoItem={alvoItem} aberta={abertas.has(s.id)}
          aoAbrir={() => setAbertas(v => { const n = new Set(v); n.has(s.id) ? n.delete(s.id) : n.add(s.id); return n })}
          recarregarItens={recarregarItens} recarregar={async () => { await carregar(s.id); aoMudar() }}
          aoDuplicar={() => duplicar(s)} aoMover={() => setMovendo(s)} aoExcluir={() => pedirExclusao(s)} aoDesfazer={setDesfazer} />
      ))}
      {subs && !subs.length && <div className="cartao vazio"><p className="sutil">Nenhuma subapropriação ainda. Crie uma (ex.: "Aptos de canto", "Hall", "Garagem") ou copie de outra.</p></div>}
      {edita && subs && (
        <div className="acoes">
          <Ima><button type="button" className={`com-icone ${subs.length ? 'secundario' : ''}`} onClick={() => setJanela('nova')}><Plus size={17} /> Subapropriação</button></Ima>
          <button type="button" className="secundario com-icone" onClick={() => setJanela('copiar')}><Copy size={16} /> Copiar de…</button>
        </div>
      )}
      {subs && <TarefasDaApropriacao apr={apr} rev={rev} parametros={parametros} edita={edita} alvo={alvoTarefa} aoMudar={aoMudar} aoCarregar={setMaoObra} />}
      {janela === 'nova' && (
        <EditarSub parametros={parametros} aoFechar={() => setJanela(null)} salvar={async f => {
          const { data, error } = await supabase.from('subapropriacoes').insert({ ...f, apropriacao_id: apr.id, ordem: proximaOrdem }).select('id').single()
          if (error) return msgErro(error)
          await carregar(data.id); aoMudar()
        }} />
      )}
      {janela === 'copiar' && <CopiarDe rev={rev} apropriacao={apr} aoFechar={() => setJanela(null)} aoCopiar={async id => { await carregar(id); aoMudar() }} />}
      {janela === 'editar' && <EditarApropriacao apr={apr} parametros={parametros} usuarios={usuarios} salvar={campos => mudarApr(campos)} aoFechar={() => setJanela(null)} />}
      {movendo && <MoverPara sub={movendo} destinos={lista.filter(a => a.id !== apr.id && podeEditar(a))} mover={d => moverSub(movendo, d)} aoFechar={() => setMovendo(null)} />}
      {saindo && (
        <ConfirmarExclusao titulo="Excluir subapropriação" excluir={() => excluirSub(saindo)} aoFechar={() => setSaindo(null)}>
          Excluir <b>{saindo.nome}</b> com {saindo.n} itens?
        </ConfirmarExclusao>
      )}
      {desfazer && (
        <div className="aviso-baixo" role="status">
          <span>{desfazer.texto}</span>
          <button type="button" onClick={async () => { const { acao } = desfazer; setDesfazer(null); await acao() }}>Desfazer</button>
        </div>
      )}
    </>
  )
}

function Sub({ sub, itens, parametros, edita, rev, alvoItem, aberta, aoAbrir, recarregar, recarregarItens, aoDuplicar, aoMover, aoExcluir, aoDesfazer }) {
  const [janela, setJanela] = useState(null)      // 'mult' | 'nome' | 'colar' | 'verba'
  const [erro, setErro] = useState('')
  const [focar, setFocar] = useState(null)        // id do item que acabou de entrar
  const campoBusca = useRef(null)
  const param = parametros.find(p => p.id === sub.mult_param_id)
  const mult = param ? param.valor : sub.mult
  const total = itens.reduce((s, i) => s + i.total, 0)
  const pend = itens.filter(i => i.problemas.length).length
  const ordem = Math.max(0, ...itens.map(i => i.ordem))

  async function salvar(campos) {
    const { error } = await supabase.from('subapropriacoes').update(campos).eq('id', sub.id)
    if (error) return msgErro(error)
    await recarregar()
  }
  async function incluir(campos) {
    const { data, error } = await supabase.from('itens').insert({ ...campos, subapropriacao_id: sub.id, ordem: ordem + 1 }).select('id').single()
    if (error) return msgErro(error)
    await recarregarItens([data.id])
    setFocar(data.id)
  }
  return (
    <div className={`cartao sub ${aberta ? 'aberta' : ''}`}>
      <div className="sub-topo">
        <button type="button" className="icone" onClick={aoAbrir} aria-expanded={aberta} aria-label={aberta ? 'Recolher' : 'Abrir'}><ChevronRight size={18} className="seta" /></button>
        <button type="button" className="sub-nome" onClick={aoAbrir}>{sub.nome}</button>
        {edita && <BotaoIcone icone={Pencil} titulo="Renomear" aoClicar={() => setJanela('nome')} tamanho={14} />}
        <button type="button" className={`mult ${mult == null ? 'falta' : ''}`} disabled={!edita} onClick={() => setJanela('mult')} title={param ? `Parâmetro: ${param.nome}` : 'Multiplicador digitado'}>
          × {mult == null ? '?' : qtd(mult)}{param && <small>{param.nome.replace('APTOS · ', 'aptos ').toLowerCase()}</small>}
        </button>
        <span className="sub-total">
          {pend > 0 && <span className="pendente"><TriangleAlert size={14} /> {pend}</span>}
          <span className="sutil pequeno">{itens.length} {itens.length === 1 ? 'item' : 'itens'}</span> <b>{brl(total)}</b>
        </span>
        {edita && (
          <span className="sub-acoes">
            <BotaoIcone icone={ClipboardPaste} titulo="Colar do Excel" aoClicar={() => setJanela('colar')} tamanho={17} />
            <BotaoAcao className="icone" title="Duplicar aqui" aria-label="Duplicar aqui" aoClicar={aoDuplicar}><CopyPlus size={17} /></BotaoAcao>
            <BotaoIcone icone={FolderInput} titulo="Mover para outra apropriação" aoClicar={aoMover} tamanho={17} />
            <BotaoIcone icone={Trash2} titulo="Excluir subapropriação" perigo aoClicar={aoExcluir} tamanho={17} />
          </span>
        )}
      </div>
      {erro && <p className="erro">{erro}</p>}
      {aberta && (
        <>
          {itens.length > 0 && <Itens itens={itens} parametros={parametros} edita={edita} rev={rev} multSub={mult ?? null} focar={focar} alvo={alvoItem}
            aoTerminar={() => campoBusca.current?.focus()} recarregarItens={recarregarItens} aoDesfazer={aoDesfazer} />}
          {edita && (
            <div className="incluir">
              <BuscaInsumo refCampo={campoBusca} aoEscolher={async i => setErro((await incluir({ insumo_id: i.id })) ?? '')} />
              <button type="button" className="secundario mini" onClick={() => setJanela('verba')} title="Contrato, taxa ou custo fechado, sem insumo na base">+ Verba</button>
            </div>
          )}
        </>
      )}
      {janela === 'mult' && <Multiplicador titulo={`Multiplicador de ${sub.nome}`} atual={sub} parametros={parametros} aoSalvar={salvar} aoFechar={() => setJanela(null)} />}
      {janela === 'nome' && <EditarSub sub={sub} salvar={salvar} aoFechar={() => setJanela(null)} />}
      {janela === 'colar' && <ColarExcel sub={sub} ordem={ordem} aoFechar={() => setJanela(null)} aoIncluir={recarregar} />}
      {janela === 'verba' && <Verba aoFechar={() => setJanela(null)} salvar={f => incluir({ ...f, tipo: 'verba' })} />}
    </div>
  )
}
