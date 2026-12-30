import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Building2, CircleCheck, Pencil, Plus } from 'lucide-react'
import { supabase, central, msgErro } from '../lib/supabase'
import { useSistema } from '../../comum/sistema'
import { brl, buscarTudo, mesAno, num } from '../lib/util'
import { BotaoIcone, Chave, EnviarArquivo, Janela } from '../../comum/ui'
import { linhaDaObra, miniatura } from '../lib/linhas'
import LinkObras from '../../comum/LinkObras'
import { BotaoSegurar, Carregando, Ima } from '../../comum/efeitos'
import '../visual-obras.css'

// R$ 378,81/m² · R$ 29.427,72/apto (só o que a obra tem preenchido)
const porUnidade = (o, v) => [o.area_construida > 0 && `${brl(v / o.area_construida)}/m²`, o.aptos > 0 && `${brl(v / o.aptos)}/apto`].filter(Boolean).join(' · ')

export default function Obras() {
  const { pode } = useSistema()
  const [obras, setObras] = useState(null)
  const [principais, setPrincipais] = useState(null)   // revisão → total das apropriações principais
  const [fotos, setFotos] = useState(new Map())        // obra → miniatura
  const [erro, setErro] = useState('')
  const [janela, setJanela] = useState(null)      // 'nova' | obra em edição
  const [arquivadas, setArquivadas] = useState(false)

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.from('revisoes_calc').select('*').order('obra').order('numero')
    if (error) { setObras([]); return setErro(msgErro(error)) }
    // uma revisão por obra: a mais nova
    setObras([...new Map(data.map(r => [r.obra_id, r])).values()])
  }, [])
  // sem foto o cartão funciona igual: uma falha aqui não atrapalha a tela
  const carregarFotos = useCallback(async () => {
    const { data } = await supabase.from('obras_fotos').select('obra_id,imagem')
    if (data) setFotos(new Map(data.map(f => [f.obra_id, f.imagem])))
  }, [])
  useEffect(() => { carregar(); carregarFotos() }, [carregar, carregarFotos])
  // mesma regra da aba Resumo: soma das apropriações marcadas como principais na lista padrão
  useEffect(() => {
    Promise.all([
      buscarTudo(() => supabase.from('apropriacoes_padrao').select('id').eq('principal', true).order('id')),
      buscarTudo(() => supabase.from('apropriacoes_calc').select('id,revisao_id,padrao_id,total').order('id')),
    ]).then(([p, a]) => {
      const ids = new Set(p.map(x => x.id)), soma = new Map()
      for (const x of a) if (ids.has(x.padrao_id)) soma.set(x.revisao_id, (soma.get(x.revisao_id) ?? 0) + +x.total)
      setPrincipais(soma)
    }).catch(e => setErro(msgErro(e)))
  }, [])

  if (!obras) return <Carregando linhas={3} altura={150} />
  const visiveis = obras.filter(o => o.ativa || arquivadas)
  return (
    <>
      <div className="titulo-linha">
        <h2>Obras</h2>
        {obras.some(o => !o.ativa) && <Chave ligado={arquivadas} aoMudar={setArquivadas} rotulo="Mostrar arquivadas" />}
        {pode('cad_obras') && <Ima><button className="com-icone" onClick={() => setJanela('nova')}><Plus size={18} /> Incluir obra</button></Ima>}
      </div>
      {erro && <p className="erro">{erro}</p>}
      {!visiveis.length && !erro && (
        <div className="cartao vazio">
          <p>{pode('cad_obras') ? 'Nenhuma obra ainda. Clique em "Incluir obra" para começar.' : 'Nenhuma obra ligada a você. Fale com o gestor.'}</p>
        </div>
      )}
      <div className="grade-obras cascata">
        {visiveis.map(o => { const linha = linhaDaObra(o.obra); return (
          <div key={o.id} className={`cartao obra elevar ${o.ativa ? '' : 'inativa'}`}>
            <Link to={`/orcai/obras/${o.obra_id}/levantamento`}>
              <span className="obra-topo">
                <span className="obra-foto">{fotos.has(o.obra_id) ? <img src={fotos.get(o.obra_id)} alt="" /> : <Building2 size={28} strokeWidth={1.5} aria-hidden="true" />}</span>
                <span className="obra-nome">
                  <b>{o.obra}</b>
                  <span className="sutil pequeno">{[o.cidade, `R${String(o.numero).padStart(2, '0')}`, `INCC ${mesAno(o.mes_incc)}`].filter(Boolean).join(' · ')}</span>
                  {(o.aptos > 0 || o.area_construida > 0) && <span className="obra-tamanho">{[o.aptos > 0 && `${num(+o.aptos, 0)} aptos`, o.area_construida > 0 && `${num(+o.area_construida)} m²`].filter(Boolean).join(' · ')}</span>}
                  {o.entregue_em && <span className="obra-entregue" title="Preços travados: a base não muda mais esta obra"><CircleCheck size={13} aria-hidden="true" /> Entregue</span>}
                </span>
              </span>
              <span className="obra-valor geral">
                <small>Total geral</small>
                <span className="valor-grande">{brl(o.total)}</span>
                <span className="sutil pequeno">{porUnidade(o, o.total)}</span>
              </span>
              <span className="obra-valor principais">
                <small>Instalações principais</small>
                <span className="valor-medio">{principais ? brl(principais.get(o.id) ?? 0) : '…'}</span>
                {principais && <span className="sutil pequeno">{porUnidade(o, principais.get(o.id) ?? 0)}</span>}
              </span>
              {!(o.area_construida > 0) && <span className="sutil pequeno">Sem R$/m²: falta a área construída em Dados da obra.</span>}
              {linha && <img className="obra-linha" src={linha.logo} alt={`Linha ${linha.nome}`} title={`Linha ${linha.nome}`} />}
            </Link>
            {pode('cad_obras') && <BotaoIcone icone={Pencil} titulo="Foto, entregue, arquivar ou excluir" aoClicar={() => setJanela(o)} />}
          </div>
        ) })}
      </div>
      {janela === 'nova' && <IncluirObra jaTem={obras.map(o => o.obra_id)} aoFechar={() => setJanela(null)} />}
      {janela && janela !== 'nova' && <EditarObra obra={janela} fotoAtual={fotos.get(janela.obra_id) ?? null} aoFechar={() => setJanela(null)} aoSalvar={() => { setJanela(null); carregar(); carregarFotos() }} />}
    </>
  )
}

// A obra vem da lista comum do site principal; aqui nasce o orçamento dela (R00)
function IncluirObra({ jaTem, aoFechar }) {
  const ir = useNavigate()
  const [meses, setMeses] = useState([])
  const [lista, setLista] = useState(null)
  const [f, setF] = useState({ obra: '', mes: '' })
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  useEffect(() => {
    supabase.from('incc').select('mes,indice').order('mes', { ascending: false }).then(({ data }) => {
      setMeses(data ?? []); setF(x => ({ ...x, mes: x.mes || data?.[0]?.mes || '' }))
    })
    central.from('obras').select('id,nome').eq('ativa', true).order('nome').then(({ data }) => setLista(data ?? []))
  }, [])
  async function criar(e) {
    e.preventDefault(); setErro(''); setSalvando(true)
    const { data, error } = await supabase.rpc('criar_obra', { p_obra: +f.obra, p_mes_incc: f.mes })
    setSalvando(false)
    if (error) return setErro(msgErro(error))
    ir(`/orcai/obras/${data}/dados`)
  }
  const faltam = (lista ?? []).filter(o => !jaTem.includes(o.id))
  return (
    <Janela titulo="Incluir obra no Orçaí" aoFechar={aoFechar}>
      <form onSubmit={criar}>
        <label>Obra
          <select value={f.obra} onChange={e => setF({ ...f, obra: e.target.value })} required autoFocus>
            <option value="">{!lista ? 'Carregando…' : faltam.length ? 'Escolha a obra…' : 'Todas as obras já estão aqui'}</option>
            {faltam.map(o => <option key={o.id} value={o.id}>{o.nome}</option>)}
          </select>
        </label>
        <p className="sutil pequeno">Não está na lista? Um gestor cadastra em <LinkObras />.</p>
        <label>INCC do orçamento
          <select value={f.mes} onChange={e => setF({ ...f, mes: e.target.value })} required>
            {meses.map(m => <option key={m.mes} value={m.mes}>{mesAno(m.mes)} ({num(m.indice, 3)})</option>)}
          </select>
        </label>
        <p className="sutil pequeno">Todos os preços são trazidos para este mês. Ele fica travado até alguém mudar em Dados da obra.</p>
        {erro && <p className="erro">{erro}</p>}
        <button disabled={salvando || !f.obra}>{salvando ? 'Incluindo…' : 'Incluir obra'}</button>
      </form>
    </Janela>
  )
}

function EditarObra({ obra, fotoAtual, aoFechar, aoSalvar }) {
  const { gestor } = useSistema()
  const [f, setF] = useState({ ativa: obra.ativa, entregue: !!obra.entregue_em })
  const [foto, setFoto] = useState(fotoAtual)
  const [confirma, setConfirma] = useState(null)
  const [erro, setErro] = useState('')
  async function salvar(e) {
    e.preventDefault(); setErro('')
    if (foto !== fotoAtual) {
      const tabela = supabase.from('obras_fotos')
      const { error } = await (foto ? tabela.upsert({ obra_id: obra.obra_id, imagem: foto }) : tabela.delete().eq('obra_id', obra.obra_id))
      if (error) return setErro(msgErro(error))
    }
    if (f.entregue !== !!obra.entregue_em) {
      const tabela = supabase.from('entregas')
      const { error } = await (f.entregue ? tabela.insert({ revisao_id: obra.id }) : tabela.delete().eq('revisao_id', obra.id))
      if (error) return setErro(msgErro(error))
    }
    const { error } = await supabase.from('obras_do_sistema').update({ ativa: f.ativa }).eq('id', obra.obra_id)
    error ? setErro(msgErro(error)) : aoSalvar()
  }
  async function escolherFoto(arquivo) {
    setErro('')
    try { setFoto(await miniatura(arquivo)) } catch (falha) { setErro(falha.message) }
  }
  async function excluir() {
    const { error } = await supabase.from('obras_do_sistema').delete().eq('id', obra.obra_id)
    error ? setErro(msgErro(error)) : aoSalvar()
  }
  return (
    <Janela titulo={obra.obra} aoFechar={aoFechar}>
      <form onSubmit={salvar}>
        <p className="pequeno sutil">Nome e cidade são os da lista comum. Um gestor edita em <LinkObras />.</p>
        <div className="obra-foto-campo">
          {foto ? (
            <div className="obra-foto-edicao">
              <span className="obra-foto"><img src={foto} alt="Foto da obra" /></span>
              <button type="button" className="secundario mini" onClick={() => setFoto(null)}>Tirar ou trocar a foto</button>
            </div>
          ) : <EnviarArquivo aceitar="image/*" texto="Foto da obra" dica="Arraste ou clique para escolher. Aparece o quadrado do meio." aoEscolher={escolherFoto} />}
        </div>
        <Chave ligado={f.ativa} aoMudar={v => setF({ ...f, ativa: v })} rotulo="Orçamento ativo" rotuloDesligado="Arquivado" />
        {gestor && <div className="obra-entrega">
          <Chave ligado={f.entregue} aoMudar={v => setF({ ...f, entregue: v })} rotulo="Obra entregue" rotuloDesligado="Obra em orçamento" />
          <p className="sutil pequeno">{f.entregue
            ? 'Preços travados: mudar a base de preços, os insumos ou o INCC não muda esta obra, e só o gestor pode editar.'
            : 'A obra segue a base: se um preço mudar na base, o total dela muda.'}</p>
          {obra.entregue_em && !f.entregue && <p className="aviso pequeno">Ao salvar, a obra volta para os preços de hoje da base, e o total pode mudar.</p>}
        </div>}
        {erro && <p className="erro">{erro}</p>}
        <div className="acoes separado">
          <button>Salvar</button>
          {confirma == null && (gestor || !obra.entregue_em) && <button type="button" className="perigo" onClick={() => setConfirma('')}>Excluir orçamento…</button>}
        </div>
      </form>
      {confirma != null && (
        <div className="painel excluir">
          <p>Apaga o orçamento desta obra, com <b>{num(obra.itens, 0)} itens</b> de levantamento e <b>{num(obra.tarefas, 0)} tarefas</b> de mão de obra. Não dá para desfazer. Para só esconder, desligue "Orçamento ativo". A obra continua na lista comum e nos outros sistemas.</p>
          <label>Digite o nome da obra para confirmar<input value={confirma} onChange={e => setConfirma(e.target.value)} autoFocus /></label>
          <BotaoSegurar className="perigo-cheio" disabled={confirma.trim() !== obra.obra} aoConfirmar={excluir}>Excluir tudo</BotaoSegurar>
        </div>
      )}
    </Janela>
  )
}
