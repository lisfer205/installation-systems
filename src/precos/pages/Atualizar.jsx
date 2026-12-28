import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Ban, CircleAlert, CircleCheck, Clock, FileJson, LoaderCircle, Upload, X } from 'lucide-react'
import { Carregando } from '../../comum/efeitos'
import { BotaoIcone, Janela } from '../../comum/ui'
import { dataHora } from '../../comum/util'
import { chamar, data, numero, useConsulta, usePrecos } from '../lib'
import '../visual-insumo.css'

const CAMPOS = ['insumo', 'unidade', 'preco', 'preco_liquido', 'quantidade', 'data', 'pedido', 'obra', 'fornecedor', 'comprador', 'condicao', 'autorizado']
const LOTE = 2000
const ESPERAS = [1000, 3000, 8000]      // falha de rede: três novas tentativas sozinho, depois pergunta
const DIA = 86400000
const itensDe = n => `${numero(n)} ${n === 1 ? 'item' : 'itens'}`
const periodo = a => `${data(a.inicio)} a ${data(a.fim)}`

/* ---------- Conferir o arquivo ---------- */
const dataCerta = t => typeof t === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t) && !Number.isNaN(Date.parse(`${t}T00:00:00Z`)) && new Date(`${t}T00:00:00Z`).toISOString().startsWith(t)
const valorCerto = v => v === null || (typeof v === 'number' && Number.isFinite(v) && v >= 0)

// Devolve { inicio, fim, itens } ou lança Error com o motivo em português
export function conferir(texto) {
  let d
  try { d = JSON.parse(texto) } catch { throw new Error('O arquivo está incompleto ou não é um .json. Gere de novo.') }
  if (d?.formato !== 'precobase-1') throw new Error('Este não é um arquivo da base de preços. Use o que o gerar_precobase.py criou.')
  if (!Array.isArray(d.campos) || d.campos.length !== CAMPOS.length || CAMPOS.some((c, i) => d.campos[i] !== c)) throw new Error('Os campos não são os esperados. Gere o arquivo de novo com a versão atual do gerar_precobase.py.')
  if (!dataCerta(d.inicio) || !dataCerta(d.fim) || d.inicio > d.fim) throw new Error('O período do arquivo está errado.')
  if (!Array.isArray(d.itens) || !d.itens.length) throw new Error('O arquivo não tem nenhum item. Enviar apagaria os preços do período.')
  const datas = new Map()      // poucas datas diferentes, muitos itens
  const problema = i => {
    if (!Array.isArray(i) || i.length !== CAMPOS.length) return 'está incompleto'
    if (typeof i[0] !== 'string' || !i[0].trim()) return 'está sem o material'
    if (!datas.has(i[5])) datas.set(i[5], dataCerta(i[5]) && i[5] >= d.inicio && i[5] <= d.fim)
    if (!datas.get(i[5])) return `tem data fora do período (${String(i[5])})`
    if (![i[2], i[3], i[4]].every(valorCerto)) return 'tem preço ou quantidade que não é número, ou é negativo'
    if (![1, 6, 7, 8, 9, 10].every(c => typeof i[c] === 'string')) return 'tem um texto em formato errado'
    if ([0, 1, 7, 8, 9, 10].some(c => i[c].length > 1200) || i[6].trim().length > 40) return 'tem um texto comprido demais'
    if (typeof i[11] !== 'boolean') return 'não diz se foi autorizado'
  }
  d.itens.forEach((i, n) => { const p = problema(i); if (p) throw new Error(`O item ${numero(n + 1)} ${p}. Nada foi enviado.`) })
  return { inicio: d.inicio, fim: d.fim, itens: d.itens }
}
async function ler(arquivo) {
  let texto
  try { texto = await arquivo.text() } catch { throw new Error('Não consegui ler o arquivo. Se ele mudou ou saiu do lugar, escolha de novo.') }
  return conferir(texto)
}

/* ---------- Envio ---------- */
const falhaDeRede = e => /sem conexão|failed to fetch|networkerror|network|load failed|timeout|tempo limite|gateway|unavailable/i.test(e.message)
const explicar = e => (/statement timeout/i.test(e.message) ? 'O banco demorou demais para responder.' : e.message)
const dormir = (ms, sinal) => new Promise(pronto => {
  const relogio = setTimeout(pronto, ms)
  sinal.addEventListener('abort', () => { clearTimeout(relogio); pronto() }, { once: true })
})

export default function Atualizar() {
  const { base, recarregar } = usePrecos()
  const cargas = useConsulta('cargas', {})
  const historico = cargas.dados ?? []
  const [arquivos, setArquivos] = useState([])      // { chave, nome, arquivo, inicio, fim, itens, pedidos, atual, erro }
  const [lendo, setLendo] = useState(0)
  const [confirmar, setConfirmar] = useState(false)
  const [envio, setEnvio] = useState(null)          // { fase: 'enviando' | 'concluindo' | 'parado' | 'cancelando' | 'fim', erro, lista }
  const corte = useRef(null)                        // AbortController do envio em andamento
  const decidir = useRef(null)                      // parado num erro: chama com true (tentar de novo) ou false (cancelar)
  const seguinte = useRef(0)
  const vivo = useRef(true)

  // sair da tela para o envio e descarta o arquivo que estava no meio
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; corte.current?.abort(); decidir.current?.(false) } }, [])
  const enviando = Boolean(envio) && envio.fase !== 'fim'
  useEffect(() => {
    if (!enviando) return
    const avisar = e => { e.preventDefault(); e.returnValue = '' }
    addEventListener('beforeunload', avisar)
    return () => removeEventListener('beforeunload', avisar)
  }, [enviando])

  const lista = useMemo(() => [...arquivos].sort((a, b) => (a.inicio ?? '9').localeCompare(b.inicio ?? '9') || a.nome.localeCompare(b.nome)), [arquivos])
  const avisos = useMemo(() => conferirConjunto(lista, base, historico), [lista, base, historico])
  const certos = lista.filter(a => !a.erro && !avisos[a.chave]?.erro)
  const podeEnviar = !lendo && lista.length > 0 && certos.length === lista.length && certos.every(a => a.atual !== undefined)
  const total = certos.reduce((s, a) => s + a.itens, 0)

  async function escolher(novos) {
    setEnvio(null)
    setLendo(n => n + novos.length)
    for (const arquivo of novos) {      // um por vez: cada um pode ter dezenas de milhares de itens
      const item = { chave: ++seguinte.current, nome: arquivo.name, arquivo }
      try {
        const d = await ler(arquivo)
        Object.assign(item, { inicio: d.inicio, fim: d.fim, itens: d.itens.length, pedidos: new Set(d.itens.map(i => i[6])).size })
      } catch (e) { item.erro = e.message }
      if (!vivo.current) return
      setArquivos(a => [...a, item])
      setLendo(n => n - 1)
      if (item.erro) continue
      // null = não deu para contar; não impede o envio
      const atual = await chamar('resumo', { p_filtros: { inicio: item.inicio, fim: item.fim } }).then(r => r.itens, () => null)
      if (!vivo.current) return
      setArquivos(a => a.map(x => (x.chave === item.chave ? { ...x, atual } : x)))
    }
  }

  async function enviar() {
    setConfirmar(false)
    const { signal } = corte.current = new AbortController()
    const fila = certos
    const mudarEnvio = novo => vivo.current && setEnvio(e => ({ ...e, ...novo }))
    const marcar = (chave, novo) => vivo.current && setEnvio(e => ({ ...e, lista: e.lista.map(x => (x.chave === chave ? { ...x, ...novo } : x)) }))
    setEnvio({ fase: 'enviando', erro: '', lista: fila.map(a => ({ chave: a.chave, nome: a.nome, inicio: a.inicio, fim: a.fim, itens: a.itens, enviados: 0, estado: 'espera' })) })

    // Insiste sozinho na falha de rede; se não passar, para e pergunta. Cancelado: devolve undefined.
    async function insistir(fazer, fase) {
      for (let vez = 0; !signal.aborted; vez++) {
        try { return await fazer() } catch (e) {
          if (signal.aborted) return
          if (falhaDeRede(e) && vez < ESPERAS.length) { await dormir(ESPERAS[vez], signal); continue }
          mudarEnvio({ fase: 'parado', erro: explicar(e) })
          const denovo = await new Promise(resposta => { decidir.current = resposta })
          decidir.current = null
          if (!denovo) return corte.current.abort()
          mudarEnvio({ fase, erro: '' })
          vez = -1
        }
      }
    }

    let mudou = false
    for (const a of fila) {
      if (signal.aborted) { marcar(a.chave, { estado: 'cancelado' }); continue }
      marcar(a.chave, { estado: 'enviando' })
      mudarEnvio({ fase: 'enviando' })
      const dados = await insistir(() => ler(a.arquivo), 'enviando')
      if (dados && (dados.inicio !== a.inicio || dados.fim !== a.fim || dados.itens.length !== a.itens)) {
        // o que foi confirmado não é mais o que está no disco
        marcar(a.chave, { estado: 'falhou', erro: 'O arquivo mudou depois de conferido. Escolha de novo.' })
        corte.current.abort()
        continue
      }
      const carga = dados && await insistir(() => chamar('iniciar_carga', { p_inicio: a.inicio, p_fim: a.fim, p_arquivo: a.nome }), 'enviando')
      if (carga) {
        for (let i = 0, lote = 1; i < dados.itens.length && !signal.aborted; i += LOTE, lote++) {
          const pedaco = dados.itens.slice(i, i + LOTE)
          const feito = await insistir(() => chamar('enviar_lote', { p_carga: carga.id, p_numero: lote, p_itens: pedaco }, signal), 'enviando')
          if (feito) marcar(a.chave, { enviados: i + pedaco.length })
        }
      }
      // daqui em diante não dá para cancelar: o banco troca o período de uma vez
      if (carga && !signal.aborted) mudarEnvio({ fase: 'concluindo' })
      // a resposta pode ter se perdido com a troca já feita: antes de repetir, procura a carga entre as concluídas
      const jaFoi = async () => { const c = (await chamar('cargas')).find(x => x.id === carga.id); return c && { itens: c.itens, antes: null } }
      let tentou = false
      let fim = carga && await insistir(async () => {
        const pronta = tentou && await jaFoi()
        if (pronta) return pronta
        tentou = true
        return chamar('concluir_carga', { p_carga: carga.id, p_total: dados.itens.length })
      }, 'concluindo')
      let incerto = false
      if (!fim && tentou) try { fim = await jaFoi() } catch { incerto = true }
      if (fim) { mudou = true; marcar(a.chave, { estado: 'pronto', antes: fim.antes, itens: fim.itens }); continue }
      if (carga) await chamar('cancelar_carga', { p_carga: carga.id }).catch(() => {})      // se falhar, a próxima carga descarta
      marcar(a.chave, { estado: incerto ? 'incerto' : 'cancelado' })
    }
    corte.current = null
    if (mudou) await recarregar()      // também lê o histórico de novo
    if (vivo.current) { mudarEnvio({ fase: 'fim' }); setArquivos([]) }
  }
  function cancelar() {
    if (envio.fase === 'concluindo') return
    setEnvio(e => ({ ...e, fase: 'cancelando', erro: '' }))
    corte.current?.abort()
    decidir.current?.(false)
  }
  const fecharConfirmar = useCallback(() => setConfirmar(false), [])

  return (
    <>
      <h2>Atualizar base</h2>
      <dl className="indicadores-p base-p">
        <div><dt>Pedidos de</dt><dd>{data(base.inicio)}</dd></div>
        <div><dt>até</dt><dd>{data(base.fim)}</dd></div>
        <div><dt>Última atualização</dt><dd>{base.atualizado_em ? dataHora(base.atualizado_em) : '—'}</dd></div>
        <div><dt>Itens na base</dt><dd>{numero(base.itens)}</dd></div>
      </dl>

      <section className="cartao" aria-label="Enviar arquivos">
        <h3>Enviar arquivos</h3>
        {envio ? <Andamento envio={envio} aoCancelar={cancelar} aoRepetir={() => decidir.current?.(true)} aoRecomecar={() => setEnvio(null)} /> : (
          <>
            <ol className="passos-p pequeno sutil">
              <li>Rode o RPA do Sienge para baixar a Relação de Pedidos do período.</li>
              <li>Rode o gerar_precobase.py. Ele cria um arquivo .json por ano.</li>
              <li>Envie os arquivos aqui. Cada um substitui os pedidos do período dele; o resto da base continua.</li>
            </ol>
            <Escolher aoEscolher={escolher} desabilitado={lendo > 0} />
            {(lista.length > 0 || lendo > 0) && (
              <ul className="arquivos-p" aria-live="polite">
                {lista.map(a => {
                  const { erro, avisos: textos = [] } = avisos[a.chave] ?? {}
                  return (
                    <li key={a.chave}>
                      <FileJson size={20} className="sutil" aria-hidden="true" />
                      <div>
                        <b>{a.nome}</b>
                        {!a.erro && <p>{periodo(a)} · {itensDe(a.itens)} em {numero(a.pedidos)} {a.pedidos === 1 ? 'pedido' : 'pedidos'}</p>}
                        {!a.erro && <p className="sutil">{a.atual === undefined ? 'Vendo o que será substituído…' : a.atual === null ? 'Não consegui contar o que já existe nesse período. O que houver será substituído.' : a.atual ? `Substitui ${itensDe(a.atual)} que já ${a.atual === 1 ? 'está' : 'estão'} na base nesse período.` : 'Período novo: não substitui nada.'}</p>}
                        {(a.erro || erro) && <p className="erro">{a.erro || erro}</p>}
                        {textos.map(t => <p key={t} className="aviso">{t}</p>)}
                      </div>
                      <BotaoIcone icone={X} titulo={`Tirar ${a.nome}`} aoClicar={() => setArquivos(x => x.filter(y => y.chave !== a.chave))} />
                    </li>
                  )
                })}
                {lendo > 0 && <li><LoaderCircle size={20} className="girando" aria-hidden="true" /><div>Conferindo {lendo === 1 ? '1 arquivo' : `${lendo} arquivos`}…</div></li>}
              </ul>
            )}
            {lista.length > 0 && (
              <>
                {!lendo && certos.length < lista.length && <p className="erro" role="alert">Tire os arquivos com problema para continuar.</p>}
                <div className="botoes-p">
                  <button type="button" disabled={!podeEnviar} onClick={() => setConfirmar(true)}>Enviar {lista.length === 1 ? 'o arquivo' : `${lista.length} arquivos`}</button>
                  <button type="button" className="secundario" disabled={lendo > 0} onClick={() => setArquivos([])}>Tirar todos</button>
                </div>
              </>
            )}
          </>
        )}
      </section>

      <Historico cargas={cargas} />

      {confirmar && (
        <Janela titulo="Substituir os preços?" aoFechar={fecharConfirmar} largura={520}>
          <p>{certos.length === 1 ? 'O arquivo tem' : `Os ${certos.length} arquivos têm`} {itensDe(total)}. {certos.length === 1 ? 'Ele entra' : 'Eles entram'} no lugar de tudo o que a base tem nestes períodos:</p>
          <ul>{certos.map(a => <li key={a.chave}>{periodo(a)}: {a.atual === null ? 'quantidade atual desconhecida' : a.atual ? `saem ${itensDe(a.atual)}` : 'período novo'}, entram {itensDe(a.itens)}</li>)}</ul>
          {certos.some(a => avisos[a.chave]?.avisos.length) && <p className="aviso">Há avisos nos arquivos. Confira antes de continuar.</p>}
          <p className="sutil pequeno">Para desfazer depois, só enviando de novo os arquivos antigos.</p>
          <div className="botoes-p">
            <button type="button" onClick={enviar}>Substituir e enviar</button>
            <button type="button" className="secundario" onClick={fecharConfirmar}>Voltar</button>
          </div>
        </Janela>
      )}
    </>
  )
}

// O que só dá para ver olhando os arquivos juntos e a base: { chave: { erro, avisos } }
function conferirConjunto(lista, base, historico) {
  // até onde a base está coberta: a carga pode ir além do último pedido, mas não além do dia em que foi enviada
  let coberto = historico.reduce((maior, c) => {
    const dia = new Date(c.em).toLocaleDateString('sv-SE')
    const fim = c.fim < dia ? c.fim : dia
    return fim > maior ? fim : maior
  }, base.fim ?? '')
  let anterior = null
  const saida = {}
  for (const a of lista.filter(x => !x.erro)) {
    const avisos = []
    const erro = anterior && a.inicio <= anterior.fim ? `O período repete dias de ${anterior.nome}. Envie só um deles.` : ''
    const vazios = coberto ? Math.round((Date.parse(a.inicio) - Date.parse(coberto)) / DIA) - 1 : 0
    if (vazios > 0) avisos.push(`Faltam ${vazios === 1 ? 'os pedidos de 1 dia' : `os pedidos de ${numero(vazios)} dias`}: a base vai até ${data(coberto)} e este arquivo começa em ${data(a.inicio)}.`)
    if (a.atual && a.itens < a.atual * 0.8) avisos.push(`O arquivo tem bem menos itens que a base nesse período (${numero(a.itens)} contra ${numero(a.atual)}). Confira se ele está completo.`)
    saida[a.chave] = { erro, avisos }
    if (!anterior || a.fim > anterior.fim) anterior = a
    if (a.fim > coberto) coberto = a.fim
  }
  return saida
}

// Igual ao EnviarArquivo comum, mas aceita vários de uma vez
function Escolher({ aoEscolher, desabilitado }) {
  const entrada = useRef(null)
  const [sobre, setSobre] = useState(false)
  const mandar = arquivos => { const lista = [...arquivos]; if (lista.length && !desabilitado) aoEscolher(lista) }
  const abrir = () => !desabilitado && entrada.current.click()
  return (
    <div className={`upload ${sobre ? 'sobre' : ''}`} role="button" tabIndex={0} aria-disabled={desabilitado} onClick={abrir}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrir() } }}
      onDragOver={e => { e.preventDefault(); setSobre(true) }} onDragLeave={() => setSobre(false)}
      onDrop={e => { e.preventDefault(); setSobre(false); mandar(e.dataTransfer.files) }}>
      <Upload size={26} aria-hidden="true" />
      <span>Arraste os arquivos aqui ou toque para escolher</span>
      <small>Um ou vários arquivos .json</small>
      <input ref={entrada} type="file" accept=".json,application/json" multiple hidden onClick={e => e.stopPropagation()} onChange={e => { mandar(e.target.files); e.target.value = '' }} />
    </div>
  )
}

const ESTADOS = {
  espera: [Clock, 'Na fila', 'sutil'], enviando: [LoaderCircle, 'Enviando', 'girando'], pronto: [CircleCheck, 'Pronto', 'verde'],
  incerto: [CircleAlert, 'Não deu para saber se o banco terminou a troca. Veja no histórico antes de enviar de novo', 'texto-erro'],
  cancelado: [Ban, 'Não enviado: a base ficou como estava nesse período', 'sutil'], falhou: [CircleAlert, 'Não enviado', 'texto-erro'],
}
function Andamento({ envio, aoCancelar, aoRepetir, aoRecomecar }) {
  const { fase, erro, lista } = envio
  const total = lista.reduce((s, a) => s + a.itens, 0), enviados = lista.reduce((s, a) => s + (a.estado === 'pronto' ? a.itens : a.enviados), 0)
  const prontos = lista.filter(a => a.estado === 'pronto').length
  const titulo = { enviando: 'Enviando. Não feche nem saia desta tela.', concluindo: 'Trocando os preços do período…', parado: 'O envio parou.', cancelando: 'Cancelando…',
    fim: prontos === lista.length ? 'Base atualizada.' : prontos ? `Base atualizada com ${prontos} de ${lista.length} arquivos.` : lista.some(a => a.estado === 'incerto') ? 'O envio parou no fim.' : 'Nada foi enviado. A base ficou como estava.' }[fase]
  return (
    <>
      <p className={fase === 'fim' && prontos === lista.length ? 'ok' : ''} role="status"><b>{titulo}</b></p>
      {fase !== 'fim' && <div className="total-p"><span className="pequeno sutil">{numero(enviados)} de {itensDe(total)}</span><progress max={total} value={enviados} aria-label="Andamento do envio" /></div>}
      {fase === 'parado' && <p className="erro" role="alert">{erro} Tentar de novo continua de onde parou.</p>}
      <ul className="arquivos-p">
        {lista.map(a => {
          const [Icone, texto, classe] = ESTADOS[a.estado]
          return (
            <li key={a.chave}>
              <Icone size={20} className={a.estado === 'enviando' && fase === 'parado' ? 'sutil' : classe} aria-hidden="true" />
              <div>
                <b>{a.nome}</b>
                <p className="sutil">{periodo(a)} · {a.estado === 'pronto' ? `${itensDe(a.itens)}${a.antes ? `, no lugar de ${numero(a.antes)}` : ''}` : a.estado === 'enviando' ? `${numero(a.enviados)} de ${itensDe(a.itens)}` : texto}</p>
                {a.erro && <p className="erro">{a.erro}</p>}
              </div>
            </li>
          )
        })}
      </ul>
      <div className="botoes-p">
        {fase === 'parado' && <button type="button" onClick={aoRepetir}>Tentar de novo</button>}
        {fase === 'fim' ? <button type="button" onClick={aoRecomecar}>Enviar outros arquivos</button>
          : <button type="button" className="secundario" disabled={fase === 'cancelando' || fase === 'concluindo'} onClick={aoCancelar}>Cancelar envio</button>}
      </div>
    </>
  )
}

function Historico({ cargas: { dados, erro, carregando, repetir } }) {
  return (
    <section aria-label="Histórico de envios">
      <h3>Histórico</h3>
      {erro ? <div className="cartao" role="alert"><p className="erro">{erro}</p><button type="button" onClick={repetir}>Tentar de novo</button></div>
        : !dados ? <Carregando linhas={3} altura={44} />
        : !dados.length ? <p className="cartao sutil">Nenhum envio ainda.</p> : (
          <div className={`tabela-rolavel ${carregando ? 'lendo-p' : ''}`}>
            <table className="precos-p curta-p">
              <thead><tr><th>Arquivo</th><th>De</th><th>Até</th><th className="num">Itens</th><th>Enviado por</th><th>Em</th></tr></thead>
              <tbody>
                {dados.map(c => (
                  <tr key={c.id}>
                    <td className="c-insumo">{c.arquivo || '—'}</td><td className="c-data" data-rotulo="De">{data(c.inicio)}</td><td className="c-data" data-rotulo="Até">{data(c.fim)}</td>
                    <td className="num" data-rotulo="Itens">{numero(c.itens)}</td><td data-rotulo="Enviado por">{c.quem || '—'}</td><td className="c-data" data-rotulo="Em">{dataHora(c.em)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </section>
  )
}
