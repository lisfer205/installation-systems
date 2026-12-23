import { useCallback, useEffect, useMemo, useState } from 'react'
import { Copy, Pencil, Plus, Trash2 } from 'lucide-react'
import { supabase, msgErro } from '../comum/supabase'
import { BotaoIcone, Chave, Janela } from '../comum/ui'
import { BotaoSegurar, Carregando } from '../comum/efeitos'
import './visual-adm.css'

// Cargo na escada de aprovação. Só nos sistemas cujos perfis têm cargo (Atarefando).
const CARGOS = {
  membro: ['Membro', 'Lança nas obras dele; não aprova. Depois que o líder aprova, só sugere correções.'],
  lider: ['Líder', 'Aprova os lançamentos dos membros das obras ligadas a ele. Os lançamentos dele vão direto para o gestor.'],
  gestor: ['Gestor', 'Dá a aprovação final (o que conta no Relatório) e decide as sugestões de ajuste na base das obras.'],
}

// Perfis (conjuntos de permissões) e exceções por pessoa, em cada sistema
export default function Permissoes() {
  const [d, setD] = useState(null)           // { sistemas, catalogo, perfis, pessoas, acessos, excecoes }
  const [sistema, setSistema] = useState('')
  const [aba, setAba] = useState('perfis')
  const [erro, setErro] = useState('')

  const carregar = useCallback(async () => {
    const r = await Promise.all([
      supabase.from('sistemas').select('id,nome').eq('ativo', true).order('ordem'),
      supabase.from('permissoes').select('*').order('ordem'),
      supabase.from('perfis').select('*').order('ordem').order('nome'),
      supabase.from('pessoas').select('id,nome').order('nome'),
      supabase.from('acessos').select('*'),
      supabase.from('excecoes').select('*'),
    ])
    const falha = r.find(x => x.error)
    if (falha) return setErro(msgErro(falha.error))
    const [sistemas, catalogo, perfis, pessoas, acessos, excecoes] = r.map(x => x.data)
    // só os sistemas que já estão no site têm catálogo de permissões
    setD({ sistemas: sistemas.filter(s => catalogo.some(c => c.sistema_id === s.id)), catalogo, perfis, pessoas, acessos, excecoes })
  }, [])
  useEffect(() => { carregar() }, [carregar])

  const id = sistema || d?.sistemas[0]?.id
  const doSistema = useMemo(() => {
    if (!d) return null
    const so = l => l.filter(x => x.sistema_id === id)
    const grupos = new Map()
    for (const p of so(d.catalogo)) { if (!grupos.has(p.grupo)) grupos.set(p.grupo, []); grupos.get(p.grupo).push(p) }
    const acessos = so(d.acessos)
    return { id, grupos: [...grupos], catalogo: so(d.catalogo), perfis: so(d.perfis), excecoes: so(d.excecoes),
      pessoas: d.pessoas.flatMap(p => { const a = acessos.find(x => x.pessoa_id === p.id); return a ? [{ ...p, perfil_id: a.perfil_id }] : [] }) }
  }, [d, id])

  if (!d) return erro ? <p className="erro">{erro}</p> : <div className="tela-adm"><Carregando linhas={6} altura={44} /></div>
  return (
    <div className="tela-adm">
      <h2>Permissões</h2>
      <p className="sutil pequeno">Cada pessoa tem um perfil em cada sistema e pode ter exceções: ganhar ou perder uma permissão só para ela. As permissões são conferidas no banco, não só nas telas.</p>
      <div className="linha">
        <label>Sistema
          <select value={id} onChange={e => setSistema(e.target.value)}>{d.sistemas.map(s => <option key={s.id} value={s.id}>{s.nome}</option>)}</select>
        </label>
        <div className="campo"><span>&nbsp;</span>
          <div className="segmentos">
            <button type="button" className={aba === 'perfis' ? 'ligado' : ''} onClick={() => setAba('perfis')}>Perfis</button>
            <button type="button" className={aba === 'pessoas' ? 'ligado' : ''} onClick={() => setAba('pessoas')}>Exceções por pessoa</button>
          </div>
        </div>
      </div>
      {erro && <p className="erro">{erro}</p>}
      {aba === 'perfis' ? <Perfis key={id} s={doSistema} recarregar={carregar} setErro={setErro} /> : <Excecoes key={id} s={doSistema} recarregar={carregar} setErro={setErro} />}
    </div>
  )
}

// ---------------------------------------------------------------------------
function Perfis({ s, recarregar, setErro }) {
  const [selId, setSelId] = useState(s.perfis[0]?.id)
  const [janela, setJanela] = useState(null)       // { tipo: 'novo' | 'nome' | 'excluir', … }
  const sel = s.perfis.find(p => p.id === selId) ?? s.perfis[0]
  const pessoas = id => s.pessoas.filter(u => u.perfil_id === id)
  const temCargo = s.perfis.some(p => p.cargo)

  async function gravar(consulta) {
    setErro('')
    const { data, error } = await consulta
    if (error) { setErro(msgErro(error)); return null }
    await recarregar()
    return data ?? true
  }
  const mudar = campos => gravar(supabase.from('perfis').update(campos).eq('id', sel.id))
  const alternar = (chave, ligar) => mudar({ permissoes: ligar ? [...sel.permissoes, chave] : sel.permissoes.filter(c => c !== chave) })

  async function criar(e) {
    e.preventDefault()
    const base = s.perfis.find(p => p.id === +janela.copiar)
    const permissoes = base?.tudo ? s.catalogo.filter(c => !c.gestor_escolhe).map(c => c.chave) : base?.permissoes ?? []
    const novo = await gravar(supabase.from('perfis').insert({ sistema_id: s.id, nome: janela.nome.trim(), permissoes, cargo: temCargo ? base?.cargo ?? 'membro' : null }).select('id').single())
    if (novo) { setJanela(null); setSelId(novo.id) }
  }
  async function renomear(e) {
    e.preventDefault()
    if (await mudar({ nome: janela.nome.trim() })) setJanela(null)
  }
  async function excluir() {
    for (const u of pessoas(sel.id)) {
      const { error } = await supabase.rpc('gravar_acessos', { p_pessoa: u.id, p_acessos: { [s.id]: +janela.para } })
      if (error) return setErro(msgErro(error))
    }
    if (await gravar(supabase.from('perfis').delete().eq('id', sel.id))) { setJanela(null); setSelId(null) }
  }

  const gente = pessoas(sel.id)
  return (
    <div className="permissoes">
      <aside className="cartao lista-perfis">
        {s.perfis.map(p => (
          <button type="button" key={p.id} className={`perfil-item ${p.id === sel.id ? 'sel' : ''}`} onClick={() => setSelId(p.id)}>
            <span>{p.nome}</span>
            <small>{pessoas(p.id).length} {pessoas(p.id).length === 1 ? 'pessoa' : 'pessoas'}</small>
          </button>
        ))}
        <button type="button" className="secundario com-icone" onClick={() => setJanela({ tipo: 'novo', nome: '', copiar: '' })}><Plus size={16} /> Novo perfil</button>
      </aside>

      <section key={sel.id} className="cartao conteudo-perfil">
        <div className="lanc-topo">
          <h3 style={{ margin: 0 }}>{sel.nome}</h3>
          <BotaoIcone icone={Pencil} titulo="Renomear" aoClicar={() => setJanela({ tipo: 'nome', nome: sel.nome })} />
          {!sel.tudo && <BotaoIcone icone={Copy} titulo="Criar um perfil a partir deste" aoClicar={() => setJanela({ tipo: 'novo', nome: `${sel.nome} (cópia)`, copiar: sel.id })} />}
          {!sel.tudo && <BotaoIcone icone={Trash2} titulo="Excluir perfil" perigo aoClicar={() => setJanela({ tipo: 'excluir', para: '' })} />}
        </div>
        <p className="pequeno sutil">
          {sel.tudo ? `Este perfil tem todas as permissões do sistema, sempre.${s.catalogo.some(c => c.gestor_escolhe) ? ' As desligadas só entram como exceção: quem tem este perfil já faz direto.' : ''}` : gente.map(u => u.nome.split(' ')[0]).join(', ') || 'Ninguém neste perfil.'}
        </p>
        {sel.cargo && (
          <div className="cargo-perfil">
            <label>Cargo na aprovação
              <select value={sel.cargo} disabled={sel.tudo} onChange={e => mudar({ cargo: e.target.value })}>
                {Object.entries(CARGOS).map(([k, [nome]]) => <option key={k} value={k}>{nome}</option>)}
              </select>
            </label>
            <p className="pequeno sutil">{CARGOS[sel.cargo][1]}</p>
          </div>
        )}
        {s.grupos.map(([grupo, itens]) => (
          <div key={grupo} className="grupo-perm">
            <h4>{grupo}</h4>
            {itens.map(p => (
              <div key={p.chave} className="perm">
                <Chave ligado={sel.tudo ? !p.gestor_escolhe : sel.permissoes.includes(p.chave)} desabilitado={sel.tudo} aoMudar={v => alternar(p.chave, v)} titulo={p.rotulo} />
                <div><span>{p.rotulo}</span>{p.ajuda && <small>{p.ajuda}</small>}</div>
              </div>
            ))}
          </div>
        ))}
      </section>

      {janela?.tipo === 'novo' && (
        <Janela titulo="Novo perfil" aoFechar={() => setJanela(null)}>
          <form onSubmit={criar}>
            <label>Nome do perfil<input value={janela.nome} onChange={e => setJanela({ ...janela, nome: e.target.value })} placeholder="Ex.: Encarregado" required autoFocus /></label>
            <label>Começar com as permissões de
              <select value={janela.copiar} onChange={e => setJanela({ ...janela, copiar: e.target.value })}>
                <option value="">Nenhuma (vazio)</option>
                {s.perfis.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </select>
            </label>
            <button>Criar perfil</button>
          </form>
        </Janela>
      )}
      {janela?.tipo === 'nome' && (
        <Janela titulo="Renomear perfil" aoFechar={() => setJanela(null)}>
          <form onSubmit={renomear}>
            <label>Nome do perfil<input value={janela.nome} onChange={e => setJanela({ ...janela, nome: e.target.value })} required autoFocus /></label>
            <button>Salvar</button>
          </form>
        </Janela>
      )}
      {janela?.tipo === 'excluir' && (
        <Janela titulo={`Excluir o perfil ${sel.nome}`} aoFechar={() => setJanela(null)}>
          {gente.length > 0 ? (
            <label>{gente.length === 1 ? '1 pessoa está' : `${gente.length} pessoas estão`} neste perfil. Passar para:
              <select value={janela.para} onChange={e => setJanela({ ...janela, para: e.target.value })}>
                <option value="">Escolha…</option>
                {s.perfis.filter(p => p.id !== sel.id).map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </select>
            </label>
          ) : <p>Ninguém está neste perfil.</p>}
          <div className="acoes">
            <BotaoSegurar className="perigo-cheio" aoConfirmar={excluir} disabled={gente.length > 0 && !janela.para}><Trash2 size={17} /> Segure para excluir</BotaoSegurar>
            <button className="secundario" onClick={() => setJanela(null)}>Cancelar</button>
          </div>
        </Janela>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
const EFEITOS = { '': 'Do perfil', dar: 'Dar', retirar: 'Retirar' }

function Excecoes({ s, recarregar, setErro }) {
  const [uid, setUid] = useState('')
  const u = s.pessoas.find(x => x.id === uid)
  const perfilDe = x => s.perfis.find(p => p.id === x.perfil_id)
  const perfil = u && perfilDe(u)
  const doPerfil = p => (perfil.tudo ? !p.gestor_escolhe : perfil.permissoes.includes(p.chave))

  async function mudar(permissao, efeito) {
    setErro('')
    const chave = { pessoa_id: uid, sistema_id: s.id, permissao }
    const { error } = efeito
      ? await supabase.from('excecoes').upsert({ ...chave, efeito })
      : await supabase.from('excecoes').delete().match(chave)
    if (error) return setErro(msgErro(error))
    recarregar()
  }

  const comExcecao = s.pessoas.filter(x => s.excecoes.some(e => e.pessoa_id === x.id))
  return (
    <>
      <div className="linha">
        <label>Pessoa
          <select value={uid} onChange={e => setUid(e.target.value)}>
            <option value="">Escolha…</option>
            {s.pessoas.map(x => <option key={x.id} value={x.id}>{x.nome} ({perfilDe(x)?.nome})</option>)}
          </select>
        </label>
      </div>
      {!u && comExcecao.length > 0 && <p className="pequeno sutil">Com exceções hoje: {comExcecao.map(x => x.nome).join(', ')}.</p>}
      {u && (
        <section key={uid} className="cartao conteudo-perfil excecoes">
          <h3>{u.nome} <span className="sutil pequeno">perfil {perfil.nome}</span></h3>
          <p className="pequeno sutil">"Do perfil" segue o perfil. "Dar" e "Retirar" valem só para esta pessoa.</p>
          {s.grupos.map(([grupo, itens]) => (
            <div key={grupo} className="grupo-perm">
              <h4>{grupo}</h4>
              {itens.map(p => {
                const ex = s.excecoes.find(e => e.pessoa_id === uid && e.permissao === p.chave)?.efeito ?? ''
                const efetiva = ex === 'dar' || (ex !== 'retirar' && doPerfil(p))
                return (
                  <div key={p.chave} className={`perm ${ex ? 'com-excecao' : ''}`}>
                    <span className={`efetiva ${efetiva ? 'sim' : ''}`}>{efetiva ? '✓' : '—'}</span>
                    <div><span>{p.rotulo}</span><small>Perfil: {doPerfil(p) ? 'tem' : 'não tem'}</small></div>
                    <div className="segmentos mini-seg">
                      {Object.entries(EFEITOS).map(([k, v]) => (
                        <button type="button" key={k} className={ex === k ? 'ligado' : ''} onClick={() => ex !== k && mudar(p.chave, k)}>{v}</button>
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>
          ))}
        </section>
      )}
    </>
  )
}
