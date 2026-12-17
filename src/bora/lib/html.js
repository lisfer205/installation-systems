// Limpa o texto formatado das anotações: só as tags, atributos e estilos desta lista passam; de resto fica o texto.
// Sem script, sem imagem, sem evento. Vale ao abrir e ao gravar.
const TAGS = new Set(['p', 'div', 'br', 'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'del', 'h1', 'h2', 'h3', 'ul', 'ol', 'li', 'blockquote', 'a', 'span', 'hr', 'code', 'pre', 'mark', 'sub', 'sup', 'font'])
const DESCARTAR = new Set(['script', 'style', 'template', 'iframe', 'object', 'embed', 'head', 'title', 'svg', 'math', 'noscript', 'textarea', 'select', 'button', 'canvas', 'audio',
  'video', 'img', 'picture', 'frame', 'frameset', 'applet', 'link', 'meta', 'base', 'form', 'input'])
const ALINHAMENTOS = ['left', 'center', 'right', 'justify', 'start', 'end']
const COR = /^(#[0-9a-f]{3,8}|rgba?\(\s*[\d.]+%?\s*,\s*[\d.]+%?\s*,\s*[\d.]+%?\s*(,\s*[\d.]+%?\s*)?\)|(?!inherit$|url$|expression$)[a-z]{3,20})$/i

function estilo(de) {
  const s = de.style
  const cores = ['color', 'background-color'].map(p => [p, s.getPropertyValue(p).trim()]).filter(([, v]) => v.length <= 40 && COR.test(v))
  const lado = s.textAlign.toLowerCase()
  return [...cores, ...(ALINHAMENTOS.includes(lado) ? [['text-align', lado]] : [])].map(([p, v]) => `${p}: ${v}`).join('; ')
}

function copiar(de, para) {
  for (const no of de.childNodes) {
    if (no.nodeType === Node.TEXT_NODE) { para.append(no.nodeValue); continue }
    const tag = no.nodeType === Node.ELEMENT_NODE ? no.localName : ''
    if (!tag || DESCARTAR.has(tag)) continue
    if (!TAGS.has(tag)) { copiar(no, para); continue }
    const novo = document.createElement(tag === 'font' ? 'span' : tag)
    const css = estilo(no) || (tag === 'font' && COR.test(no.getAttribute('color') ?? '') ? `color: ${no.getAttribute('color')}` : '')
    if (css) novo.setAttribute('style', css)
    if (tag === 'a') {
      const href = (no.getAttribute('href') ?? '').trim()
      if (/^(https?:\/\/|mailto:|tel:)/i.test(href)) novo.setAttribute('href', href)
      novo.setAttribute('target', '_blank')
      novo.setAttribute('rel', 'noopener noreferrer')
    }
    if (tag === 'ul' && no.classList.contains('checklist')) novo.className = 'checklist'
    if (tag === 'li' && no.getAttribute('data-feito') === '1') novo.setAttribute('data-feito', '1')
    copiar(no, novo)
    para.append(novo)
  }
}

export function limparHtml(html) {
  const saida = document.createElement('div')
  copiar(new DOMParser().parseFromString(html || '', 'text/html').body, saida)   // o documento do DOMParser não roda script nem busca imagem
  return saida.innerHTML
}
