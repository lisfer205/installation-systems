import gravarExcel from 'write-excel-file/browser'
import { COLUNAS, limpo, nomeColuna, nulo, simNao } from './colunas'

const REAIS = '"R$" #,##0.00##'
// inteiro à parte: com "0.####" o Excel mostraria "10,"
const formato = (c, v) => (c.tipo === 'preco' ? REAIS : Number.isInteger(v) ? '#,##0' : '#,##0.00##')

function celula(c, v) {
  if (nulo(v) || v === '') return null
  if (c.tipo === 'data') return { value: new Date(`${v}T00:00:00Z`), type: Date, format: 'dd/mm/yyyy' }      // o Excel não tem fuso: vai como UTC
  if (c.tipo === 'preco' || c.tipo === 'numero') return { value: Number(v), type: Number, format: formato(c, Number(v)) }
  return { value: c.tipo === 'sim' ? simNao(v) : limpo(v), type: String }
}

self.onmessage = async ({ data: linhas }) => {
  try {
    const dados = [
      COLUNAS.map(c => ({ value: nomeColuna(c), fontWeight: 'bold' })),
      ...linhas.map(l => COLUNAS.map(c => celula(c, l[c.id]))),
    ]
    // worker: false = compacta aqui mesmo, que já é segundo plano
    const blob = await gravarExcel(dados, { sheet: 'Preços', stickyRowsCount: 1, columns: COLUNAS.map(c => ({ width: c.largura })) }, { worker: false }).toBlob()
    self.postMessage({ blob })
  } catch (e) { self.postMessage({ erro: e.message }) }
}
