// Minhas anotações: mural de post-its, cadernos e editor de texto formatado (o mesmo do programa em Streamlit, sem React).
//
// Quem usa (pages/Anotacoes.jsx):
//   new Anotacoes(elemento): monta dentro do elemento; destruir() desmonta (o que falta salvar ainda é enviado).
//   receber({ notas, cadernos, nome, resultado }): mostra o que está gravado, agora ou depois de cada gravação.
//   dispararAcao("acao", { tipo, pedido, ... }): a tela pede para gravar. Uma ação por vez; a próxima só sai quando o
//   resultado da anterior volta em resultado (mesmo "pedido"), ou depois de um tempo sem resposta.
// Salvamento automático: 2,5 s depois de parar de digitar, ao fechar a anotação e ao sair da aba.

const SALVAR_APOS = 2500;      // ms parado sem digitar
const SALVAR_NO_MAXIMO = 20000; // ms digitando sem parar
const SEM_RESPOSTA = 25000;    // ms: reenvia
const LIMITE = 40000;          // caracteres de HTML por anotação (igual ao banco)

const CORES = [
  ["padrao", "Sem cor"], ["amarelo", "Amarelo"], ["laranja", "Laranja"], ["rosa", "Rosa"],
  ["roxo", "Roxo"], ["azul", "Azul"], ["verde", "Verde"], ["cinza", "Cinza"],
];
const CORES_CADERNO = {
  azul: "#3b82f6", verde: "#16a34a", amarelo: "#eab308", laranja: "#f97316",
  vermelho: "#dc2626", rosa: "#ec4899", roxo: "#8b5cf6", cinza: "#6b7280",
};
const CORES_TEXTO = [
  ["", "Automática"], ["#d93025", "Vermelho"], ["#e8710a", "Laranja"], ["#b8860b", "Mostarda"],
  ["#1e8e3e", "Verde"], ["#1a73e8", "Azul"], ["#7b4fc9", "Roxo"], ["#80868b", "Cinza"],
];
const DESTAQUES = [
  ["", "Sem destaque"], ["rgba(255, 214, 0, 0.55)", "Amarelo"], ["rgba(118, 255, 3, 0.4)", "Verde"],
  ["rgba(0, 176, 255, 0.35)", "Azul"], ["rgba(255, 64, 129, 0.35)", "Rosa"], ["rgba(255, 145, 0, 0.45)", "Laranja"],
];

const P = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICONE = {
  busca: P('<circle cx="11" cy="11" r="7.5"/><line x1="21" y1="21" x2="16.5" y2="16.5"/>'),
  mais: P('<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>'),
  x: P('<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>'),
  pino: P('<line x1="12" y1="17" x2="12" y2="22"/><path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z"/>'),
  pinoCheio: '<svg viewBox="0 0 24 24" aria-hidden="true" style="fill:currentColor"><line x1="12" y1="17" x2="12" y2="22"/><path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z"/></svg>',
  paleta: P('<circle cx="13.5" cy="6.5" r="1"/><circle cx="17.5" cy="10.5" r="1"/><circle cx="8.5" cy="7.5" r="1"/><circle cx="6.5" cy="12.5" r="1"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.93 0 1.65-.75 1.65-1.69 0-.44-.18-.84-.44-1.13-.29-.29-.44-.65-.44-1.13a1.64 1.64 0 0 1 1.67-1.67h2c3.05 0 5.56-2.5 5.56-5.55C21.97 6.01 17.46 2 12 2z"/>'),
  lixo: P('<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>'),
  restaurar: P('<polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/>'),
  caderno: P('<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>'),
  tudo: P('<path d="M14 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-9"/><path d="M14 3v5a2 2 0 0 0 2 2h5"/><path d="M14 3l7 7"/>'),
  solta: P('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'),
  grade: P('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/>'),
  lista: P('<rect x="3" y="4" width="18" height="6" rx="1.5"/><rect x="3" y="14" width="18" height="6" rx="1.5"/>'),
  reticencias: P('<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>'),
  lapis: P('<path d="M17 3a2.83 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/>'),
  marcadores: P('<line x1="9" y1="6" x2="20" y2="6"/><line x1="9" y1="12" x2="20" y2="12"/><line x1="9" y1="18" x2="20" y2="18"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>'),
  numerada: P('<line x1="10" y1="6" x2="21" y2="6"/><line x1="10" y1="12" x2="21" y2="12"/><line x1="10" y1="18" x2="21" y2="18"/><path d="M4 6h1v4"/><path d="M4 10h2"/><path d="M6 18H4c0-1 2-2 2-3s-1-1.5-2-1"/>'),
  tarefas: P('<rect x="3" y="4" width="6" height="6" rx="1.5"/><path d="m4.5 15.5 1.5 1.5 3-3"/><line x1="13" y1="7" x2="21" y2="7"/><line x1="13" y1="16" x2="21" y2="16"/>'),
  citacao: P('<path d="M3 21c3 0 7-1 7-8V5c0-1.25-.76-2.02-2-2H4c-1.25 0-2 .75-2 1.97V11c0 1.25.75 2 2 2 1 0 1 0 1 1v1c0 1-1 2-2 2s-1 .01-1 1.03V20c0 1 0 1 1 1z"/><path d="M15 21c3 0 7-1 7-8V5c0-1.25-.76-2.02-2-2h-4c-1.25 0-2 .75-2 1.97V11c0 1.25.75 2 2 2h.75c0 2.25.25 4-2.75 4v3c0 1 0 1 1 1z"/>'),
  link: P('<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>'),
  esquerda: P('<line x1="17" y1="10" x2="3" y2="10"/><line x1="21" y1="6" x2="3" y2="6"/><line x1="21" y1="14" x2="3" y2="14"/><line x1="17" y1="18" x2="3" y2="18"/>'),
  centro: P('<line x1="18" y1="10" x2="6" y2="10"/><line x1="21" y1="6" x2="3" y2="6"/><line x1="21" y1="14" x2="3" y2="14"/><line x1="18" y1="18" x2="6" y2="18"/>'),
  direita: P('<line x1="21" y1="10" x2="7" y2="10"/><line x1="21" y1="6" x2="3" y2="6"/><line x1="21" y1="14" x2="3" y2="14"/><line x1="21" y1="18" x2="7" y2="18"/>'),
  desfazer: P('<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
  refazer: P('<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>'),
  linha: P('<line x1="3" y1="12" x2="21" y2="12"/>'),
  borracha: P('<path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/>'),
  marcaTexto: P('<path d="m9 11-6 6v3h9l3-3"/><path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4"/>'),
  copiar: P('<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>'),
  duplicar: P('<rect x="8" y="8" width="14" height="14" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/><line x1="15" y1="12" x2="15" y2="18"/><line x1="12" y1="15" x2="18" y2="15"/>'),
  cadeado: P('<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>'),
  ok: P('<polyline points="20 6 9 17 4 12"/>'),
};

// ====================================================================== utilidades

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, "").slice(0, 16)
  : Math.random().toString(36).slice(2, 10) + Date.now().toString(36));
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

function textoDe(html) {
  const d = document.createElement("div");
  d.innerHTML = String(html || "").replace(/<(br|\/p|\/div|\/li|\/h[1-3])>/gi, " $&");
  return (d.textContent || "").replace(/\s+/g, " ").trim();
}

function semAcento(s) {
  return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function dataDe(txt) { // "2026-12-09 14:05:09" (horário de Brasília, igual ao do aparelho na prática)
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(txt || "");
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : null;
}

function quando(txt) {
  const d = typeof txt === "number" ? new Date(txt) : dataDe(txt);
  if (!d) return "";
  const min = Math.round((Date.now() - d.getTime()) / 60000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const hh = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  if (d >= hoje) return `hoje, ${hh}`;
  const ontem = new Date(hoje); ontem.setDate(ontem.getDate() - 1);
  if (d >= ontem) return `ontem, ${hh}`;
  const dm = `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
  return d.getFullYear() === hoje.getFullYear() ? dm : `${dm}/${d.getFullYear()}`;
}

// Limpeza do que é colado: tira o lixo do Word e de sites. A que garante a segurança é a de lib/html.js, ao abrir e ao gravar.
const TAGS_OK = new Set(["P", "DIV", "BR", "B", "STRONG", "I", "EM", "U", "S", "STRIKE", "DEL", "H1", "H2", "H3", "UL", "OL", "LI",
  "BLOCKQUOTE", "A", "SPAN", "HR", "CODE", "PRE", "MARK", "SUB", "SUP"]);
const TAGS_FORA = new Set(["SCRIPT", "STYLE", "TEMPLATE", "IFRAME", "OBJECT", "EMBED", "HEAD", "TITLE", "SVG", "MATH", "NOSCRIPT",
  "TEXTAREA", "SELECT", "BUTTON", "CANVAS", "AUDIO", "VIDEO", "IMG", "PICTURE", "LINK", "META", "FORM", "INPUT"]);
function limparColado(html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const saida = document.createElement("div");
  const copiar = (origem, destino) => {
    for (const no of Array.from(origem.childNodes)) {
      if (no.nodeType === 3) { destino.appendChild(document.createTextNode(no.nodeValue)); continue; }
      if (no.nodeType !== 1) continue;
      const tag = no.tagName.toUpperCase();
      if (TAGS_FORA.has(tag)) continue;
      if (!TAGS_OK.has(tag)) { copiar(no, destino); continue; }
      const novo = document.createElement(tag === "FONT" ? "span" : tag);
      if (tag === "A") {
        const href = (no.getAttribute("href") || "").trim();
        if (/^(https?:|mailto:|tel:)/i.test(href)) novo.setAttribute("href", href);
      }
      if (tag === "UL" && no.classList.contains("checklist")) novo.className = "checklist";
      if (tag === "LI" && no.getAttribute("data-feito") === "1") novo.setAttribute("data-feito", "1");
      const st = no.style;
      const estilos = [];
      if (st && st.textAlign && ["center", "right", "justify"].includes(st.textAlign)) estilos.push(`text-align: ${st.textAlign}`);
      if (st && st.fontWeight && (st.fontWeight === "bold" || +st.fontWeight >= 600) && tag === "SPAN") {
        const b = document.createElement("b"); copiar(no, b); destino.appendChild(b); continue;
      }
      if (estilos.length) novo.setAttribute("style", estilos.join("; "));
      copiar(no, novo);
      if (tag === "SPAN" && !novo.getAttribute("style")) { while (novo.firstChild) destino.appendChild(novo.firstChild); continue; }
      destino.appendChild(novo);
    }
  };
  copiar(doc.body, saida);
  return saida.innerHTML;
}

// ====================================================================== o app

export default class Anotacoes {
  constructor(raiz) {
    this.raiz = raiz;
    this.notas = new Map();
    this.cadernos = [];
    this.sujas = new Set();
    this.erros = new Map();   // id → motivo (recusada pelo servidor; só tenta de novo depois de outra mudança)
    this.fila = [];           // ações de caderno e de exclusão, na ordem
    this.voo = null;          // {pedido, tipo, itens, enviadoEm}
    this.falhas = 0;
    this.vista = localStorage.getItem("anot_vista") || "todas";
    this.modo = localStorage.getItem("anot_modo") || "grade";
    this.busca = "";
    this.aberta = null;
    this.primeira = true;
    this.temporizador = null;
    this.sujaDesde = 0;

    this.app = el("div", "anot");
    this.raiz.appendChild(this.app);
    this.montar();

    this.verificador = setInterval(() => this.verificarVoo(), 4000);
    // Mudou a largura (girou o celular, abriu a barra lateral): redistribui as colunas.
    this.observador = new ResizeObserver(() => {
      if (this.colunasDesenhadas && this.colunas() !== this.colunasDesenhadas) this.renderArea();
    });
    this.observador.observe(this.app);
    this.aoSair = () => { if (this.sujas.size) this.enviar(true); };
    this.aoFecharJanela = (e) => { if (this.sujas.size || this.voo) { this.enviar(true); e.preventDefault(); e.returnValue = ""; } };
    this.aoTeclar = (e) => this.teclaGlobal(e);
    document.addEventListener("visibilitychange", this.aoSair);
    window.addEventListener("beforeunload", this.aoFecharJanela);
    document.addEventListener("keydown", this.aoTeclar, true);
  }

  destruir() {
    if (this.sujas.size) this.enviar(true);
    clearInterval(this.verificador);
    this.observador.disconnect();
    clearTimeout(this.temporizador);
    document.removeEventListener("visibilitychange", this.aoSair);
    window.removeEventListener("beforeunload", this.aoFecharJanela);
    document.removeEventListener("keydown", this.aoTeclar, true);
  }

  // ------------------------------------------------------------------ dados vindos do banco
  receber(data) {
    this.dispararAcao = this.dispararAcao || (() => {});
    this.nome = data.nome || "";
    const res = data.resultado;
    if (res && this.voo && res.pedido === this.voo.pedido) this.tratarResultado(res);

    this.cadernos = (data.cadernos || []).slice();
    for (const c of this.cadernosLocais || []) if (!this.cadernos.some((x) => x.id === c.id)) this.cadernos.push(c);
    this.cadernos.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base" }));

    const doServidor = new Map((data.notas || []).map((n) => [n.id, n]));
    const emVoo = new Set(this.voo && this.voo.tipo === "salvar" ? this.voo.itens.map((i) => i.id) : []);
    for (const [id, s] of doServidor) {
      const l = this.notas.get(id);
      if (!l) { this.notas.set(id, { ...s }); continue; }
      if (this.sujas.has(id) || emVoo.has(id)) continue;
      if (s.rev > l.rev) {
        this.notas.set(id, { ...s });
        if (this.aberta === id) this.recarregarEditor();
      } else if (s.rev === l.rev) {
        l.atualizada_em = s.atualizada_em; l.criada_em = s.criada_em; l.rascunho = false;
      }
    }
    for (const [id, l] of Array.from(this.notas)) {
      if (!doServidor.has(id) && !this.sujas.has(id) && !emVoo.has(id) && !l.rascunho && !this.erros.has(id)) {
        this.notas.delete(id);
        if (this.aberta === id) this.fecharEditor(false);
      }
    }
    if (this.vista !== "todas" && this.vista !== "sem" && this.vista !== "lixeira"
        && !this.cadernos.some((c) => c.id === this.vista)) this.vista = "todas";
    this.primeira = false;
    this.render();
    this.atualizarStatus();
    if (!this.voo) this.agendar(300);
  }

  tratarResultado(res) {
    const voo = this.voo;
    this.voo = null;
    if (res.erro) {
      this.falhas += 1;
      if (voo.tipo === "salvar") this.devolver(voo.itens);
      else if (res.erro_tipo === "regra") this.desfazerAcao(voo);
      else this.fila.unshift(voo.acao);
      if (res.erro_tipo === "regra") { this.avisar(res.erro, true); this.falhas = 0; }
      else this.avisar(`${res.erro} Vou tentar de novo.`, true);
      return;
    }
    this.falhas = 0;
    if (voo.tipo === "caderno" && voo.acao.caderno) {
      this.cadernosLocais = (this.cadernosLocais || []).filter((c) => c.id !== voo.acao.caderno.id);
    }
    if (voo.tipo !== "salvar") return;
    for (const [id, motivo] of Object.entries(res.recusadas || {})) {
      const item = voo.itens.find((i) => i.id === id);
      if (item) this.devolver([item], false);
      this.erros.set(id, motivo);
      this.avisar(`“${this.titulo(this.notas.get(id))}” não foi salva: ${motivo}`, true);
    }
    const conflitos = Object.keys(res.conflitos || {});
    for (const id of conflitos) {
      const n = this.notas.get(id);
      if (n) n.rev = -1; // a versão do servidor (de outro aparelho) entra no lugar
    }
    if (conflitos.length) {
      this.avisar(conflitos.length === 1
        ? "Esta anotação tinha sido alterada em outro aparelho. A sua versão foi guardada como uma cópia."
        : `${conflitos.length} anotações tinham sido alteradas em outro aparelho. As suas versões viraram cópias.`);
    }
  }

  devolver(itens, sujar = true) {
    for (const item of itens) {
      const n = this.notas.get(item.id);
      if (!n) continue;
      if (n.rev === item.rev) n.rev = item.base_rev;
      if (sujar) this.sujas.add(item.id);
    }
  }

  desfazerAcao(voo) {
    // Recusada pelo servidor (ex.: nome repetido): a tela volta ao que está gravado.
    if (voo.tipo === "caderno") this.cadernosLocais = (this.cadernosLocais || []).filter((c) => c.id !== voo.acao.caderno.id);
  }

  // ------------------------------------------------------------------ envio
  agendar(ms) {
    clearTimeout(this.temporizador);
    if (this.voo) return;
    if (!this.sujas.size && !this.fila.length) return;
    let espera = ms;
    if (this.falhas) espera = Math.max(ms, Math.min(60000, 4000 * 2 ** (this.falhas - 1)));
    if (this.sujas.size && this.sujaDesde && Date.now() - this.sujaDesde > SALVAR_NO_MAXIMO) espera = 0;
    this.temporizador = setTimeout(() => this.enviar(), espera);
    this.atualizarStatus();
  }

  marcarSuja(id, espera = 600) { // digitação usa SALVAR_APOS; um clique (cor, fixar, lixeira) salva logo
    if (!this.sujas.size) this.sujaDesde = Date.now();
    this.sujas.add(id);
    this.erros.delete(id);
    const n = this.notas.get(id);
    if (n) { n.rascunho = false; n.editadaAgora = Date.now(); }
    this.agendar(espera);
  }

  enviar(agora = false) {
    clearTimeout(this.temporizador);
    if (this.voo) return;
    if (this.aberta) this.lerEditor();
    const pedido = uid();
    if (this.sujas.size) {
      const ids = Array.from(this.sujas).slice(0, 30);
      const itens = [];
      for (const id of ids) {
        this.sujas.delete(id);
        const n = this.notas.get(id);
        if (!n) continue;
        const base = Math.max(0, n.rev || 0);
        n.rev = base + 1;
        itens.push({ id, base_rev: base, rev: base + 1, titulo: n.titulo || "", conteudo: n.conteudo || "",
          cor: n.cor || "padrao", caderno: n.caderno || "", fixada: !!n.fixada, lixeira: !!n.lixeira });
      }
      if (!this.sujas.size) this.sujaDesde = 0;
      if (!itens.length) return this.enviar(agora);
      this.voo = { pedido, tipo: "salvar", itens, enviadoEm: Date.now() };
      this.disparar({ tipo: "salvar", pedido, notas: itens });
    } else if (this.fila.length) {
      const acao = this.fila.shift();
      this.voo = { pedido, tipo: acao.tipo, acao, enviadoEm: Date.now() };
      this.disparar({ ...acao, pedido });
    }
    this.atualizarStatus();
  }

  disparar(acao) {
    try { this.dispararAcao("acao", acao); } catch (e) { console.error(e); }
  }

  verificarVoo() {
    if (this.voo && Date.now() - this.voo.enviadoEm > SEM_RESPOSTA) {
      const voo = this.voo;
      this.voo = null;
      if (voo.tipo === "salvar") this.devolver(voo.itens); else this.fila.unshift(voo.acao);
      this.falhas += 1;
      this.agendar(0);
    }
    // Atualiza "há x min" de vez em quando.
    if (!this.aberta && Date.now() - (this.ultimoRender || 0) > 60000) this.render();
  }

  atualizarStatus() {
    const s = this.app.querySelector(".an-status");
    if (!s) return;
    let cls = "", txt = "Tudo salvo";
    if (this.voo || this.sujas.size || this.fila.length) { cls = "salvando"; txt = "Salvando…"; }
    if (this.falhas && !this.voo) { cls = "an-erro"; txt = "Sem conexão — tentando de novo"; }
    else if (this.falhas) { cls = "an-erro"; txt = "Tentando salvar…"; }
    s.className = `an-status ${cls}`;
    s.innerHTML = `<span class="ponto"></span>${txt}`;
    s.title = this.erros.size ? "Há anotação que não foi salva (veja o aviso)" : "";
    const r = this.app.querySelector(".ed-salvo");
    if (r) r.textContent = txt === "Tudo salvo" ? "Salvo" : txt;
  }

  // ------------------------------------------------------------------ montagem
  montar() {
    this.app.innerHTML = `
      <div class="an-topo">
        <label class="an-busca">${ICONE.busca}<input type="search" placeholder="Buscar nas suas anotações" aria-label="Buscar"></label>
        <button class="btn prim nova">${ICONE.mais}Nova anotação</button>
        <div class="an-modos" role="group" aria-label="Visualização">
          <button class="ico m-grade" title="Mural">${ICONE.grade}</button>
          <button class="ico m-lista" title="Lista">${ICONE.lista}</button>
        </div>
        <span class="an-status"></span>
      </div>
      <div class="corpo">
        <nav class="lateral" aria-label="Cadernos"></nav>
        <main class="area"></main>
      </div>`;
    const busca = this.app.querySelector(".an-busca input");
    busca.addEventListener("input", () => { this.busca = busca.value; this.renderArea(); });
    this.app.querySelector(".nova").addEventListener("click", () => this.novaNota());
    this.app.querySelector(".m-grade").addEventListener("click", () => this.mudarModo("grade"));
    this.app.querySelector(".m-lista").addEventListener("click", () => this.mudarModo("lista"));
  }

  mudarModo(modo) {
    this.modo = modo;
    localStorage.setItem("anot_modo", modo);
    this.renderArea();
  }

  irPara(vista) {
    this.vista = vista;
    localStorage.setItem("anot_vista", vista);
    this.render();
  }

  // ------------------------------------------------------------------ desenho
  render() {
    this.ultimoRender = Date.now();
    this.renderLateral();
    this.renderArea();
  }

  ativas() { return Array.from(this.notas.values()).filter((n) => !n.lixeira && !this.vazia(n)); }
  vazia(n) { return n.rascunho && !n.titulo && !textoDe(n.conteudo); }
  titulo(n) { return (n && (n.titulo || textoDe(n.conteudo).slice(0, 40))) || "Sem título"; }
  caderno(id) { return this.cadernos.find((c) => c.id === id); }

  renderLateral() {
    const nav = this.app.querySelector(".lateral");
    const ativas = this.ativas();
    const lixeira = Array.from(this.notas.values()).filter((n) => n.lixeira).length;
    const conta = (f) => ativas.filter(f).length;
    const item = (vista, icone, nome, n, extra = "") =>
      `<button class="lat-item${this.vista === vista ? " ativo" : ""}" data-vista="${esc(vista)}">${icone}<span class="nome">${esc(nome)}</span>${extra}<span class="n">${n || ""}</span></button>`;
    let html = item("todas", ICONE.tudo, "Todas as anotações", ativas.length);
    html += `<div class="lat-titulo"><span>Cadernos</span><button class="ico novo-caderno" title="Novo caderno" aria-label="Novo caderno">${ICONE.mais}</button></div>`;
    for (const c of this.cadernos) {
      html += item(c.id, `<span class="an-bolinha" style="background:${CORES_CADERNO[c.cor] || CORES_CADERNO.azul}"></span>`, c.nome,
        conta((n) => n.caderno === c.id), `<span class="ico mais" role="button" tabindex="0" data-menu="${esc(c.id)}" title="Opções do caderno">${ICONE.reticencias}</span>`);
    }
    if (conta((n) => !n.caderno || !this.caderno(n.caderno)) || !this.cadernos.length) {
      html += item("sem", ICONE.solta, "Sem caderno", conta((n) => !n.caderno || !this.caderno(n.caderno)));
    }
    html += `<div class="lat-sep"></div>`;
    html += item("lixeira", ICONE.lixo, "Lixeira", lixeira);
    html += `<div class="aviso-privado">${ICONE.cadeado}<span>Só você vê as suas anotações aqui no app. Não guarde senhas nelas.</span></div>`;
    nav.innerHTML = html;

    nav.querySelectorAll(".lat-item").forEach((b) => {
      b.addEventListener("click", (e) => {
        const menu = e.target.closest("[data-menu]");
        if (menu) { e.stopPropagation(); this.menuCaderno(menu.dataset.menu, menu); return; }
        this.irPara(b.dataset.vista);
      });
      const vista = b.dataset.vista;
      if (vista === "todas") return;
      b.addEventListener("dragover", (e) => { if (this.arrastando) { e.preventDefault(); b.classList.add("alvo"); } });
      b.addEventListener("dragleave", () => b.classList.remove("alvo"));
      b.addEventListener("drop", (e) => {
        e.preventDefault(); b.classList.remove("alvo");
        const n = this.notas.get(this.arrastando);
        if (!n) return;
        if (vista === "lixeira") this.paraLixeira(n.id);
        else { n.caderno = vista === "sem" ? "" : vista; n.lixeira = false; this.marcarSuja(n.id); this.render(); }
      });
    });
    nav.querySelectorAll("[data-menu]").forEach((m) => m.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); this.menuCaderno(m.dataset.menu, m); }
    }));
    nav.querySelector(".novo-caderno").addEventListener("click", (e) => this.formCaderno(null, e.currentTarget));
  }

  filtradas() {
    let lista = Array.from(this.notas.values()).filter((n) => !this.vazia(n));
    const termo = semAcento(this.busca.trim());
    if (this.vista === "lixeira") lista = lista.filter((n) => n.lixeira);
    else {
      lista = lista.filter((n) => !n.lixeira);
      if (!termo) {
        if (this.vista === "sem") lista = lista.filter((n) => !n.caderno || !this.caderno(n.caderno));
        else if (this.vista !== "todas") lista = lista.filter((n) => n.caderno === this.vista);
      }
    }
    if (termo) {
      const partes = termo.split(/\s+/);
      lista = lista.filter((n) => {
        const alvo = semAcento(`${n.titulo} ${textoDe(n.conteudo)} ${this.caderno(n.caderno)?.nome || ""}`);
        return partes.every((p) => alvo.includes(p));
      });
    }
    const chave = (n) => n.editadaAgora ? n.editadaAgora : (dataDe(n.atualizada_em)?.getTime() || 0);
    return lista.sort((a, b) => chave(b) - chave(a));
  }

  renderArea() {
    const area = this.app.querySelector(".area");
    this.app.querySelector(".m-grade").classList.toggle("ativo", this.modo === "grade");
    this.app.querySelector(".m-lista").classList.toggle("ativo", this.modo === "lista");
    const lista = this.filtradas();
    const termo = this.busca.trim();
    let html = "";
    const cab = this.caderno(this.vista);
    if (termo) {
      html += `<div class="cabeca-vista"><h3>Resultados para “${esc(termo)}”</h3><span class="sub">${lista.length} anotação(ões)${this.vista === "lixeira" ? " na lixeira" : ""}</span></div>`;
    } else if (this.vista === "lixeira") {
      html += `<div class="cabeca-vista"><h3>${ICONE.lixo} Lixeira</h3><span class="sub">Anotações que você jogou fora. Dá para restaurar.</span>${lista.length ? '<button class="btn perigo esvaziar">Esvaziar a lixeira</button>' : ""}</div>`;
    } else {
      html += `<button class="criar">${ICONE.lapis}<span>Criar uma anotação${cab ? ` em ${esc(cab.nome)}` : ""}…</span><span class="dica"><span class="ico" title="Lista de tarefas">${ICONE.tarefas}</span></span></button>`;
      if (cab) html += `<div class="cabeca-vista"><h3><span class="an-bolinha" style="display:inline-block;width:14px;height:14px;border-radius:4px;background:${CORES_CADERNO[cab.cor]}"></span>${esc(cab.nome)}</h3><span class="sub">${lista.length} anotação(ões)</span></div>`;
    }
    const fixadas = this.vista === "lixeira" ? [] : lista.filter((n) => n.fixada);
    const outras = this.vista === "lixeira" ? lista : lista.filter((n) => !n.fixada);
    const classe = `mural${this.modo === "lista" ? " lista" : ""}`;
    if (fixadas.length) {
      html += `<div class="secao-titulo">Fixadas</div><div class="${classe}" data-grupo="fixadas"></div>`;
      if (outras.length) html += `<div class="secao-titulo">Outras</div>`;
    }
    if (outras.length) html += `<div class="${classe}" data-grupo="outras"></div>`;
    if (!lista.length) html += this.htmlVazio(termo);
    area.innerHTML = html;
    if (fixadas.length) this.distribuir(area.querySelector('[data-grupo="fixadas"]'), fixadas);
    if (outras.length) this.distribuir(area.querySelector('[data-grupo="outras"]'), outras);
    this.colunasDesenhadas = this.colunas();

    const criar = area.querySelector(".criar");
    if (criar) criar.addEventListener("click", (e) => this.novaNota(!!e.target.closest(".dica")));
    const esvaziar = area.querySelector(".esvaziar");
    if (esvaziar) esvaziar.addEventListener("click", (e) => this.confirmar(e.currentTarget,
      "Apagar de vez todas as anotações da lixeira? Não dá para desfazer.", "Apagar tudo", () => this.excluirDeVez(null)));
  }

  colunas() {
    if (this.modo === "lista") return 1;
    const largura = (this.app.querySelector(".area") || this.app).clientWidth;
    const minimo = largura < 520 ? 150 : 230;
    return Math.max(1, Math.min(6, Math.floor((largura + 14) / (minimo + 14))));
  }

  distribuir(mural, notas) {
    // Cada post-it vai para a coluna mais curta, na ordem: os mais recentes ficam em cima, da esquerda para a direita.
    const cols = Array.from({ length: this.colunas() }, () => mural.appendChild(el("div", "coluna")));
    for (const n of notas) {
      const card = this.cartao(n);
      const alvo = cols.reduce((a, b) => (b.offsetHeight < a.offsetHeight - 2 ? b : a));
      alvo.appendChild(card);
      const p = card.querySelector(".previa");
      if (p && p.scrollHeight > p.clientHeight + 4) p.classList.add("cortada");
    }
  }

  htmlVazio(termo) {
    if (termo) return `<div class="an-vazio"><div class="grande">🔎</div><b>Nada encontrado</b>Tente outra palavra.</div>`;
    if (this.vista === "lixeira") return `<div class="an-vazio"><div class="grande">🗑️</div><b>A lixeira está vazia</b></div>`;
    if (this.vista !== "todas") return `<div class="an-vazio"><div class="grande">📒</div><b>Nenhuma anotação aqui ainda</b>Crie uma acima ou arraste um post-it para este caderno.</div>`;
    return `<div class="an-vazio"><div class="grande">📝</div><b>${this.nome ? `${esc(this.nome)}, este` : "Este"} é o seu cantinho</b>Anote ideias, pendências, contatos, listas de tarefas…<br>Crie cadernos para separar por assunto ou por obra.</div>`;
  }

  cartao(n) {
    const c = this.caderno(n.caderno);
    const art = el("article", `nota cor-${n.cor || "padrao"}${n.fixada ? " fixada" : ""}`);
    art.tabIndex = 0;
    art.dataset.id = n.id;
    const naLixeira = !!n.lixeira;
    art.draggable = !naLixeira;
    const corpo = n.conteudo && textoDe(n.conteudo) ? `<div class="previa rico">${n.conteudo}</div>`
      : (n.titulo ? "" : `<div class="vazia">Anotação vazia</div>`);
    const acoes = naLixeira
      ? `<button class="ico a-restaurar" title="Restaurar">${ICONE.restaurar}</button><button class="ico a-apagar" title="Apagar de vez">${ICONE.lixo}</button>`
      : `<button class="ico a-cor" title="Cor do post-it">${ICONE.paleta}</button><button class="ico a-caderno" title="Mover para caderno">${ICONE.caderno}</button><button class="ico a-lixo" title="Jogar na lixeira">${ICONE.lixo}</button>`;
    art.innerHTML = `${naLixeira ? "" : `<button class="ico pino${n.fixada ? " ativo" : ""}" title="${n.fixada ? "Desafixar" : "Fixar no topo"}">${n.fixada ? ICONE.pinoCheio : ICONE.pino}</button>`}
      ${n.titulo ? `<h4>${esc(n.titulo)}</h4>` : ""}${corpo}
      <footer>${c && this.vista !== c.id ? `<span class="an-chip"><i style="background:${CORES_CADERNO[c.cor]}"></i>${esc(c.nome)}</span>` : ""}
      <span class="quando" title="Última alteração">${esc(quando(n.editadaAgora || n.atualizada_em))}</span>
      <span class="an-acoes">${acoes}</span></footer>`;
    if (this.erros.has(n.id)) art.querySelector(".quando").innerHTML = `<span class="limite">⚠ não salva</span>`;

    art.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (b) {
        e.stopPropagation();
        if (b.classList.contains("pino")) { n.fixada = !n.fixada; this.marcarSuja(n.id); this.renderArea(); }
        else if (b.classList.contains("a-cor")) this.menuCor(n, b);
        else if (b.classList.contains("a-caderno")) this.menuMover(n, b);
        else if (b.classList.contains("a-lixo")) this.paraLixeira(n.id);
        else if (b.classList.contains("a-restaurar")) { n.lixeira = false; this.marcarSuja(n.id); this.render(); this.avisar("Anotação restaurada."); }
        else if (b.classList.contains("a-apagar")) this.confirmar(b, "Apagar esta anotação de vez?", "Apagar", () => this.excluirDeVez([n.id]));
        return;
      }
      const a = e.target.closest("a[href]");
      if (a) { e.preventDefault(); e.stopPropagation(); window.open(a.href, "_blank", "noopener"); return; }
      const li = e.target.closest("ul.checklist > li");
      if (li && !naLixeira && this.cliqueNaCaixa(li, e)) {
        e.stopPropagation();
        this.alternarItemNoCartao(n, art, li);
        return;
      }
      this.abrir(n.id);
    });
    art.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target === art) this.abrir(n.id); });
    art.addEventListener("dragstart", (e) => { this.arrastando = n.id; art.classList.add("arrastando"); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", n.id); });
    art.addEventListener("dragend", () => { this.arrastando = null; art.classList.remove("arrastando"); });
    return art;
  }

  cliqueNaCaixa(li, e) {
    const r = li.getBoundingClientRect();
    return e.clientX - r.left < 26;
  }

  alternarItemNoCartao(n, art, li) {
    const todos = Array.from(art.querySelectorAll(".previa ul.checklist > li"));
    const i = todos.indexOf(li);
    const d = document.createElement("div");
    d.innerHTML = n.conteudo;
    const alvo = d.querySelectorAll("ul.checklist > li")[i];
    if (!alvo) return;
    if (alvo.getAttribute("data-feito") === "1") alvo.removeAttribute("data-feito"); else alvo.setAttribute("data-feito", "1");
    n.conteudo = d.innerHTML;
    if (li.getAttribute("data-feito") === "1") li.removeAttribute("data-feito"); else li.setAttribute("data-feito", "1");
    this.marcarSuja(n.id);
  }

  paraLixeira(id) {
    const n = this.notas.get(id);
    if (!n) return;
    if (this.aberta === id) this.fecharEditor(false);
    if (n.rascunho) { this.notas.delete(id); this.render(); return; }
    n.lixeira = true;
    n.fixada = false;
    this.marcarSuja(id);
    this.render();
    this.avisar("Anotação na lixeira.", false, "Desfazer", () => { n.lixeira = false; this.marcarSuja(id); this.render(); });
  }

  excluirDeVez(ids) {
    const alvo = ids || Array.from(this.notas.values()).filter((n) => n.lixeira).map((n) => n.id);
    const salvas = alvo.filter((id) => !this.notas.get(id)?.rascunho);
    alvo.forEach((id) => { this.notas.delete(id); this.sujas.delete(id); });
    if (salvas.length) this.fila.push({ tipo: "excluir", ids: salvas });
    this.render();
    this.agendar(0);
  }

  // ------------------------------------------------------------------ menus flutuantes
  fecharPop() {
    if (this.pop) { this.pop.remove(); this.pop = null; }
    document.removeEventListener("pointerdown", this.foraDoPop, true);
  }

  abrirPop(ancora, html, montar) {
    this.fecharPop();
    const pop = el("div", "pop", html);
    pop.addEventListener("pointerdown", (e) => e.stopPropagation());
    this.app.appendChild(pop);
    this.pop = pop;
    const r = ancora.getBoundingClientRect();
    const larg = pop.offsetWidth, alt = pop.offsetHeight;
    let x = Math.min(r.left, window.innerWidth - larg - 8);
    let y = r.bottom + 6;
    if (y + alt > window.innerHeight - 8) y = Math.max(8, r.top - alt - 6);
    pop.style.left = `${Math.max(8, x)}px`;
    pop.style.top = `${y}px`;
    this.foraDoPop = (e) => { if (!pop.contains(e.target) && !ancora.contains(e.target)) this.fecharPop(); };
    setTimeout(() => document.addEventListener("pointerdown", this.foraDoPop, true), 0);
    if (montar) montar(pop);
    const foco = pop.querySelector("input, button");
    if (foco) setTimeout(() => foco.focus(), 20);
    return pop;
  }

  menuCor(n, ancora, aoMudar) {
    const html = `<div class="rotulo">Cor do post-it</div><div class="cores">${CORES.map(([k, nome]) =>
      `<button class="cor-${k}${k === "padrao" ? " sem" : ""}${(n.cor || "padrao") === k ? " sel" : ""}" data-cor="${k}" title="${nome}" aria-label="${nome}"></button>`).join("")}</div>`;
    this.abrirPop(ancora, html, (pop) => pop.querySelectorAll("[data-cor]").forEach((b) => b.addEventListener("click", () => {
      n.cor = b.dataset.cor;
      this.marcarSuja(n.id);
      this.fecharPop();
      if (aoMudar) aoMudar(); else this.renderArea();
    })));
  }

  menuMover(n, ancora, aoMudar) {
    const opcoes = [["", "Sem caderno", ICONE.solta], ...this.cadernos.map((c) =>
      [c.id, c.nome, `<span class="an-bolinha" style="background:${CORES_CADERNO[c.cor]}"></span>`])];
    const html = `<div class="rotulo">Mover para</div>${opcoes.map(([id, nome, ic]) =>
      `<button class="item" data-cad="${esc(id)}">${ic}<span>${esc(nome)}</span>${(n.caderno || "") === id ? `<span class="an-ok">${ICONE.ok}</span>` : ""}</button>`).join("")}
      <div class="lat-sep" style="margin:6px 4px"></div><button class="item novo">${ICONE.mais}<span>Novo caderno…</span></button>`;
    this.abrirPop(ancora, html, (pop) => {
      pop.querySelectorAll("[data-cad]").forEach((b) => b.addEventListener("click", () => {
        n.caderno = b.dataset.cad;
        this.marcarSuja(n.id);
        this.fecharPop();
        if (aoMudar) aoMudar();
        this.render();
      }));
      pop.querySelector(".novo").addEventListener("click", () => this.formCaderno(null, ancora, (id) => {
        n.caderno = id; this.marcarSuja(n.id); if (aoMudar) aoMudar(); this.render();
      }));
    });
  }

  menuCaderno(id, ancora) {
    const c = this.caderno(id);
    if (!c) return;
    const html = `<button class="item renomear">${ICONE.lapis}<span>Renomear ou mudar a cor</span></button>
      <button class="item perigo excluir">${ICONE.lixo}<span>Excluir o caderno</span></button>`;
    this.abrirPop(ancora, html, (pop) => {
      pop.querySelector(".renomear").addEventListener("click", () => this.formCaderno(c, ancora));
      pop.querySelector(".excluir").addEventListener("click", () => {
        const qtd = this.ativas().filter((n) => n.caderno === id).length;
        this.confirmar(ancora, `Excluir o caderno “${c.nome}”?${qtd ? ` As ${qtd} anotação(ões) dele não são apagadas: ficam em “Sem caderno”.` : ""}`,
          "Excluir", () => {
            for (const n of this.notas.values()) if (n.caderno === id) { n.caderno = ""; }
            this.cadernos = this.cadernos.filter((x) => x.id !== id);
            this.cadernosLocais = (this.cadernosLocais || []).filter((x) => x.id !== id);
            this.fila.push({ tipo: "caderno_excluir", id });
            if (this.vista === id) this.vista = "todas";
            this.render();
            this.agendar(0);
          });
      });
    });
  }

  formCaderno(c, ancora, depois) {
    let cor = c ? c.cor : Object.keys(CORES_CADERNO)[this.cadernos.length % 8];
    const html = `<form class="form-pop"><label>${c ? "Nome do caderno" : "Novo caderno"}</label>
      <input type="text" maxlength="40" placeholder="Ex.: Now 111, Ideias, Fornecedores" value="${esc(c ? c.nome : "")}">
      <div class="cores" style="padding:0">${Object.entries(CORES_CADERNO).map(([k, hex]) =>
        `<button type="button" data-cor="${k}" class="${k === cor ? "sel" : ""}" style="background:${hex}" title="${k}" aria-label="${k}"></button>`).join("")}</div>
      <div class="msg"></div>
      <div class="an-linha"><button type="button" class="btn cancelar">Cancelar</button><button type="submit" class="btn prim">${c ? "Salvar" : "Criar"}</button></div></form>`;
    this.abrirPop(ancora, html, (pop) => {
      const input = pop.querySelector("input");
      pop.querySelectorAll("[data-cor]").forEach((b) => b.addEventListener("click", () => {
        cor = b.dataset.cor;
        pop.querySelectorAll("[data-cor]").forEach((x) => x.classList.toggle("sel", x === b));
      }));
      pop.querySelector(".cancelar").addEventListener("click", () => this.fecharPop());
      pop.querySelector("form").addEventListener("submit", (e) => {
        e.preventDefault();
        const nome = input.value.replace(/\s+/g, " ").trim();
        const msg = pop.querySelector(".msg");
        if (!nome) { msg.textContent = "Dê um nome ao caderno."; return; }
        if (this.cadernos.some((x) => x !== c && x.nome.toLocaleLowerCase("pt-BR") === nome.toLocaleLowerCase("pt-BR"))) {
          msg.textContent = "Você já tem um caderno com esse nome."; return;
        }
        const id = c ? c.id : uid();
        const novo = { id, nome, cor };
        if (c) Object.assign(c, novo);
        else { this.cadernos.push(novo); this.cadernosLocais = [...(this.cadernosLocais || []), novo]; }
        this.fila.push({ tipo: "caderno", caderno: novo });
        this.fecharPop();
        if (depois) depois(id); else if (!c) this.vista = id;
        this.cadernos.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base" }));
        this.render();
        this.agendar(0);
      });
    });
  }

  confirmar(ancora, texto, botao, acao) {
    const html = `<div class="form-pop"><div style="font-size:14px">${esc(texto)}</div>
      <div class="an-linha"><button class="btn cancelar">Cancelar</button><button class="btn prim sim" style="background:#d93025;border-color:#d93025">${esc(botao)}</button></div></div>`;
    this.abrirPop(ancora, html, (pop) => {
      pop.querySelector(".cancelar").addEventListener("click", () => this.fecharPop());
      pop.querySelector(".sim").addEventListener("click", () => { this.fecharPop(); acao(); });
    });
  }

  avisar(texto, erro = false, botao = null, acao = null) {
    if (this.aviso) this.aviso.remove();
    const a = el("div", `aviso-flutuante${erro ? " an-erro" : ""}`);
    a.appendChild(el("span", "", esc(texto)));
    if (botao) {
      const b = el("button", "", esc(botao));
      b.addEventListener("click", () => { a.remove(); acao(); });
      a.appendChild(b);
    }
    this.app.appendChild(a);
    this.aviso = a;
    setTimeout(() => a.remove(), erro ? 9000 : 5000);
  }

  // ------------------------------------------------------------------ editor
  novaNota(comLista = false) {
    const caderno = this.caderno(this.vista) ? this.vista : "";
    const n = { id: uid(), titulo: "", conteudo: comLista ? '<ul class="checklist"><li><br></li></ul>' : "", cor: "padrao", caderno,
      fixada: false, lixeira: "", rev: 0, rascunho: true, criada_em: "", atualizada_em: "" };
    this.notas.set(n.id, n);
    this.abrir(n.id, true);
  }

  abrir(id, nova = false) {
    const n = this.notas.get(id);
    if (!n) return;
    this.fecharPop();
    if (this.aberta) this.fecharEditor();
    this.aberta = id;
    const naLixeira = !!n.lixeira;
    const fundo = el("div", "fundo-modal");
    fundo.innerHTML = `<div class="editor cor-${n.cor || "padrao"}" role="dialog" aria-modal="true" aria-label="Anotação">
      ${naLixeira ? `<div class="aviso-lixeira">Esta anotação está na lixeira.<button class="btn e-restaurar">${ICONE.restaurar}Restaurar</button></div>` : ""}
      <div class="ed-topo"><input class="ed-titulo" maxlength="150" placeholder="Título" ${naLixeira ? "disabled" : ""}>
        ${naLixeira ? "" : `<button class="ico e-pino${n.fixada ? " ativo" : ""}" title="Fixar no topo">${n.fixada ? ICONE.pinoCheio : ICONE.pino}</button>`}
        <button class="ico e-fechar" title="Fechar (Esc)">${ICONE.x}</button></div>
      ${naLixeira ? "" : this.htmlBarra()}
      <div class="ed-texto rico" contenteditable="${naLixeira ? "false" : "true"}" spellcheck="true" data-vazio="Escreva aqui… (dica: “- ” começa uma lista, “[] ” uma lista de tarefas, “# ” um título)"></div>
      <div class="ed-rodape"><span class="info"><span class="ed-cad"></span><span class="ed-data"></span><span class="ed-salvo"></span><span class="ed-tam"></span></span>
        ${naLixeira ? "" : `<button class="ico e-cor" title="Cor do post-it">${ICONE.paleta}</button>
        <button class="ico e-copiar" title="Copiar o texto">${ICONE.copiar}</button>
        <button class="ico e-duplicar" title="Duplicar">${ICONE.duplicar}</button>
        <button class="ico e-lixo" title="Jogar na lixeira">${ICONE.lixo}</button>`}
        <button class="btn prim e-concluir">Concluído</button></div></div>`;
    this.app.appendChild(fundo);
    this.fundo = fundo;
    this.ed = fundo.querySelector(".ed-texto");
    this.edTitulo = fundo.querySelector(".ed-titulo");
    this.recarregarEditor();
    document.documentElement.style.overflow = "hidden";

    fundo.addEventListener("pointerdown", (e) => { this.cliqueFora = e.target === fundo; });
    fundo.addEventListener("click", (e) => { if (e.target === fundo && this.cliqueFora) this.fecharEditor(); });
    fundo.querySelector(".e-fechar").addEventListener("click", () => this.fecharEditor());
    fundo.querySelector(".e-concluir").addEventListener("click", () => this.fecharEditor());
    const restaurar = fundo.querySelector(".e-restaurar");
    if (restaurar) restaurar.addEventListener("click", () => { n.lixeira = false; this.marcarSuja(id); this.fecharEditor(); this.render(); this.abrir(id); });
    if (!naLixeira) this.ligarEditor(n, fundo);
    setTimeout(() => (nova || !n.titulo ? (nova ? this.edTitulo : this.ed) : this.ed).focus(), 30);
    if (!nova && !naLixeira) setTimeout(() => this.cursorNoFim(), 40);
  }

  recarregarEditor() {
    const n = this.notas.get(this.aberta);
    if (!n || !this.ed) return;
    this.edTitulo.value = n.titulo || "";
    this.ed.innerHTML = n.conteudo || "";
    const editor = this.fundo.querySelector(".editor");
    editor.className = `editor cor-${n.cor || "padrao"}`;
    this.atualizarRodape();
  }

  atualizarRodape() {
    const n = this.notas.get(this.aberta);
    if (!n || !this.fundo) return;
    const c = this.caderno(n.caderno);
    const cad = this.fundo.querySelector(".ed-cad");
    cad.innerHTML = `<button class="ed-caderno" title="Mudar o caderno">${c ? `<i style="background:${CORES_CADERNO[c.cor]}"></i>${esc(c.nome)}` : `${ICONE.caderno}Sem caderno`}</button>`;
    if (!n.lixeira) cad.querySelector("button").addEventListener("click", (e) => this.menuMover(n, e.currentTarget, () => this.atualizarRodape()));
    const data = n.editadaAgora || n.atualizada_em;
    this.fundo.querySelector(".ed-data").textContent = data ? `Editada ${quando(data)}` : "Nova";
    const tam = (this.ed.innerHTML || "").length;
    this.fundo.querySelector(".ed-tam").innerHTML = tam > LIMITE * 0.85
      ? `<span class="limite">${Math.round((tam / LIMITE) * 100)}% do tamanho máximo</span>` : "";
    this.atualizarStatus();
  }

  htmlBarra() {
    const b = (cmd, ic, titulo, extra = "") => `<button class="ico" data-cmd="${cmd}" title="${titulo}" aria-label="${titulo}" ${extra}>${ic}</button>`;
    return `<div class="an-barra" role="toolbar">
      ${b("undo", ICONE.desfazer, "Desfazer (Ctrl+Z)")}${b("redo", ICONE.refazer, "Refazer (Ctrl+Y)")}<span class="sep"></span>
      ${b("h1", '<span class="txt">T<small>1</small></span>', "Título grande")}${b("h2", '<span class="txt">T<small>2</small></span>', "Subtítulo")}<span class="sep"></span>
      ${b("bold", "<b>B</b>", "Negrito (Ctrl+B)")}${b("italic", '<i class="txt">I</i>', "Itálico (Ctrl+I)")}${b("underline", "<u>U</u>", "Sublinhado (Ctrl+U)")}${b("strikeThrough", "<s>S</s>", "Tachado")}
      ${b("cor", '<span style="border-bottom:3px solid #d93025;line-height:1;padding:0 2px">A</span>', "Cor do texto")}${b("destaque", ICONE.marcaTexto, "Marca-texto")}<span class="sep"></span>
      ${b("insertUnorderedList", ICONE.marcadores, "Lista com marcadores")}${b("insertOrderedList", ICONE.numerada, "Lista numerada")}${b("checklist", ICONE.tarefas, "Lista de tarefas")}<span class="sep"></span>
      ${b("quote", ICONE.citacao, "Citação")}${b("link", ICONE.link, "Link (Ctrl+K)")}${b("insertHorizontalRule", ICONE.linha, "Linha divisória")}<span class="sep"></span>
      ${b("justifyLeft", ICONE.esquerda, "Alinhar à esquerda")}${b("justifyCenter", ICONE.centro, "Centralizar")}${b("justifyRight", ICONE.direita, "Alinhar à direita")}
      ${b("limpar", ICONE.borracha, "Limpar a formatação")}</div>`;
  }

  ligarEditor(n, fundo) {
    const ed = this.ed;
    try { document.execCommand("defaultParagraphSeparator", false, "p"); } catch (e) { /* navegador antigo */ }
    const mudou = () => { this.lerEditor(); this.marcarSuja(n.id, SALVAR_APOS); this.atualizarRodape(); this.estadoBarra(); };
    this.edTitulo.addEventListener("input", mudou);
    this.edTitulo.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); ed.focus(); } });
    ed.addEventListener("input", mudou);
    ed.addEventListener("keyup", () => this.estadoBarra());
    ed.addEventListener("mouseup", () => this.estadoBarra());
    ed.addEventListener("keydown", (e) => this.teclaEditor(e, mudou));
    ed.addEventListener("paste", (e) => {
      const dados = e.clipboardData;
      if (!dados) return;
      const html = dados.getData("text/html");
      const texto = dados.getData("text/plain");
      if (!html && !texto) {
        if (dados.files && dados.files.length) { e.preventDefault(); this.avisar("Imagens e arquivos não são guardados nas anotações.", true); }
        return;
      }
      e.preventDefault();
      if (html) document.execCommand("insertHTML", false, limparColado(html));
      else document.execCommand("insertText", false, texto);
    });
    ed.addEventListener("drop", (e) => { if (e.dataTransfer && e.dataTransfer.files.length) { e.preventDefault(); this.avisar("Imagens e arquivos não são guardados nas anotações.", true); } });
    ed.addEventListener("click", (e) => {
      const li = e.target.closest("ul.checklist > li");
      if (li && ed.contains(li) && this.cliqueNaCaixa(li, e)) {
        e.preventDefault();
        if (li.getAttribute("data-feito") === "1") li.removeAttribute("data-feito"); else li.setAttribute("data-feito", "1");
        mudou();
        return;
      }
      const a = e.target.closest("a[href]");
      if (a && (e.ctrlKey || e.metaKey)) { e.preventDefault(); window.open(a.href, "_blank", "noopener"); }
    });
    fundo.querySelector(".an-barra").addEventListener("mousedown", (e) => { if (e.target.closest("[data-cmd]")) e.preventDefault(); });
    fundo.querySelector(".an-barra").addEventListener("click", (e) => {
      const b = e.target.closest("[data-cmd]");
      if (!b) return;
      this.comando(b.dataset.cmd, b, mudou);
    });
    fundo.querySelector(".e-pino").addEventListener("click", (e) => {
      n.fixada = !n.fixada;
      e.currentTarget.classList.toggle("ativo", n.fixada);
      e.currentTarget.innerHTML = n.fixada ? ICONE.pinoCheio : ICONE.pino;
      this.marcarSuja(n.id);
    });
    fundo.querySelector(".e-cor").addEventListener("click", (e) => this.menuCor(n, e.currentTarget, () => {
      fundo.querySelector(".editor").className = `editor cor-${n.cor}`;
    }));
    fundo.querySelector(".e-lixo").addEventListener("click", () => this.paraLixeira(n.id));
    fundo.querySelector(".e-copiar").addEventListener("click", async () => {
      const texto = [n.titulo, ed.innerText].filter(Boolean).join("\n\n");
      try { await navigator.clipboard.writeText(texto); this.avisar("Texto copiado."); } catch (err) { this.avisar("Não consegui copiar.", true); }
    });
    fundo.querySelector(".e-duplicar").addEventListener("click", () => {
      this.lerEditor();
      const copia = { ...n, id: uid(), titulo: n.titulo ? `${n.titulo} (cópia)` : "", rev: 0, rascunho: false, criada_em: "", atualizada_em: "", editadaAgora: Date.now() };
      this.notas.set(copia.id, copia);
      this.marcarSuja(copia.id);
      this.abrir(copia.id);
      this.avisar("Anotação duplicada: você está na cópia.");
    });
  }

  lerEditor() {
    const n = this.notas.get(this.aberta);
    if (!n || !this.ed || n.lixeira) return;
    n.titulo = this.edTitulo.value;
    let html = this.ed.innerHTML;
    if (!this.ed.textContent.trim() && !this.ed.querySelector("hr, li")) html = "";
    n.conteudo = html;
  }

  fecharEditor(salvar = true) {
    if (!this.fundo) return;
    const id = this.aberta;
    if (salvar) this.lerEditor();
    this.fecharPop();
    this.fundo.remove();
    this.fundo = null; this.ed = null; this.edTitulo = null; this.aberta = null;
    document.documentElement.style.overflow = "";
    const n = this.notas.get(id);
    if (n && n.rascunho && !n.titulo && !textoDe(n.conteudo)) this.notas.delete(id);
    this.render();
    if (salvar && this.sujas.size) this.enviar();
    const cartao = this.app.querySelector(`.nota[data-id="${CSS.escape(id || "")}"]`);
    if (cartao) cartao.focus({ preventScroll: true });
  }

  cursorNoFim() {
    if (!this.ed || !this.ed.isContentEditable) return;
    const r = document.createRange();
    r.selectNodeContents(this.ed);
    r.collapse(false);
    const s = window.getSelection();
    s.removeAllRanges();
    s.addRange(r);
  }

  blocoAtual() {
    const s = window.getSelection();
    if (!s.rangeCount) return null;
    let no = s.getRangeAt(0).startContainer;
    if (no.nodeType === 3) no = no.parentNode;
    return no && this.ed && this.ed.contains(no) ? no : null;
  }

  estadoBarra() {
    if (!this.fundo) return;
    const bloco = this.blocoAtual();
    const q = (cmd) => { try { return document.queryCommandState(cmd); } catch (e) { return false; } };
    const dentro = (sel) => !!(bloco && bloco.closest(sel) && this.ed.contains(bloco.closest(sel)));
    const ativos = {
      bold: q("bold"), italic: q("italic"), underline: q("underline"), strikeThrough: q("strikeThrough"),
      insertUnorderedList: dentro("ul:not(.checklist)"), insertOrderedList: dentro("ol"), checklist: dentro("ul.checklist"),
      h1: dentro("h1"), h2: dentro("h2"), quote: dentro("blockquote"), link: dentro("a"),
    };
    this.fundo.querySelectorAll(".an-barra [data-cmd]").forEach((b) => b.classList.toggle("ativo", !!ativos[b.dataset.cmd]));
  }

  comando(cmd, botao, mudou) {
    const ed = this.ed;
    ed.focus();
    const exec = (c, v = null) => document.execCommand(c, false, v);
    const bloco = this.blocoAtual();
    const em = (sel) => bloco && bloco.closest(sel) && ed.contains(bloco.closest(sel)) ? bloco.closest(sel) : null;
    switch (cmd) {
      case "h1": case "h2": exec("formatBlock", em(cmd) ? "p" : cmd); break;
      case "quote": exec("formatBlock", em("blockquote") ? "p" : "blockquote"); break;
      case "checklist": this.alternarTarefas(); break;
      case "insertUnorderedList": {
        const ul = em("ul.checklist");
        if (ul) { ul.classList.remove("checklist"); ul.querySelectorAll("li[data-feito]").forEach((li) => li.removeAttribute("data-feito")); }
        else exec(cmd);
        break;
      }
      case "cor": case "destaque": {
        const s = window.getSelection();
        const faixa = s.rangeCount ? s.getRangeAt(0).cloneRange() : null;
        const lista = cmd === "cor" ? CORES_TEXTO : DESTAQUES;
        const html = `<div class="rotulo">${cmd === "cor" ? "Cor do texto" : "Marca-texto"}</div><div class="cores texto">${lista.map(([v, nome]) =>
          `<button data-v="${v}" title="${nome}" aria-label="${nome}" class="${v ? "" : "sem"}" style="${cmd === "cor" ? `color:${v || "inherit"}` : `background:${v || "transparent"}`}">${cmd === "cor" ? "A" : ""}</button>`).join("")}</div>`;
        this.abrirPop(botao, html, (pop) => pop.querySelectorAll("[data-v]").forEach((b) => b.addEventListener("click", () => {
          this.fecharPop();
          ed.focus();
          if (faixa) { const s2 = window.getSelection(); s2.removeAllRanges(); s2.addRange(faixa); }
          exec("styleWithCSS", true);
          if (cmd === "cor") exec("foreColor", b.dataset.v || getComputedStyle(ed).color);
          else exec("hiliteColor", b.dataset.v || "transparent");
          exec("styleWithCSS", false);
          if (cmd === "cor" && !b.dataset.v) this.tirarCor("color");
          if (cmd === "destaque" && !b.dataset.v) this.tirarCor("background-color");
          mudou();
        })));
        return;
      }
      case "link": this.formLink(botao, mudou); return;
      case "limpar": exec("removeFormat"); exec("unlink"); if (em("h1, h2, h3, blockquote, pre")) exec("formatBlock", "p"); break;
      default: exec(cmd);
    }
    mudou();
  }

  tirarCor(prop) {
    // "Automática" / "Sem destaque": tira o estilo em vez de gravar uma cor fixa (assim acompanha o tema).
    this.ed.querySelectorAll("span[style]").forEach((s) => {
      const v = s.style.getPropertyValue(prop);
      if (!v) return;
      const cor = prop === "color" ? getComputedStyle(this.ed).color : "transparent";
      const norm = (x) => x.replace(/\s/g, "");
      if (norm(v) === norm(cor) || v === "transparent" || norm(v) === "rgba(0,0,0,0)") {
        s.style.removeProperty(prop);
        if (!s.getAttribute("style")) { s.replaceWith(...s.childNodes); }
      }
    });
  }

  alternarTarefas() {
    const bloco = this.blocoAtual();
    const lista = bloco && bloco.closest("ul, ol");
    if (lista && this.ed.contains(lista)) {
      if (lista.tagName === "UL" && lista.classList.contains("checklist")) { document.execCommand("insertUnorderedList"); return; }
      if (lista.tagName === "UL") { lista.classList.add("checklist"); return; }
      document.execCommand("insertOrderedList"); // sai da numerada e vira marcadores abaixo
    }
    document.execCommand("insertUnorderedList");
    const novo = this.blocoAtual();
    const ul = novo && novo.closest("ul");
    if (ul && this.ed.contains(ul)) ul.classList.add("checklist");
  }

  formLink(botao, mudou) {
    const s = window.getSelection();
    const faixa = s.rangeCount ? s.getRangeAt(0).cloneRange() : null;
    const bloco = this.blocoAtual();
    const atual = bloco && bloco.closest("a");
    const html = `<form class="form-pop"><label>Endereço do link</label><input type="url" placeholder="https://..." value="${esc(atual ? atual.getAttribute("href") : "")}">
      ${faixa && faixa.collapsed && !atual ? `<label>Texto</label><input type="text" class="texto" placeholder="Texto do link">` : ""}
      <div class="msg"></div><div class="an-linha">${atual ? '<button type="button" class="btn tirar">Remover link</button>' : ""}<button type="submit" class="btn prim">OK</button></div></form>`;
    this.abrirPop(botao, html, (pop) => {
      const restaurar = () => { this.ed.focus(); if (faixa) { const s2 = window.getSelection(); s2.removeAllRanges(); s2.addRange(faixa); } };
      const tirar = pop.querySelector(".tirar");
      if (tirar) tirar.addEventListener("click", () => { this.fecharPop(); restaurar(); if (atual) { const r = document.createRange(); r.selectNodeContents(atual); const s3 = window.getSelection(); s3.removeAllRanges(); s3.addRange(r); } document.execCommand("unlink"); mudou(); });
      pop.querySelector("form").addEventListener("submit", (e) => {
        e.preventDefault();
        let url = pop.querySelector('input[type="url"]').value.trim();
        if (!url) return;
        if (!/^(https?:|mailto:|tel:)/i.test(url)) url = /@/.test(url) && !/\//.test(url) ? `mailto:${url}` : `https://${url}`;
        const texto = pop.querySelector(".texto")?.value.trim();
        this.fecharPop();
        restaurar();
        if (atual) atual.setAttribute("href", url);
        else if (faixa && faixa.collapsed) document.execCommand("insertHTML", false, `<a href="${esc(url)}">${esc(texto || url)}</a>&nbsp;`);
        else document.execCommand("createLink", false, url);
        mudou();
      });
    });
  }

  teclaEditor(e, mudou) {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === "k") { e.preventDefault(); this.formLink(this.fundo.querySelector('[data-cmd="link"]'), mudou); return; }
    if (mod && e.shiftKey && ["7", "8", "9", "&", "*", "("].includes(e.key)) {
      e.preventDefault();
      const cmd = { 7: "insertOrderedList", "&": "insertOrderedList", 8: "insertUnorderedList", "*": "insertUnorderedList", 9: "checklist", "(": "checklist" }[e.key];
      this.comando(cmd, null, mudou);
      return;
    }
    if (e.key === "Enter" && !e.shiftKey) {
      // Item novo de lista de tarefas nasce desmarcado.
      setTimeout(() => {
        const b = this.blocoAtual();
        const li = b && b.closest("ul.checklist > li");
        if (li && li.getAttribute("data-feito") && !li.textContent.trim()) { li.removeAttribute("data-feito"); mudou(); }
      }, 0);
      return;
    }
    if (e.key === " " && !mod) this.atalhoMarkdown(e, mudou);
  }

  atalhoMarkdown(e, mudou) {
    // "- " / "* " lista, "1. " numerada, "[] " tarefas, "# " título, "## " subtítulo, "> " citação, "--- " linha.
    const s = window.getSelection();
    if (!s.rangeCount || !s.isCollapsed) return;
    const no = s.anchorNode;
    if (!no || no.nodeType !== 3 || !this.ed.contains(no)) return;
    const bloco = no.parentNode.closest("p, div, li, h1, h2, h3, blockquote") || this.ed;
    if (bloco.closest("li") && bloco !== this.ed) return;
    const antes = no.nodeValue.slice(0, s.anchorOffset);
    if (bloco.textContent.trim() !== antes.trim() && bloco !== this.ed) return;
    const mapa = { "-": "insertUnorderedList", "*": "insertUnorderedList", "1.": "insertOrderedList", "[]": "checklist", "[ ]": "checklist",
      "#": "h1", "##": "h2", ">": "quote", "---": "insertHorizontalRule" };
    const cmd = mapa[antes.trim()];
    if (!cmd || antes !== antes.trimStart()) return;
    e.preventDefault();
    const r = document.createRange();
    r.setStart(no, 0); r.setEnd(no, s.anchorOffset);
    s.removeAllRanges(); s.addRange(r);
    document.execCommand("delete");
    this.comando(cmd, null, mudou);
  }

  teclaGlobal(e) {
    if (e.key === "Escape") {
      if (this.pop) { e.preventDefault(); e.stopPropagation(); this.fecharPop(); if (this.ed) this.ed.focus(); return; }
      if (this.aberta) { e.preventDefault(); e.stopPropagation(); this.fecharEditor(); }
      return;
    }
    if (this.aberta && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); this.enviar(); }
  }
}
