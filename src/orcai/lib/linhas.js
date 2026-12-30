import { normalizar } from './util'

// Símbolo da linha da obra, pela primeira palavra do nome: "Now 111" → linhas/now.svg
const LOGOS = import.meta.glob('../linhas/*.svg', { eager: true, query: '?url', import: 'default' })
export function linhaDaObra(obra) {
  const nome = normalizar(obra).split(' ')[0]
  const logo = LOGOS[`../linhas/${nome.toLowerCase()}.svg`]
  return logo ? { nome, logo } : null
}

// Recorta o quadrado do meio e reduz: a foto vai para o banco com poucos KB
export async function miniatura(arquivo, lado = 240) {
  const img = await createImageBitmap(arquivo).catch(() => null)
  if (!img) throw new Error('Não consegui abrir esta imagem. Use uma foto em JPG, PNG ou WebP.')
  const t = Math.min(img.width, img.height)
  const tela = Object.assign(document.createElement('canvas'), { width: lado, height: lado })
  const c = tela.getContext('2d')
  c.fillStyle = '#fff'; c.fillRect(0, 0, lado, lado)
  c.imageSmoothingQuality = 'high'
  c.drawImage(img, (img.width - t) / 2, (img.height - t) / 2, t, t, 0, 0, lado, lado)
  img.close()
  return tela.toDataURL('image/jpeg', 0.82)
}
