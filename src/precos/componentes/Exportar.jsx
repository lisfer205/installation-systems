import { useEffect, useRef, useState } from 'react'
import { Download, FileSpreadsheet, FileText } from 'lucide-react'
import { MenuBotao } from '../../comum/efeitos'
import { useSistema } from '../../comum/sistema'
import { numero, usePrecos } from '../nucleo'
import { MAXIMO, exportar } from './exportacao'

// Botão Exportar (Excel e CSV) com andamento e cancelar. consulta: { filtros, ordem, desc }
export default function Exportar({ consulta, total }) {
  const { pode } = useSistema()
  const { base } = usePrecos()
  const [andamento, setAndamento] = useState(null)      // { feitas, total, montando }
  const [aviso, setAviso] = useState(null)              // [classe, texto]
  const corte = useRef(null)
  useEffect(() => () => corte.current?.abort(), [])
  useEffect(() => { setAviso(null) }, [total])
  if (!pode('exportar') || !total) return null

  async function comecar(tipo) {
    if (total > MAXIMO) return setAviso(['aviso', `São ${numero(total)} linhas, e cada arquivo leva até ${numero(MAXIMO)}. Filtre mais, por exemplo por período ou obra, e exporte de novo.`])
    const c = corte.current = new AbortController()
    setAviso(null); setAndamento({ feitas: 0, total })
    try {
      const n = await exportar(tipo, consulta, base.hoje, a => !c.signal.aborted && setAndamento(a), c.signal)
      setAviso(['ok', `Arquivo pronto: ${numero(n)} ${n === 1 ? 'linha' : 'linhas'}.`])
    } catch (e) {
      if (!c.signal.aborted) setAviso(['erro', e.message])
    } finally { if (corte.current === c) { corte.current = null; setAndamento(null) } }
  }
  return (
    <>
      {!andamento && (
        <MenuBotao rotulo="Exportar" icone={Download} opcoes={[
          { nome: 'Excel (.xlsx)', icone: FileSpreadsheet, aoClicar: () => comecar('xlsx') },
          { nome: 'CSV (.csv)', icone: FileText, aoClicar: () => comecar('csv') },
        ]} />
      )}
      {andamento && (
        <div className="andamento-p">
          <span role="status">{andamento.montando ? `Montando o arquivo…${andamento.total > 30000 ? ' Pode levar um minuto.' : ''}` : `Lendo ${numero(andamento.feitas)} de ${numero(andamento.total)}`}</span>
          <progress max={andamento.total} value={andamento.montando ? undefined : andamento.feitas} aria-label="Andamento da exportação" />
          <button type="button" className="link" onClick={() => { corte.current?.abort(); setAndamento(null) }}>Cancelar</button>
        </div>
      )}
      {aviso && <p className={`aviso-p ${aviso[0]}`} role="status">{aviso[1]}</p>}
    </>
  )
}
