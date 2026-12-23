import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, LoaderCircle, Search, X } from 'lucide-react'

// Peças com movimento, para todos os sistemas. O botão elástico, a aba deslizante e o balão valem sozinhos (movimento.css e <Baloes />).
const semMovimento = () => matchMedia('(prefers-reduced-motion: reduce)').matches

// Segurar para confirmar: só para o que não tem volta (excluir, recusar). Enche enquanto segura; soltar antes cancela.
export function BotaoSegurar({ aoConfirmar, children, tempo = 800, className = 'perigo', disabled, ...resto }) {
  const [segurando, setSegurando] = useState(false)
  const [dica, setDica] = useState(false)
  const relogio = useRef(null)
  const feito = useRef(false)
  useEffect(() => () => clearTimeout(relogio.current), [])
  function comecar() {
    if (disabled || segurando) return
    feito.current = false
    setSegurando(true); setDica(false)
    relogio.current = setTimeout(() => { feito.current = true; setSegurando(false); aoConfirmar() }, tempo)
  }
  function parar() {
    clearTimeout(relogio.current)
    if (segurando && !feito.current) setDica(true)
    setSegurando(false)
  }
  const tecla = e => e.key === 'Enter' || e.key === ' '
  return (
    <button type="button" {...resto} disabled={disabled} className={`segurar ${className} ${segurando ? 'segurando' : ''}`} style={{ '--tempo': `${tempo}ms` }}
      onPointerDown={e => e.button === 0 && comecar()} onPointerUp={parar} onPointerLeave={parar} onPointerCancel={parar} onContextMenu={e => e.preventDefault()}
      onKeyDown={e => { if (tecla(e)) { e.preventDefault(); if (!e.repeat) comecar() } }} onKeyUp={e => tecla(e) && parar()} onBlur={parar}
      // leitor de tela não segura: confirma com uma pergunta
      onClick={e => e.detail === 0 && !segurando && !feito.current && confirm('Confirmar?') && aoConfirmar()}>
      <span className="com-icone">{children}</span>
      <span className="segurar-dica" aria-live="polite">{dica ? 'Segure para confirmar' : ''}</span>
    </button>
  )
}

// Botão que vira progresso: aoClicar devolve uma promessa. Gira enquanto espera e mostra o visto se deu certo.
// Deu errado = a promessa falhou ou devolveu false ou { erro }.
export function BotaoAcao({ aoClicar, children, className = '', disabled, ...resto }) {
  const [fase, setFase] = useState('')          // '' | 'indo' | 'feito'
  const vivo = useRef(true)
  useEffect(() => { vivo.current = true; return () => { vivo.current = false } }, [])
  async function ir(e) {
    if (fase === 'indo') return
    setFase('indo')
    let certo = false
    try { const r = await aoClicar(e); certo = r !== false && !r?.erro } finally { if (vivo.current) setFase(certo ? 'feito' : '') }
    if (certo) setTimeout(() => vivo.current && setFase(''), 1100)
  }
  return (
    <button type="button" {...resto} className={`acao ${fase} ${className}`} disabled={disabled} aria-busy={fase === 'indo'} onClick={ir}>
      <span className="acao-texto com-icone">{children}</span>
      {fase && <span className="acao-fase">{fase === 'indo' ? <LoaderCircle size={18} className="girando" /> : <Check size={18} />}</span>}
    </button>
  )
}

// Ímã: o conteúdo acompanha o mouse alguns pixels. Um por tela, na ação principal.
export function Ima({ children, forca = 5 }) {
  const ref = useRef(null)
  function mover(e) {
    if (e.pointerType !== 'mouse' || semMovimento()) return
    const r = ref.current.getBoundingClientRect()
    const eixo = (p, ini, tam) => Math.max(-1, Math.min(1, (p - ini - tam / 2) / (tam / 2))) * forca
    ref.current.firstElementChild.style.translate = `${eixo(e.clientX, r.left, r.width)}px ${eixo(e.clientY, r.top, r.height)}px`
  }
  return <span ref={ref} className="ima" onPointerMove={mover} onPointerLeave={() => { ref.current.firstElementChild.style.translate = '' }}>{children}</span>
}

// Menu que nasce do botão. opcoes: [{ nome, icone, aoClicar, perigo, desabilitado }]
export function MenuBotao({ rotulo, icone: Icone, opcoes, className = 'secundario' }) {
  const [pos, setPos] = useState(null)
  const botao = useRef(null)
  const lista = useRef(null)
  const id = useId()
  const fechar = () => { setPos(null); botao.current?.focus() }
  function abrir() {
    if (pos) return setPos(null)
    const r = botao.current.getBoundingClientRect()
    const acima = innerHeight - r.bottom < 260 && r.top > 260
    const direita = r.left + 240 > innerWidth
    setPos({ transformOrigin: `${acima ? 'bottom' : 'top'} ${direita ? 'right' : 'left'}`, ...(acima ? { bottom: innerHeight - r.top + 6 } : { top: r.bottom + 6 }), ...(direita ? { right: Math.max(8, innerWidth - r.right) } : { left: r.left }) })
  }
  const aberto = Boolean(pos)
  useEffect(() => {
    if (!aberto) return
    lista.current?.querySelector('button:not(:disabled)')?.focus()
    const fora = e => !lista.current?.contains(e.target) && !botao.current?.contains(e.target) && setPos(null)
    const some = () => setPos(null)
    document.addEventListener('pointerdown', fora); addEventListener('scroll', some, true); addEventListener('resize', some)
    return () => { document.removeEventListener('pointerdown', fora); removeEventListener('scroll', some, true); removeEventListener('resize', some) }
  }, [aberto])
  function tecla(e) {
    if (e.key === 'Escape') { e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); return fechar() }
    if (e.key === 'Tab') return setPos(null)
    if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return
    e.preventDefault()
    const b = [...lista.current.querySelectorAll('button:not(:disabled)')]
    b[(b.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1) + b.length) % b.length]?.focus()
  }
  return (
    <>
      <button ref={botao} type="button" className={`com-icone ${className}`} aria-haspopup="menu" aria-expanded={aberto} aria-controls={aberto ? id : undefined} onClick={abrir}>{Icone && <Icone size={17} />}{rotulo}</button>
      {aberto && createPortal(
        <div ref={lista} id={id} role="menu" className="menu-botao" style={pos} onKeyDown={tecla}>
          {opcoes.map(({ nome, icone: I, aoClicar, perigo, desabilitado }) => (
            <button key={nome} type="button" role="menuitem" disabled={desabilitado} className={perigo ? 'ruim' : ''} onClick={() => { fechar(); aoClicar() }}>{I && <I size={17} />}{nome}</button>
          ))}
        </div>, document.body)}
    </>
  )
}

// Busca que abre: uma lupa que vira campo. Continua aberta enquanto tiver texto.
export function BuscaQueAbre({ valor, aoMudar, placeholder = 'Buscar', rotulo = 'Buscar' }) {
  const [aberta, setAberta] = useState(Boolean(valor))
  const campo = useRef(null)
  return (
    <span className={`busca-abre ${aberta || valor ? 'aberta' : ''}`}>
      <button type="button" className="icone" title={rotulo} aria-label={rotulo} aria-expanded={aberta} onClick={() => { setAberta(true); campo.current.focus() }}><Search size={18} /></button>
      <input ref={campo} type="text" inputMode="search" aria-label={rotulo} placeholder={placeholder} value={valor} onFocus={() => setAberta(true)} onBlur={() => !valor && setAberta(false)}
        onChange={e => aoMudar(e.target.value)} onKeyDown={e => { if (e.key === 'Escape' && (valor || aberta)) { e.stopPropagation(); aoMudar(''); campo.current.blur() } }} />
      {valor && <button type="button" className="icone" title="Limpar a busca" aria-label="Limpar a busca" onClick={() => { aoMudar(''); campo.current.focus() }}><X size={16} /></button>}
    </span>
  )
}

// Carregar e revelar: blocos que brilham no lugar do "Carregando…". O conteúdo que entra depois usa a classe .cascata ou .revelar.
export const Carregando = ({ linhas = 4, altura = 58 }) => (
  <div className="carregando" role="status" aria-label="Carregando">{Array.from({ length: linhas }, (_, i) => <div key={i} className="esqueleto" style={{ height: altura }} />)}</div>
)

// Balão com peso: um só para o site inteiro, no lugar da dica cinza do navegador. Cai com um pequeno balanço. Só com mouse.
export function Baloes() {
  const [b, setB] = useState(null)
  useEffect(() => {
    if (!matchMedia('(hover: hover)').matches) return
    let alvo = null, espera
    const soltar = () => {
      clearTimeout(espera)
      if (alvo && !alvo.hasAttribute('title')) alvo.setAttribute('title', alvo.dataset.balao)
      if (alvo) delete alvo.dataset.balao
      alvo = null; setB(null)
    }
    const entrar = e => {
      const novo = e.target.closest?.('button[title], a[title], [data-balao]')
      if (novo === alvo) return
      soltar()
      if (!novo?.title) return
      alvo = novo
      alvo.dataset.balao = alvo.title; alvo.removeAttribute('title')      // senão apareceriam os dois
      espera = setTimeout(() => {
        if (!alvo?.isConnected) return soltar()
        const r = alvo.getBoundingClientRect(), embaixo = r.top < 70
        setB({ texto: alvo.dataset.balao, embaixo, x: Math.max(130, Math.min(innerWidth - 130, r.left + r.width / 2)), y: embaixo ? r.bottom + 8 : r.top - 8 })
      }, 350)
    }
    document.addEventListener('pointerover', entrar); document.addEventListener('pointerdown', soltar, true); addEventListener('scroll', soltar, true)
    return () => { soltar(); document.removeEventListener('pointerover', entrar); document.removeEventListener('pointerdown', soltar, true); removeEventListener('scroll', soltar, true) }
  }, [])
  return b && <div key={`${b.x} ${b.y}`} className={`balao ${b.embaixo ? 'embaixo' : ''}`} style={{ left: b.x, top: b.y }} aria-hidden="true"><span>{b.texto}</span></div>
}
