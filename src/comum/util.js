// Igual à função normalizar() do banco: maiúsculas, sem acento, espaço simples
export const normalizar = s => (s ?? '').toString().toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim()

// '2026-12-16T17:44:30Z' → '16/12/26 14:44'
export const dataHora = iso => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', '')
