import { chamar, data } from '../nucleo'
import { COLUNAS, limpo, nomeColuna, nulo, simNao } from './colunas'

export const MAXIMO = 100000
const PAGINA = 5000

// Texto que começa com = + - @ viraria fórmula ao abrir ou colar no Excel: o apóstrofo impede
const semFormula = v => (/^[=+\-@]/.test(v) ? `'${v}` : v)
// 1234.5 → "1234,5", sem ponto de milhar e sem notação científica
const decimal = new Intl.NumberFormat('pt-BR', { useGrouping: false, maximumFractionDigits: 10 })

function texto(coluna, v) {
  if (nulo(v) || v === '') return ''
  if (coluna.tipo === 'data') return data(v)
  if (coluna.tipo === 'preco' || coluna.tipo === 'numero') return decimal.format(v)
  if (coluna.tipo === 'sim') return simNao(v)
  return semFormula(limpo(v))
}

/* ---------- Copiar ---------- */
const html = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

// Duas versões: texto com tabulação e tabela HTML. O Excel usa a HTML, em que o pedido "10/16" continua texto e não vira data.
export function paraCopiar(linhas, comCabecalho) {
  const cabecalho = COLUNAS.map(nomeColuna)
  const plano = linhas.map(l => COLUNAS.map(c => texto(c, l[c.id])))
  const celula = (c, l) => {
    const v = l[c.id]
    if (nulo(v) || v === '') return '<td></td>'
    if (c.tipo === 'preco' || c.tipo === 'numero') return `<td x:num="${v}">${texto(c, v)}</td>`
    if (c.tipo) return `<td>${texto(c, v)}</td>`
    return `<td style="mso-number-format:'\\@'">${html(limpo(v))}</td>`
  }
  return {
    texto: [...(comCabecalho ? [cabecalho] : []), ...plano].map(l => l.join('\t')).join('\r\n'),
    html: `<html xmlns:x="urn:schemas-microsoft-com:office:excel"><meta charset="utf-8"><body><table>${comCabecalho ? `<tr>${cabecalho.map(n => `<th>${html(n)}</th>`).join('')}</tr>` : ''}${linhas.map(l => `<tr>${COLUNAS.map(c => celula(c, l)).join('')}</tr>`).join('')}</table></body></html>`,
  }
}

export async function copiar(linhas, comCabecalho) {
  const pronto = paraCopiar(linhas, comCabecalho)
  let foi = false
  const aoCopiar = e => {
    e.preventDefault(); e.stopImmediatePropagation()
    e.clipboardData.setData('text/plain', pronto.texto)
    e.clipboardData.setData('text/html', pronto.html)
    foi = true
  }
  document.addEventListener('copy', aoCopiar, true)
  try { document.execCommand('copy') } finally { document.removeEventListener('copy', aoCopiar, true) }
  if (!foi) await navigator.clipboard.writeText(pronto.texto)      // iPhone sem nada selecionado
}

/* ---------- Exportar ---------- */
// Lê todas as linhas filtradas em páginas. aoAndar({ feitas, total }); sinal cancela.
export async function lerTudo({ filtros, ordem, desc }, aoAndar, sinal) {
  const linhas = []
  let total = null
  do {
    const args = { p_filtros: filtros, p_ordem: ordem, p_desc: desc, p_limite: PAGINA, p_pular: linhas.length }
    let r
    try { r = await chamar('buscar', args, sinal) } catch (e) {
      if (sinal.aborted) throw e
      r = await chamar('buscar', args, sinal)      // uma falha de rede no meio não perde o que já veio
    }
    sinal.throwIfAborted()
    total ??= r.total
    if (total > MAXIMO) throw new Error('São linhas demais para exportar. Filtre mais.')
    if (r.total !== total || (!r.linhas.length && linhas.length < total)) throw new Error('A base mudou durante a exportação. Exporte de novo.')
    for (const l of r.linhas) linhas.push(l)
    aoAndar({ feitas: linhas.length, total })
  } while (linhas.length < total)
  return linhas
}

export const csv = linhas => {
  const campo = v => (/[;"\r\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v)
  return `\ufeff${[COLUNAS.map(nomeColuna), ...linhas.map(l => COLUNAS.map(c => texto(c, l[c.id])))].map(l => l.map(campo).join(';')).join('\r\n')}\r\n`
}

// Monta o Excel em segundo plano: 100 mil linhas levam vários segundos e travariam a tela. Cancelar encerra na hora.
const montarExcel = (linhas, sinal) => new Promise((ok, falhou) => {
  const ajudante = new Worker(new URL('./planilha.worker.js', import.meta.url), { type: 'module' })
  const parar = () => ajudante.terminate()
  sinal.addEventListener('abort', () => { parar(); falhou(sinal.reason) })
  ajudante.onmessage = ({ data: r }) => { parar(); r.blob ? ok(r.blob) : falhou(new Error(`Não consegui montar o Excel. ${r.erro}`)) }
  ajudante.onerror = () => { parar(); falhou(new Error('Não consegui montar o Excel. Tente de novo ou use o CSV.')) }
  ajudante.postMessage(linhas)
})

function baixar(blob, nome) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: nome })
  document.body.append(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}

export async function exportar(tipo, consulta, hoje, aoAndar, sinal) {
  const linhas = await lerTudo(consulta, aoAndar, sinal)
  aoAndar({ feitas: linhas.length, total: linhas.length, montando: true })
  await new Promise(r => setTimeout(r, 50))      // a tela mostra "montando" antes do trabalho pesado
  const nome = `precobase_${hoje}`
  const blob = tipo === 'csv' ? new Blob([csv(linhas)], { type: 'text/csv;charset=utf-8' }) : await montarExcel(linhas, sinal)
  sinal.throwIfAborted()
  baixar(blob, `${nome}.${tipo}`)
  return linhas.length
}
