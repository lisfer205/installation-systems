import { useState } from 'react'
import { ArquivoEscolhido, Chave, EnviarArquivo } from '../../comum/ui'
import { BotaoAcao } from '../../comum/efeitos'
import { normalizar } from '../../comum/util'
import { useMapas } from '../lib'

export default function Cronograma() {
  const { obras, obras_central: central, gravar } = useMapas()
  const [arq, setArq] = useState(null)        // { nome, dados }
  const [escolha, setEscolha] = useState({})  // nome no arquivo -> obra_id ('' = não importar)
  const [msg, setMsg] = useState({})
  const [nova, setNova] = useState('')

  async function abrir(f) {
    setMsg({})
    try {
      const dados = JSON.parse(await f.text())
      if (dados.formato !== 'mapas-cronograma' || !dados.obras?.length) throw new Error()
      const achar = nome => obras.find(o => normalizar(o.nome_lps) === normalizar(nome))?.obra_id ?? central.find(o => normalizar(o.nome) === normalizar(nome))?.id ?? ''
      setEscolha(Object.fromEntries(dados.obras.map(o => [o.nome, String(achar(o.nome))])))
      setArq({ nome: f.name, dados })
    } catch { setMsg({ erro: 'Este não é o arquivo do cronograma. Use o “Mapas para o site”, com final .json, gerado pela Central de Comandos.' }) }
  }
  const vao = arq?.dados.obras.filter(o => escolha[o.nome]) ?? []
  const repetida = vao.some((o, i) => vao.findIndex(x => escolha[x.nome] === escolha[o.nome]) !== i)
  async function importar() {
    const { data, erro } = await gravar('importar', { p: { tipos: arq.dados.tipos, obras: vao.map(o => ({ ...o, obra_id: Number(escolha[o.nome]) })) } })
    if (erro) { setMsg({ erro }); return false }
    setArq(null)
    setMsg({ ok: `${data.obras} obras e ${data.mapas} mapas atualizados. ${data.mudaram ? `${data.mudaram} datas mudaram.` : 'Nenhuma data existente mudou.'}` })
  }
  const mudarObra = async (id, ativa) => { const { erro } = await gravar('salvar_obra', { p_obra: id, p_ativa: ativa }); setMsg(erro ? { erro } : {}); return !erro }
  const fora = central.filter(c => !obras.some(o => o.obra_id === c.id))
  return (
    <>
      <h2>Obras e cronograma</h2>
      <div className="cartao">
        <h3>Atualizar pelo cronograma</h3>
        <p className="sutil pequeno">Na Central de Comandos, rode “Extração do cronograma” com a opção Mapa de concorrência e envie aqui o arquivo “Mapas para o site”. Decisões, datas corrigidas e ligações feitas à mão continuam.</p>
        {msg.erro && <p className="erro">{msg.erro}</p>}{msg.ok && <p className="ok">{msg.ok}</p>}
        {!arq ? <EnviarArquivo aceitar=".json" aoEscolher={abrir} /> : (
          <>
            <ArquivoEscolhido nome={arq.nome} aoTirar={() => setArq(null)} />
            <p className="pequeno">Gerado em {arq.dados.gerado_em}. Confira a obra de cada bloco:</p>
            {arq.dados.obras.map(o => (
              <div key={o.nome} className="sem-mapa">
                <span><b>{o.nome}</b><small>{o.mapas.filter(m => m.data_servico).length} mapas com data{o.arquivo && ` · ${o.arquivo}`}</small></span>
                <select value={escolha[o.nome]} aria-label={`Obra de ${o.nome}`} onChange={e => setEscolha({ ...escolha, [o.nome]: e.target.value })}>
                  <option value="">Não importar</option>{central.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
              </div>
            ))}
            {repetida && <p className="erro">A mesma obra foi escolhida em dois blocos.</p>}
            <BotaoAcao className="principal-m" disabled={!vao.length || repetida} aoClicar={importar}>Importar {vao.length} obra{vao.length > 1 ? 's' : ''}</BotaoAcao>
          </>
        )}
      </div>
      <h3>Obras em execução ({obras.filter(o => o.ativa).length})</h3>
      <p className="sutil pequeno">Só as ligadas aparecem nas telas e em Mapas a iniciar.</p>
      <div className="cartao">
        {obras.map(o => (
          <div key={o.obra_id} className="sem-mapa">
            <span><b>{o.nome}</b><small>{o.lido_em ? `cronograma lido em ${new Date(o.lido_em).toLocaleDateString('pt-BR')} · ${o.arquivo}` : 'sem cronograma: datas só à mão'}</small></span>
            <Chave ligado={o.ativa} aoMudar={x => mudarObra(o.obra_id, x)} rotulo="Em execução" rotuloDesligado="Fora" />
          </div>
        ))}
        {fora.length > 0 && (
          <div className="linha-form">
            <select aria-label="Incluir obra" value={nova} onChange={e => setNova(e.target.value)}><option value="">Incluir outra obra…</option>{fora.map(o => <option key={o.id} value={o.id}>{o.nome}</option>)}</select>
            <BotaoAcao className="secundario" disabled={!nova} aoClicar={async () => { const certo = await mudarObra(Number(nova), true); if (certo) setNova(''); return certo }}>Incluir</BotaoAcao>
          </div>
        )}
      </div>
    </>
  )
}
