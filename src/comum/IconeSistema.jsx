import { LayoutGrid } from 'lucide-react'

// Ícones dos sistemas: a inicial em traço reto e três riscos no canto. Só vermelho, branco e azul.
const ICONES = {
  bora: { fundo: '#c12033', letra: '#fff', riscos: '#fff', d: 'M15 29.7H32.6A9.4 9.4 0 0 1 32.6 48.5H15V14.5H30.5A7.6 7.6 0 0 1 30.5 29.7H15' },
  atarefando: { fundo: '#1b3a6b', letra: '#fff', riscos: '#f03a3e', d: 'M12.5 50.5L27.5 15.5L42.5 50.5M18.2 38.5H36.8' },
  orcai: { fundo: '#fff', letra: '#1b3a6b', riscos: '#c12033', borda: '#1b3a6b', d: 'M26.5 19.5A14.8 14.8 0 1 0 26.5 49.1A14.8 14.8 0 1 0 26.5 19.5Z' },
}

export default function IconeSistema({ id, tamanho }) {
  const i = ICONES[id]
  if (!i) return <LayoutGrid size={tamanho} strokeWidth={1.6} aria-hidden="true" />
  return (
    <svg viewBox="0 0 64 64" width={tamanho} height={tamanho} aria-hidden="true">
      <rect width="64" height="64" rx="15" fill={i.borda ?? i.fundo} />
      {i.borda && <rect x="3" y="3" width="58" height="58" rx="12" fill={i.fundo} />}
      <path d={i.d} fill="none" stroke={i.letra} strokeWidth="5.2" />
      <path d="M40.5 22l8-8M44.8 26.3l8-8M49.1 30.6l8-8" fill="none" stroke={i.riscos} strokeWidth="3.4" />
    </svg>
  )
}
