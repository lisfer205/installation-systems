import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'

// Ao trocar de tela, o <main> dentro do elemento entra suave. Não remonta nada: filtros e textos digitados continuam.
export function useTransicao() {
  const ref = useRef(null)
  const { pathname } = useLocation()
  useEffect(() => {
    // no celular a barra de abas rola: traz a aba aberta para a vista, sem mexer na rolagem da página
    const aba = ref.current?.querySelector('main .abas > a.active'), barra = aba?.parentElement
    if (barra) barra.scrollLeft = aba.offsetLeft - barra.offsetLeft - (barra.clientWidth - aba.offsetWidth) / 2
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    ref.current?.querySelector('main')?.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.2, .8, .2, 1)' })
  }, [pathname])
  return ref
}
