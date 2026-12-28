import { useEffect, useRef, useState } from 'react'

export const igual = v => v ?? ''
export const aparar = t => t.trim()

// Campo digitado: guarda o texto aqui e só manda para o endereço depois de uma pausa, no Enter ou ao sair.
// ler(texto) devolve o valor, ou undefined se ainda não dá para usar.
export function useRascunho(valor, mostrar, ler, aplicar, espera = 300) {
  const atual = valor ?? null
  const [texto, setTexto] = useState(() => mostrar(valor))
  const enviado = useRef(atual), relogio = useRef(null), ultimo = useRef(null)
  useEffect(() => { ultimo.current = { mostrar, aplicar, ler } })
  useEffect(() => {      // mudou por fora (etiqueta, voltar, limpar)
    if (atual === enviado.current) return
    clearTimeout(relogio.current)
    enviado.current = atual
    setTexto(ultimo.current.mostrar(atual))
  }, [atual])
  useEffect(() => () => clearTimeout(relogio.current), [])
  function enviar(t) {
    clearTimeout(relogio.current)
    const lido = ultimo.current.ler(t)
    if (lido === undefined) return
    const v = lido === '' ? null : lido
    if (v === enviado.current) return
    enviado.current = v
    ultimo.current.aplicar(v)
  }
  return {
    invalido: ler(texto) === undefined,
    enviar,
    repor: v => { clearTimeout(relogio.current); enviado.current = v ?? null; setTexto(mostrar(v)) },
    // quem chama tira o valor do endereço; t = o que fica escrito (sem t, continua o que está)
    esquecer: t => { clearTimeout(relogio.current); enviado.current = null; if (t !== undefined) setTexto(t) },
    campo: {
      value: texto,
      onChange: e => { const t = e.target.value; setTexto(t); clearTimeout(relogio.current); relogio.current = setTimeout(() => enviar(t), espera) },
      onBlur: () => enviar(texto),
      onKeyDown: e => e.key === 'Enter' && enviar(texto),
    },
  }
}
