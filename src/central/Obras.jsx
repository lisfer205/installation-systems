import { useCallback, useEffect, useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { supabase, msgErro } from '../comum/supabase'
import { useAuth } from '../comum/auth'
import { normalizar } from '../comum/util'
import { BotaoIcone, Chave, Janela } from '../comum/ui'

const CAMPOS = [['nome', 'Nome'], ['cidade', 'Cidade'], ['centro_custo', 'Centro de custo'], ['spe', 'SPE'], ['cnpj', 'CNPJ']]

// A lista de obras é uma só para todos os sistemas
export default function Obras() {
  const { gestor } = useAuth()
  const [obras, setObras] = useState(null)
  const [busca, setBusca] = useState('')
  const [janela, setJanela] = useState(null)     // 'nova' | obra
  const [erro, setErro] = useState('')

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.from('obras').select('*').order('nome')
    error ? setErro(msgErro(error)) : setObras(data)
  }, [])
  useEffect(() => { carregar() }, [carregar])

  async function ligar(o, ativa) {
    setErro('')
    const { error } = await supabase.from('obras').update({ ativa }).eq('id', o.id)
    error ? setErro(msgErro(error)) : carregar()
  }
  async function excluir(o) {
    if (!confirm(`Excluir a obra "${o.nome}"?\n\nNão dá para desfazer. Se ela já foi usada, prefira desativar.`)) return
    setErro('')
    const { error } = await supabase.from('obras').delete().eq('id', o.id)
    error ? setErro(msgErro(error)) : carregar()
  }

  const alvo = normalizar(busca)
  const visiveis = obras?.filter(o => normalizar(`${o.nome} ${o.cidade ?? ''} ${o.centro_custo ?? ''}`).includes(alvo)) ?? []
  return (
    <>
      <div className="titulo-linha">
        <h2>Obras</h2>
        {gestor && <button className="com-icone" onClick={() => setJanela('nova')}><Plus size={17} /> Nova obra</button>}
      </div>
      {erro && <p className="erro">{erro}</p>}
      {!obras ? !erro && <p>Carregando…</p> : (
        <>
          <div className="linha"><input className="busca" value={busca} onChange={e => setBusca(e.target.value)} placeholder="Procurar obra, cidade ou centro de custo…" aria-label="Procurar obra" /></div>
          <div className="tabela-rolavel">
            <table>
              <thead><tr><th>Obra</th><th>Cidade</th><th>Centro de custo</th><th>Situação</th>{gestor && <th></th>}</tr></thead>
              <tbody>
                {visiveis.map(o => (
                  <tr key={o.id} className={o.ativa ? '' : 'inativa'}>
                    <td>{o.nome}</td><td>{o.cidade}</td><td>{o.centro_custo}</td>
                    <td>{gestor ? <Chave ligado={o.ativa} aoMudar={v => ligar(o, v)} rotulo="Ativa" rotuloDesligado="Desativada" /> : o.ativa ? 'Ativa' : 'Desativada'}</td>
                    {gestor && (
                      <td className="acoes">
                        <BotaoIcone icone={Pencil} titulo={`Editar ${o.nome}`} aoClicar={() => setJanela(o)} />
                        <BotaoIcone icone={Trash2} titulo={`Excluir ${o.nome}`} perigo aoClicar={() => excluir(o)} />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            {!visiveis.length && <p className="sutil vazio">Nenhuma obra encontrada.</p>}
          </div>
        </>
      )}
      {janela && <JanelaObra o={janela === 'nova' ? null : janela} aoFechar={() => setJanela(null)} aoSalvar={() => { setJanela(null); carregar() }} />}
    </>
  )
}

function JanelaObra({ o, aoFechar, aoSalvar }) {
  const [f, setF] = useState(Object.fromEntries(CAMPOS.map(([k]) => [k, o?.[k] ?? ''])))
  const [erro, setErro] = useState('')
  async function salvar(e) {
    e.preventDefault()
    const t = supabase.from('obras')
    const { error } = await (o ? t.update(f).eq('id', o.id) : t.insert(f))
    error ? setErro(msgErro(error)) : aoSalvar()
  }
  return (
    <Janela titulo={o ? o.nome : 'Nova obra'} aoFechar={aoFechar}>
      <form onSubmit={salvar}>
        {CAMPOS.map(([k, nome], i) => (
          <label key={k}>{nome}<input value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} required={!i} autoFocus={!i} /></label>
        ))}
        {erro && <p className="erro">{erro}</p>}
        <div className="acoes espaco"><button>Salvar</button><button type="button" className="secundario" onClick={aoFechar}>Cancelar</button></div>
      </form>
    </Janela>
  )
}
