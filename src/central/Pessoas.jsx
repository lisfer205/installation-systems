import { Fragment, useCallback, useEffect, useState } from 'react'
import { LoaderCircle, Pencil, Plus } from 'lucide-react'
import { supabase, clienteSemSessao, emailDoLogin, msgErro, senhaFraca } from '../comum/supabase'
import { useAuth } from '../comum/auth'
import { BotaoIcone, Chave, Janela, SelecaoMultipla } from '../comum/ui'
import { Avatar } from '../comum/Configuracoes'
import { Carregando, Ima } from '../comum/efeitos'
import './visual-adm.css'

export default function Pessoas() {
  const { pessoa: eu, recarregar: recarregarEu } = useAuth()
  const [d, setD] = useState(null)               // { pessoas, sistemas, perfis, acessos, obras, ligadas, porObra }
  const [janela, setJanela] = useState(null)     // 'nova' | pessoa
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState('')

  const carregar = useCallback(async () => {
    const r = await Promise.all([
      supabase.from('pessoas').select('*').order('nome'),
      supabase.from('sistemas').select('*').eq('ativo', true).order('ordem'),
      supabase.from('perfis').select('*').order('ordem'),
      supabase.from('acessos').select('*'),
      supabase.from('obras').select('id,nome').eq('ativa', true).order('nome'),
      supabase.from('acesso_obras').select('*'),
      supabase.from('permissoes').select('sistema_id').eq('chave', 'todas_obras'),
    ])
    const falha = r.find(x => x.error)
    if (falha) return setErro(msgErro(falha.error))
    const [pessoas, sistemas, perfis, acessos, obras, ligadas, porObra] = r.map(x => x.data)
    // porObra: sistemas em que a pessoa pode ver só algumas obras
    setD({ pessoas, sistemas, perfis, acessos, obras, ligadas, porObra: porObra.map(x => x.sistema_id) })
  }, [])
  useEffect(() => { carregar() }, [carregar])

  async function ligar(p, ativo) {
    setErro(''); setAviso('')
    const { error } = await supabase.from('pessoas').update({ ativo }).eq('id', p.id)
    if (error) return setErro(msgErro(error))
    carregar()
  }
  async function salvou(texto) {
    setJanela(null); setErro(''); setAviso(texto)
    await carregar(); recarregarEu()
  }

  const acessosDe = p => d.acessos.filter(a => a.pessoa_id === p.id)
  return (
    <div className="tela-adm">
      <div className="titulo-linha">
        <h2>Pessoas</h2>
        <Ima><button className="com-icone" onClick={() => setJanela('nova')} disabled={!d}><Plus size={17} /> Nova pessoa</button></Ima>
      </div>
      {erro && <p className="erro">{erro}</p>}
      {aviso && <p className="ok">{aviso}</p>}
      {!d ? !erro && <Carregando linhas={6} altura={44} /> : (
        <div className="tabela-rolavel">
          <table>
            <thead><tr><th>Nome</th><th>Usuário</th><th>Sistemas</th><th>Situação</th><th></th></tr></thead>
            <tbody>
              {d.pessoas.map(p => (
                <tr key={p.id} className={p.ativo ? '' : 'inativa'}>
                  <td className="nome"><div className="pessoa-nome"><Avatar nome={p.nome} /><span>{p.nome}{p.gestor && <span className="selo" title="Cuida de pessoas, obras e acessos">Gestor da Central</span>}</span></div></td>
                  <td data-rotulo="Usuário">{p.login}</td>
                  <td>
                    <div className="chips">
                      {d.sistemas.map(s => {
                        const a = acessosDe(p).find(x => x.sistema_id === s.id)
                        return a && <span key={s.id} className="chip parado">{s.nome} · {d.perfis.find(x => x.id === a.perfil_id)?.nome}</span>
                      })}
                      {!acessosDe(p).length && <span className="sutil pequeno">nenhum</span>}
                    </div>
                  </td>
                  <td>
                    <Chave ligado={p.ativo} aoMudar={v => ligar(p, v)} rotulo="Ativo" rotuloDesligado="Bloqueado" desabilitado={p.id === eu.id} />
                    {p.senha_provisoria && <small className="sutil bloco">falta criar a senha</small>}
                  </td>
                  <td className="acoes"><BotaoIcone icone={Pencil} titulo={`Editar ${p.nome}`} aoClicar={() => setJanela(p)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {janela && <JanelaPessoa p={janela === 'nova' ? null : janela} d={d} souEu={janela.id === eu.id}
        atuais={janela === 'nova' ? [] : acessosDe(janela)} ligadas={d.ligadas.filter(x => x.pessoa_id === janela.id)} aoFechar={() => setJanela(null)} aoSalvar={salvou} />}
    </div>
  )
}

function JanelaPessoa({ p, d, souEu, atuais, ligadas, aoFechar, aoSalvar }) {
  const [f, setF] = useState({ nome: p?.nome ?? '', login: p?.login ?? '', senha: '', gestor: p?.gestor ?? false })
  const [perfis, setPerfis] = useState(Object.fromEntries(d.sistemas.map(s => [s.id, atuais.find(a => a.sistema_id === s.id)?.perfil_id ?? ''])))
  const [obras, setObras] = useState(Object.fromEntries(d.porObra.map(id => [id, ligadas.filter(x => x.sistema_id === id).map(x => x.obra_id)])))
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  // perfil que não vê todas as obras: escolhe quais
  const escolheObras = id => {
    const perfil = d.porObra.includes(id) && d.perfis.find(x => x.id === +perfis[id])
    return perfil && !perfil.tudo && !perfil.permissoes.includes('todas_obras')
  }
  const mudar = campo => e => setF({ ...f, [campo]: e.target.value })

  async function salvar() {
    const nome = f.nome.trim(), login = f.login.trim().toLowerCase()
    if (!nome) return 'Informe o nome.'
    if (!/^[a-z0-9._-]{3,}$/.test(login)) return 'Usuário: só letras minúsculas sem acento, números, ponto ou traço (mínimo 3).'
    if ((!p || f.senha) && senhaFraca(f.senha)) return senhaFraca(f.senha)
    const p_acessos = Object.fromEntries(Object.entries(perfis).map(([k, v]) => [k, v === '' ? null : +v]))
    if (!p) {
      // cria a conta de acesso sem derrubar a sessão de quem está cadastrando
      const { data, error } = await clienteSemSessao().auth.signUp({ email: emailDoLogin(login), password: f.senha })
      if (error) return msgErro(error)
      const { error: e2 } = await supabase.rpc('criar_pessoa', { p_id: data.user?.id, p_nome: nome, p_login: login, p_gestor: f.gestor, p_acessos, p_obras: obras })
      if (e2) return msgErro(e2)
      return void aoSalvar(`${nome}: cadastro criado. Entregue pessoalmente o usuário "${login}" e a senha provisória.`)
    }
    if (nome !== p.nome || f.gestor !== p.gestor) {
      const { error } = await supabase.from('pessoas').update({ nome, gestor: f.gestor }).eq('id', p.id)
      if (error) return msgErro(error)
    }
    const { error } = await supabase.rpc('gravar_acessos', { p_pessoa: p.id, p_acessos, p_obras: obras })
    if (error) return msgErro(error)
    if (login !== p.login || f.senha) {
      const { error: e3 } = await supabase.rpc('alterar_acesso', { p_pessoa: p.id, p_login: login !== p.login ? login : null, p_senha: f.senha || null })
      if (e3) return msgErro(e3)
    }
    aoSalvar(`${nome}: salvo.${login !== p.login ? ` O usuário agora é "${login}".` : ''}${f.senha ? ' Entregue a senha provisória pessoalmente.' : ''}`)
  }
  async function enviar(e) {
    e.preventDefault()
    setErro(''); setSalvando(true)
    const falha = await salvar()
    setSalvando(false)
    if (falha) setErro(falha)
  }
  return (
    <Janela titulo={p ? p.nome : 'Nova pessoa'} aoFechar={aoFechar} largura={520}>
      <form onSubmit={enviar}>
        <div className="linha">
          <label>Nome<input value={f.nome} onChange={mudar('nome')} autoFocus={!p} required /></label>
          <label>Usuário<input value={f.login} onChange={mudar('login')} placeholder="nome.sobrenome" autoCapitalize="none" required /></label>
        </div>
        {!souEu && (
          <label>{p ? 'Nova senha provisória (vazio = não muda)' : 'Senha provisória (6 ou mais, com letra e número)'}
            <input value={f.senha} onChange={mudar('senha')} autoComplete="off" required={!p} />
            <small>No primeiro acesso, a pessoa cria a própria senha.</small>
          </label>
        )}
        <h4>Sistemas</h4>
        {d.sistemas.map(s => (
          <Fragment key={s.id}>
          <label className="linha-acesso"><span>{s.nome}</span>
            <select value={perfis[s.id]} onChange={e => setPerfis({ ...perfis, [s.id]: e.target.value })}>
              <option value="">Sem acesso</option>
              {d.perfis.filter(x => x.sistema_id === s.id).map(x => <option key={x.id} value={x.id}>{x.nome}</option>)}
            </select>
          </label>
          {escolheObras(s.id) && (
            <div className="campo obras-acesso">Obras no {s.nome}
              <SelecaoMultipla opcoes={d.obras} vazio="Nenhuma obra" selecionados={obras[s.id]}
                aoAlternar={(id, ligar) => setObras(o => ({ ...o, [s.id]: ligar ? [...o[s.id], id] : o[s.id].filter(x => x !== id) }))} />
            </div>
          )}
          </Fragment>
        ))}
        <div className="espaco">
          <Chave ligado={f.gestor} aoMudar={v => setF({ ...f, gestor: v })} rotulo="Gestor da Central: cuida de pessoas, obras e acessos" desabilitado={souEu} />
        </div>
        {erro && <p className="erro">{erro}</p>}
        <div className="acoes espaco">
          <button className="com-icone" disabled={salvando}>{salvando && <LoaderCircle size={17} className="girando" />}{salvando ? 'Salvando…' : p ? 'Salvar' : 'Cadastrar'}</button>
          <button type="button" className="secundario" onClick={aoFechar}>Cancelar</button>
        </div>
      </form>
    </Janela>
  )
}
