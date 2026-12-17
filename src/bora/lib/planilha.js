// Cópia no formato da planilha antiga (bora.copia_planilha): uma aba por tabela, tudo em texto, como o programa anterior gravava.
const LEIA = `Cópia do Bora Instal no formato da planilha antiga
Serve para voltar ao programa anterior (Streamlit) sem perder o que foi lançado no site.
Cada aba daqui substitui a aba de mesmo nome na planilha "Bora Instal - Dados".
Não troque a aba "usuarios": ela guarda as senhas. Confira cargo, situação e grupo de cada um pela aba "pessoas (conferir)".
Pessoas que entraram depois da mudança precisam ser cadastradas no programa antigo.
As anotações não vêm aqui, porque são de cada pessoa.
Depois de trocar as abas, o programa antigo precisa ser liberado para gravar de novo.`

const texto = v => (v === null || v === undefined || v === '' ? null : { value: typeof v === 'object' ? JSON.stringify(v) : String(v), type: String })

export function abasDaPlanilha(abas) {
  return [
    ...abas.map(({ nome, colunas, linhas }) => ({ sheet: nome, stickyRowsCount: 1, data: [colunas.map(texto), ...linhas.map(l => colunas.map(c => texto(l[c])))] })),
    { sheet: 'LEIA-ME', columns: [{ width: 120 }], data: LEIA.split('\n').map(l => [texto(l)]) },
  ]
}

export async function baixarPlanilha(abas, hoje) {
  const { default: gravarExcel } = await import('write-excel-file/browser')
  await gravarExcel(abasDaPlanilha(abas)).toFile(`bora_instal_planilha_antiga_${hoje}.xlsx`)
}
