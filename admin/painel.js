/* Painel da Remar Digital.
   Não tem servidor: lê o index.html do repositório, troca só os trechos marcados
   (data-e="..." e <!--lista:...-->) e grava um commit pela API do GitHub.
   A chave de acesso fica apenas no navegador de quem usa o painel. */
(() => {
'use strict';
const REPO = 'RennanMarcel/remardigital', RAMO = 'main', API = 'https://api.github.com/repos/' + REPO;
const GUARDA = 'remar-painel-chave';
const $ = (s, el = document) => el.querySelector(s);
const raiz = $('#raiz');
if (top !== self) { raiz.textContent = 'Abra o painel direto no navegador.'; return; }

/* ---------- utilidades ---------- */
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const copia = o => JSON.parse(JSON.stringify(o));
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function h(tag, props = {}, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e) e[k] = v;
    else e.setAttribute(k, v);
  }
  e.append(...filhos.flat().filter(f => f != null && f !== false));
  return e;
}
function aviso(txt, ruim) {
  const p = h('p', { className: ruim ? 'ruim' : '' }, txt);
  $('#avisos').append(p);
  setTimeout(() => p.remove(), ruim ? 9000 : 5000);
}

/* ---------- o que dá para editar ---------- */
const TEXTOS = [
  ['Capa', [['capa.etiqueta', 'Frase pequena'], ['capa.titulo', 'Título', 'Coloque *asteriscos* na palavra que fica amarela.'], ['capa.texto', 'Texto'], ['capa.botao', 'Botão']]],
  ['Serviços', [['servicos.etiqueta', 'Frase pequena'], ['servicos.titulo', 'Título'], ['servicos.intro', 'Texto']]],
  ['Trabalhos', [['trabalhos.etiqueta', 'Frase pequena'], ['trabalhos.titulo', 'Título']]],
  ['Redes sociais', [['redes.etiqueta', 'Frase pequena'], ['redes.titulo', 'Título'], ['redes.intro', 'Texto']]],
  ['Interações', [['interacoes.etiqueta', 'Frase pequena'], ['interacoes.titulo', 'Título'], ['interacoes.intro', 'Texto']]],
  ['Como funciona', [['como.etiqueta', 'Frase pequena'], ['como.titulo', 'Título'], ['como.intro', 'Texto']]],
  ['Por que a Remar', [['porque.etiqueta', 'Frase pequena'], ['porque.titulo', 'Título']]],
  ['Chamada final e rodapé', [['contato.titulo', 'Título'], ['contato.texto', 'Texto'], ['contato.botao', 'Botão'], ['rodape.frase', 'Frase do rodapé'], ['rodape.direitos', 'Direitos']]]
];
const IDS = TEXTOS.flatMap(g => g[1].map(c => c[0]));
const FOTOS = ['capa.fotoPc', 'capa.fotoCel'];
const ICONE = '<svg viewBox="0 0 24 24"><path d="M12 3l2.5 5.5L20 9l-4 4 1 6-5-3-5 3 1-6-4-4 5.5-.5z"></path></svg>';

/* ---------- ler o site ---------- */
const doc = html => new DOMParser().parseFromString(html, 'text/html');
const texto = el => {
  if (!el) return '';
  const c = el.cloneNode(true);
  c.querySelectorAll('br').forEach(b => b.replaceWith('\n'));
  c.querySelectorAll('em').forEach(b => b.replaceWith('*' + b.textContent + '*'));
  return c.textContent.trim();
};
function regiao(html, nome) {
  const a = `<!--lista:${nome}-->`, b = `<!--/lista:${nome}-->`;
  const i = html.indexOf(a), j = html.indexOf(b);
  if (i < 0 || j < i) throw new Error('Esta versão do site é de antes do painel e não pode ser editada por ele.');
  return [i + a.length, j];
}
function itens(html, nome, sel, fn) {
  const [i, j] = regiao(html, nome);
  return [...doc(html.slice(i, j)).querySelectorAll(sel)].map(e => ({ ...fn(e), oculto: e.hidden }));
}
function ler(html) {
  const d = doc(html), src = e => e ? e.getAttribute('src') : '';
  const meta = s => ($(s, d) || { content: '' }).content;
  const par = t => e => ({ titulo: texto($(t, e)), texto: texto($('p', e)) });
  const c = { textos: {}, fotos: {} };
  IDS.forEach(id => { c.textos[id] = texto($(`[data-e="${id}"]`, d)); });
  FOTOS.forEach(id => { c.fotos[id] = src($(`[data-e="${id}"]`, d)); });
  c.servicos = itens(html, 'servicos', '.serv', e => ({ ...par('h3')(e), icone: $('.ic', e).innerHTML }));
  c.passos = itens(html, 'passos', '.passo', par('h3'));
  c.difs = itens(html, 'difs', '.dif', par('b'));
  c.clientes = itens(html, 'clientes', 'span', e => ({ titulo: texto(e) }));
  c.posts = itens(html, 'posts', 'figure', e => ({ titulo: $('img', e).alt.replace(/^Post /, ''), foto: src($('img', e)) }));
  c.trabalhos = itens(html, 'trabalhos', '.case', e => ({
    titulo: texto($('h3', e)), tipo: texto($('.tipo', e)), texto: texto($('p', e)),
    itens: [...e.querySelectorAll('li')].map(texto).join('\n'),
    link: $('a.btn', e) ? $('a.btn', e).getAttribute('href') : '',
    fotoPc: src($('.pc img', e)), fotoCel: src($('.cel img', e))
  }));
  c.contato = { whats: (html.match(/wa\.me\/55(\d+)/) || [])[1] || '', insta: (html.match(/instagram\.com\/([\w.]+)/) || [])[1] || '' };
  c.google = { titulo: d.title, descricao: meta('meta[name="description"]'), compartilhar: meta('meta[property="og:description"]') };
  return c;
}

/* ---------- escrever o site ---------- */
const paraHtml = (t, id) => {
  let s = esc((t || '').trim()).replace(/&quot;/g, '"').replace(/\r?\n/g, '<br>');
  if (id === 'capa.titulo') s = s.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  return s;
};
const foneBonito = n => `(${n.slice(0, 2)}) ${n.slice(2, -4)}-${n.slice(-4)}`;
const oc = i => i.oculto ? ' hidden' : '';
const MOLDES = {
  servicos: l => l.map(i => `\n   <div class="serv"${oc(i)}><div class="ic">${i.icone}</div><h3>${paraHtml(i.titulo)}</h3><p>${paraHtml(i.texto)}</p></div>`).join(''),
  passos: l => l.map(i => `\n   <div class="passo"${oc(i)}><h3>${paraHtml(i.titulo)}</h3><p>${paraHtml(i.texto)}</p></div>`).join(''),
  difs: l => l.map(i => `\n   <div class="dif"${oc(i)}><b>${paraHtml(i.titulo)}</b><p>${paraHtml(i.texto)}</p></div>`).join(''),
  clientes: l => l.map(i => `<span${oc(i)}>${paraHtml(i.titulo)}</span>`).join(''),
  posts: l => l.map(i => `\n   <figure${oc(i)}><img loading="lazy" src="${esc(i.foto)}" alt="Post ${esc(i.titulo)}"></figure>`).join(''),
  trabalhos: l => {
    let n = 0;
    return l.map(i => {
      const inv = !i.oculto && n++ % 2 ? ' inv' : '', nome = esc(i.titulo);
      const lista = i.itens.split('\n').map(t => t.trim()).filter(Boolean);
      return `\n  <div class="case${inv}"${oc(i)}>\n   <div class="case-img">` +
        `\n    <div class="pc"><div class="barra"><i></i><i></i><i></i></div><img src="${esc(i.fotoPc)}" alt="Site: ${nome} no computador"></div>` +
        (i.fotoCel ? `\n    <div class="cel"><img src="${esc(i.fotoCel)}" alt="Site: ${nome} no celular"></div>` : '') +
        `\n   </div>\n   <div>` + (i.link ? `\n    <span class="no-ar">No ar</span>` : '') +
        `\n    <h3>${paraHtml(i.titulo)}</h3>\n    <div class="tipo">${paraHtml(i.tipo)}</div>\n    <p style="margin-top:12px">${paraHtml(i.texto)}</p>` +
        (lista.length ? `\n    <ul>${lista.map(t => `\n     <li>${paraHtml(t)}</li>`).join('')}\n    </ul>` : '') +
        (i.link ? `\n    <a class="btn" href="${esc(i.link)}" target="_blank" rel="noopener">Ver site ao vivo ↗</a>` : '') +
        `\n   </div>\n  </div>\n`;
    }).join('') + '  ';
  }
};
function trocaTexto(html, id, novo) {
  const re = new RegExp(`(<(\\w+)\\b[^>]*\\bdata-e="${id.replace('.', '\\.')}"[^>]*>)[\\s\\S]*?(</\\2>)`);
  if (!re.test(html)) throw new Error('Não achei no site o texto ' + id);
  return html.replace(re, (_, a, t, b) => a + novo + b);
}
// só mexe no que mudou entre "de" (o que está no html) e "para"
function escrever(html, de, para) {
  IDS.forEach(id => { if (de.textos[id] !== para.textos[id]) html = trocaTexto(html, id, paraHtml(para.textos[id], id)); });
  FOTOS.forEach(id => { if (de.fotos[id] !== para.fotos[id]) html = html.replace(new RegExp(`(data-e="${id.replace('.', '\\.')}" src=")[^"]*`), (_, a) => a + esc(para.fotos[id])); });
  for (const nome in MOLDES) if (!igual(de[nome], para[nome])) {
    const [i, j] = regiao(html, nome), nl = html.includes('\r\n') ? '\r\n' : '\n';
    html = html.slice(0, i) + MOLDES[nome](para[nome]).replace(/\n/g, nl) + html.slice(j);
  }
  if (de.contato.whats !== para.contato.whats) {
    html = html.replace(/wa\.me\/\d+/g, () => 'wa.me/55' + para.contato.whats);
    html = trocaTexto(html, 'rodape.whats', foneBonito(para.contato.whats));
  }
  if (de.contato.insta !== para.contato.insta) {
    html = html.replace(/instagram\.com\/[\w.]+/g, () => 'instagram.com/' + para.contato.insta);
    html = trocaTexto(html, 'rodape.insta', '@' + esc(para.contato.insta));
  }
  const g = para.google, conteudo = (attr, v) => { html = html.replace(new RegExp(`(<meta ${attr} content=")[^"]*`), (_, a) => a + esc(v)); };
  if (de.google.titulo !== g.titulo) { html = html.replace(/<title>[^<]*/, () => '<title>' + esc(g.titulo)); conteudo('property="og:title"', g.titulo); }
  if (de.google.descricao !== g.descricao) conteudo('name="description"', g.descricao);
  if (de.google.compartilhar !== g.compartilhar) conteudo('property="og:description"', g.compartilhar);
  return html;
}
function problema(c) {
  if (!/^\d{10,11}$/.test(c.contato.whats)) return 'O WhatsApp precisa ter DDD e número (10 ou 11 dígitos).';
  if (!/^[\w.]{1,30}$/.test(c.contato.insta)) return 'O usuário do Instagram só pode ter letras, números, ponto e _.';
  if (!c.google.titulo.trim()) return 'O título do Google está vazio.';
  for (const id of ['capa.titulo', 'capa.botao', 'contato.botao']) if (!c.textos[id].trim()) return 'O título e os botões não podem ficar vazios.';
  for (const t of c.trabalhos) {
    if (!t.titulo.trim()) return 'Tem um trabalho sem nome.';
    if (t.link && !/^https?:\/\/[^\s"<>]+$/i.test(t.link)) return `O endereço do trabalho "${t.titulo}" precisa começar com https://`;
    if (!t.fotoPc) return `Falta a foto de computador do trabalho "${t.titulo}".`;
  }
  for (const p of c.posts) if (!p.foto) return 'Tem um post sem foto.';
  return '';
}

/* ---------- GitHub ---------- */
let chave = '', base = '', htmlBase = '', original = null, atual = null, tela = 'textos', publicando = false;
const novasFotos = new Map(); // caminho -> data:URL
const demo = () => !chave;
async function gh(caminho, opc = {}) {
  let r;
  try {
    r = await fetch(API + caminho, {
      method: opc.metodo || 'GET', cache: 'no-store',
      headers: { Accept: opc.cru ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(chave && { Authorization: 'Bearer ' + chave }) },
      body: opc.corpo && JSON.stringify(opc.corpo)
    });
  } catch { throw new Error('Sem conexão com o GitHub. Confira a internet e tente de novo.'); }
  if (!r.ok) {
    const e = new Error(r.status === 401 ? 'Chave de acesso inválida ou vencida.' : [403, 404].includes(r.status) ? 'A chave não tem permissão neste site (ou o limite de acessos foi atingido).' : `O GitHub respondeu com erro ${r.status}.`);
    e.status = r.status; throw e;
  }
  return opc.cru ? r.text() : r.json();
}
async function carregar() {
  if (demo()) {
    const r = await fetch('../index.html', { cache: 'no-store' });
    if (!r.ok) throw new Error('Não consegui abrir o site.');
    htmlBase = await r.text();
  } else {
    base = (await gh('/git/ref/heads/' + RAMO)).object.sha;
    htmlBase = await gh('/contents/index.html?ref=' + base, { cru: true });
  }
  original = ler(htmlBase); atual = copia(original);
}
const PARTES = { textos: 'textos', fotos: 'fotos da capa', servicos: 'serviços', passos: 'passos', difs: 'diferenciais', clientes: 'clientes', posts: 'posts', trabalhos: 'trabalhos', contato: 'contato', google: 'Google' };
const resumo = () => Object.keys(PARTES).filter(k => !igual(original[k], atual[k])).map(k => PARTES[k]).join(', ');
async function publicar() {
  if (publicando) return;
  const erro = problema(atual);
  if (erro) return aviso(erro, true);
  if (demo()) return aviso('Você está na demonstração: nada é publicado.');
  publicando = true; estado();
  try {
    const novo = escrever(htmlBase, original, atual), arvore = [{ path: 'index.html', mode: '100644', type: 'blob', content: novo }];
    for (const [path, dados] of novasFotos) if (novo.includes(path)) {
      const b = await gh('/git/blobs', { metodo: 'POST', corpo: { content: dados.split(',')[1], encoding: 'base64' } });
      arvore.push({ path, mode: '100644', type: 'blob', sha: b.sha });
    }
    const pai = await gh('/git/commits/' + base);
    const t = await gh('/git/trees', { metodo: 'POST', corpo: { base_tree: pai.tree.sha, tree: arvore } });
    const c = await gh('/git/commits', { metodo: 'POST', corpo: { message: 'Painel: ' + resumo(), tree: t.sha, parents: [base] } });
    try { await gh('/git/refs/heads/' + RAMO, { metodo: 'PATCH', corpo: { sha: c.sha, force: false } }); }
    catch (e) {
      if (e.status === 422 || e.status === 409) throw new Error('O site foi alterado em outro lugar depois que você abriu o painel. Copie o que escreveu, recarregue a página e publique de novo.');
      throw e;
    }
    base = c.sha; htmlBase = novo; original = ler(novo); atual = copia(original);
    aviso('Publicado! Em cerca de 1 minuto aparece no site.');
    desenhar(); esperarNoAr(novo);
  } catch (e) { aviso(e.message, true); }
  publicando = false; estado();
}
async function esperarNoAr(html) {
  const limpo = s => s.replace(/\r/g, '');
  for (let i = 0; i < 30; i++) {
    await new Promise(r => setTimeout(r, 8000));
    if (html !== htmlBase) return;
    try { if (limpo(await (await fetch('../index.html?t=' + Date.now(), { cache: 'no-store' })).text()) === limpo(html)) return aviso('Já está no ar ✓'); } catch { /* tenta de novo */ }
  }
}

/* ---------- fotos ---------- */
async function prepararFoto(arq, largura, nome) {
  if (!/^image\/(jpeg|png|webp)$/.test(arq.type)) throw new Error('Use uma foto JPG, PNG ou WebP.');
  const bmp = await createImageBitmap(arq).catch(() => { throw new Error('Não consegui abrir essa foto.'); });
  const k = Math.min(1, largura / bmp.width), c = h('canvas', { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) }), x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height);
  const limpo = (nome || 'foto').normalize('NFD').replace(/[^\w\s-]/g, '').trim().toLowerCase().replace(/[\s_]+/g, '-').slice(0, 30) || 'foto';
  const caminho = `img/painel/${limpo}-${Date.now().toString(36)}.jpg`;
  novasFotos.set(caminho, c.toDataURL('image/jpeg', .85));
  return caminho;
}
const verFoto = p => novasFotos.get(p) || (p ? '../' + p : '');

/* ---------- prévia ---------- */
let quadro = null, rolagem = 0, espera = 0;
const AJUDA = `<script>(()=>{const m=d=>parent.postMessage(d,'*');
document.addEventListener('click',e=>{const a=e.target.closest('a');if(a){e.preventDefault();const r=a.getAttribute('href');if(r&&r[0]==='#'&&r.length>1){const s=document.querySelector(r);if(s)s.scrollIntoView()}}
const t=e.target.closest('[data-e]');if(t)m({abrir:t.dataset.e})},true);
addEventListener('scroll',()=>m({rolagem:scrollY}),{passive:true});
addEventListener('message',e=>{if(e.source!==parent)return;if(e.data.ir!=null)scrollTo({top:e.data.ir,behavior:'instant'});if(e.data.id){const t=document.querySelector('[data-e="'+e.data.id+'"]');if(t)t.innerHTML=e.data.html}});
m({pronto:1})})()</` + `script>`;
// a prévia roda isolada (sandbox) e recebe as fotos prontas, sem precisar buscá-las
const fotosProntas = new Map();
async function fotoPronta(p) {
  if (novasFotos.has(p)) return novasFotos.get(p);
  if (!fotosProntas.has(p)) fotosProntas.set(p, fetch('../' + p).then(r => r.ok ? r.blob() : Promise.reject()).then(b => new Promise((ok, erro) => {
    const l = new FileReader(); l.onload = () => ok(l.result); l.onerror = erro; l.readAsDataURL(b);
  })).catch(() => { fotosProntas.delete(p); return ''; }));
  return fotosProntas.get(p);
}
function previa() {
  clearTimeout(espera);
  const vez = espera = setTimeout(async () => {
    if (!quadro || !atual) return;
    let html;
    try { html = escrever(htmlBase, original, atual); } catch (e) { return aviso(e.message, true); }
    const usadas = [...new Set([...html.matchAll(/ src="(img\/[^"]+)"/g)].map(m => m[1]))];
    const prontas = new Map(await Promise.all(usadas.map(async p => [p, await fotoPronta(p)])));
    if (vez !== espera) return; // já veio uma alteração mais nova
    html = html.replace(/ src="(img\/[^"]+)"/g, (m, p) => prontas.get(p) ? ` src="${prontas.get(p)}"` : m);
    quadro.srcdoc = html.replace('<head>', () => `<head><base href="${esc(new URL('../', location.href).href)}">`).replace('</body>', () => AJUDA + '</body>');
  }, 350);
}
addEventListener('message', e => {
  if (!quadro || e.source !== quadro.contentWindow || !e.data) return;
  if (e.data.pronto) quadro.contentWindow.postMessage({ ir: rolagem }, '*');
  else if (typeof e.data.rolagem === 'number') rolagem = e.data.rolagem;
  else if (IDS.includes(e.data.abrir)) {
    if (tela !== 'textos') { tela = 'textos'; desenhar(); }
    const c = document.getElementById('c-' + e.data.abrir);
    $('.app').classList.remove('ver');
    c.closest('details').open = true; c.scrollIntoView({ block: 'center' }); c.focus();
  }
});

/* ---------- telas ---------- */
const mudou = () => !!atual && !igual(original, atual);
function estado() {
  const e = $('.estado'); if (!e) return;
  const m = mudou();
  e.textContent = publicando ? 'Publicando...' : m ? 'Alterações não publicadas' : demo() ? 'Demonstração' : 'Tudo publicado';
  e.classList.toggle('mudou', m);
  $('#publicar').disabled = publicando || !m; $('#descartar').hidden = !m || publicando;
  $('.tela').inert = publicando;
}
const alterou = () => { estado(); previa(); };
function campo(rotulo, obj, nome, o = {}) {
  const e = h(o.linhas ? 'textarea' : 'input', { value: obj[nome], ...(o.linhas ? { rows: o.linhas } : { type: 'text' }), ...(o.id && { id: o.id }), ...(o.ph && { placeholder: o.ph }),
    oninput: () => { obj[nome] = o.limpa ? o.limpa(e.value) : e.value; (o.aoMudar || alterou)(); } });
  return h('label', { className: 'campo' }, rotulo, e, o.dica && h('small', {}, o.dica));
}
function campoFoto(rotulo, obj, k, largura, nome) {
  const img = h('img', { src: verFoto(obj[k]), alt: '', hidden: !obj[k] });
  const arq = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', onchange: async () => {
    if (!arq.files[0]) return;
    try { obj[k] = await prepararFoto(arq.files[0], largura, nome()); img.src = verFoto(obj[k]); img.hidden = false; alterou(); } catch (e) { aviso(e.message, true); }
    arq.value = '';
  } });
  return h('label', { className: 'foto' }, rotulo, img, arq, h('span', { className: 'btn' }, obj[k] ? 'Trocar foto' : 'Escolher foto'));
}
const abertos = new WeakSet();
function lista(nome, op) {
  const cx = h('div'), l = atual[nome];
  const redesenha = () => { cx.replaceWith(lista(nome, op)); alterou(); };
  const ic = (txt, dica, fn, off, classe = '') => h('button', { type: 'button', className: 'btn btn-ic ' + classe, title: dica, 'aria-label': dica, disabled: !!off, onclick: fn }, txt);
  if (op.titulo) cx.append(h('h2', {}, op.titulo));
  l.forEach((it, i) => {
    const dentro = h('div', { className: 'corpo', hidden: !abertos.has(it) }, op.corpo(it));
    const mover = d => { l.splice(i + d, 0, l.splice(i, 1)[0]); redesenha(); };
    cx.append(h('div', { className: 'item' + (it.oculto ? ' oculto' : '') },
      h('div', { className: 'cabeca' },
        op.foto && it[op.foto] && h('img', { src: verFoto(it[op.foto]), alt: '' }),
        h('button', { type: 'button', className: 'nome', title: 'Editar', onclick: () => { dentro.hidden = !dentro.hidden; abertos[dentro.hidden ? 'delete' : 'add'](it); } },
          it.titulo || '(sem nome)', h('small', {}, it.oculto ? 'Escondido do site' : (op.sub && it[op.sub]) || 'Clique para editar')),
        ic('↑', 'Subir', () => mover(-1), i === 0), ic('↓', 'Descer', () => mover(1), i === l.length - 1),
        ic(it.oculto ? '🙈' : '👁', it.oculto ? 'Mostrar no site' : 'Esconder do site', () => { it.oculto = !it.oculto; redesenha(); }),
        ic('✕', 'Excluir', () => { if (confirm(`Excluir "${it.titulo || 'item'}"?`)) { l.splice(i, 1); redesenha(); } }, false, 'perigo')),
      dentro));
  });
  cx.append(h('button', { type: 'button', className: 'btn', onclick: () => { const n = op.nova(); l.push(n); abertos.add(n); redesenha(); } }, '+ ' + op.rotulo));
  return cx;
}
const tituloTexto = it => [campo('Título', it, 'titulo'), campo('Texto', it, 'texto', { linhas: 2 })];
const TELAS = {
  textos: ['✏️ Textos', 'Clique num texto da prévia para ir direto ao campo dele.', () => TEXTOS.map(([nome, cs], i) =>
    h('details', { className: 'grupo', open: i === 0 }, h('summary', {}, nome), h('div', { className: 'corpo' },
      cs.map(([id, r, dica]) => campo(r, atual.textos, id, { id: 'c-' + id, linhas: 1, dica, aoMudar: () => { estado(); if (quadro) quadro.contentWindow.postMessage({ id, html: paraHtml(atual.textos[id], id) }, '*'); } })),
      i === 0 && h('div', { className: 'dupla' }, campoFoto('Foto do computador', atual.fotos, 'capa.fotoPc', 1280, () => 'capa'), campoFoto('Foto do celular', atual.fotos, 'capa.fotoCel', 600, () => 'capa-cel')))))],
  trabalhos: ['💻 Trabalhos', 'Os sites que aparecem no portfólio.', () => [lista('trabalhos', {
    rotulo: 'Novo trabalho', foto: 'fotoPc', sub: 'tipo',
    nova: () => ({ titulo: 'Novo trabalho', tipo: '', texto: '', itens: '', link: '', fotoPc: '', fotoCel: '', oculto: false }),
    corpo: it => [campo('Nome do cliente', it, 'titulo'), campo('Tipo de negócio', it, 'tipo', { ph: 'Ex.: Padaria · Recife' }), campo('Descrição', it, 'texto', { linhas: 3 }),
      campo('Destaques', it, 'itens', { linhas: 4, dica: 'Um por linha.' }), campo('Endereço do site', it, 'link', { ph: 'https://', limpa: v => v.trim(), dica: 'Sem endereço, o botão e o selo "No ar" não aparecem.' }),
      h('div', { className: 'dupla' }, campoFoto('Foto no computador', it, 'fotoPc', 1280, () => it.titulo), campoFoto('Foto no celular (opcional)', it, 'fotoCel', 600, () => it.titulo + ' cel'))]
  })]],
  posts: ['📱 Posts', 'As artes da parte de redes sociais.', () => [lista('posts', {
    rotulo: 'Novo post', foto: 'foto', nova: () => ({ titulo: '', foto: '', oculto: false }),
    corpo: it => [campo('Descrição', it, 'titulo', { dica: 'Aparece no balão ao passar o mouse.' }), campoFoto('Arte', it, 'foto', 1080, () => it.titulo || 'post')]
  }), lista('clientes', { titulo: 'Clientes das redes sociais', rotulo: 'Novo cliente', nova: () => ({ titulo: '', oculto: false }), corpo: it => [campo('Nome', it, 'titulo')] })]],
  servicos: ['⭐ Serviços', 'Serviços, passos e diferenciais.', () => [
    lista('servicos', { titulo: 'O que a gente faz', rotulo: 'Novo serviço', nova: () => ({ titulo: '', texto: '', icone: ICONE, oculto: false }), corpo: tituloTexto }),
    lista('passos', { titulo: 'Como funciona', rotulo: 'Novo passo', nova: () => ({ titulo: '', texto: '', oculto: false }), corpo: tituloTexto }),
    lista('difs', { titulo: 'Por que a Remar', rotulo: 'Novo diferencial', nova: () => ({ titulo: '', texto: '', oculto: false }), corpo: tituloTexto })]],
  contato: ['💬 Contato e Google', 'O contato vale para todos os botões do site.', () => [
    h('div', { className: 'grupo' }, h('div', { className: 'corpo' },
      campo('WhatsApp com DDD', atual.contato, 'whats', { limpa: v => v.replace(/\D/g, ''), dica: 'Sem o 55.' }), campo('Instagram', atual.contato, 'insta', { limpa: v => v.trim().replace(/^@/, '') }))),
    h('div', { className: 'grupo' }, h('div', { className: 'corpo' },
      campo('Título no Google', atual.google, 'titulo'), campo('Descrição no Google', atual.google, 'descricao', { linhas: 2 }), campo('Texto ao compartilhar o link', atual.google, 'compartilhar', { linhas: 2 })))]],
  historico: ['🕘 Histórico', 'Cada publicação fica guardada e dá para voltar.', () => [historico()]]
};
function historico() {
  const ul = h('ul', { className: 'hist' }, h('li', {}, 'Carregando...'));
  if (demo()) { ul.replaceChildren(h('li', {}, 'O histórico aparece quando você entra com a chave.')); return ul; }
  gh(`/commits?sha=${RAMO}&path=index.html&per_page=20`).then(cs => ul.replaceChildren(...cs.map((c, i) => h('li', {},
    h('div', {}, c.commit.message.split('\n')[0], h('small', {}, new Date(c.commit.author.date).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }))),
    i > 0 && h('button', { type: 'button', className: 'btn', onclick: async () => {
      if (mudou() && !confirm('Isso troca as alterações que você ainda não publicou. Continuar?')) return;
      try { atual = ler(await gh('/contents/index.html?ref=' + c.sha, { cru: true })); alterou(); aviso('Versão carregada. Confira a prévia e clique em Publicar.'); } catch (e) { aviso(e.message, true); }
    } }, 'Voltar a esta')))), e => ul.replaceChildren(h('li', {}, e.message)));
  return ul;
}
function sair() {
  if (mudou() && !confirm('Sair sem publicar as alterações?')) return;
  localStorage.removeItem(GUARDA); sessionStorage.removeItem(GUARDA); atual = null; location.reload();
}
function montar() {
  quadro = h('iframe', { title: 'Prévia do site', sandbox: 'allow-scripts' });
  const peq = innerWidth < 700, pv = h('section', { className: 'previa' + (peq ? ' cel' : '') });
  const modo = (t, cel) => h('button', { type: 'button', className: 'btn' + (cel === peq ? ' ativo' : ''), onclick: e => { pv.classList.toggle('cel', cel); pv.querySelectorAll('button').forEach(b => b.classList.toggle('ativo', b === e.currentTarget)); } }, t);
  const palco = h('section', { className: 'palco' }, quadro);
  const medir = new ResizeObserver(() => { // computador: página de 1280px encolhida para caber
    if (!palco.clientWidth) return; // escondida
    const k = pv.classList.contains('cel') ? 1 : Math.min(1, palco.clientWidth / 1280);
    quadro.style.transform = k < 1 ? `scale(${k})` : ''; quadro.style.height = palco.clientHeight / k + 'px';
  });
  medir.observe(palco); medir.observe(quadro);
  pv.append(h('div', {}, h('span', {}, 'Prévia'), modo('Computador', false), modo('Celular', true)), palco);
  raiz.replaceChildren(h('div', { className: 'app' },
    h('header', { className: 'topo' }, h('img', { src: '../img/logo-remar-digital-branca.png', alt: 'Remar Digital' }), h('span', { className: 'estado' }),
      h('button', { type: 'button', className: 'btn ver-previa', onclick: () => { if ($('.app').classList.toggle('ver')) previa(); } }, 'Prévia'),
      h('button', { type: 'button', className: 'btn', id: 'descartar', onclick: () => { if (confirm('Descartar tudo o que não foi publicado?')) { atual = copia(original); desenhar(); } } }, 'Descartar'),
      h('button', { type: 'button', className: 'btn btn-am', id: 'publicar', onclick: publicar }, 'Publicar')),
    h('nav', { className: 'menu' }, Object.entries(TELAS).map(([k, t]) => h('button', { type: 'button', id: 'm-' + k, onclick: () => { tela = k; $('.app').classList.remove('ver'); desenhar(); } }, t[0])),
      h('a', { className: 'fim', href: '../', target: '_blank' }, '↗ Ver site'),
      h('button', { type: 'button', onclick: sair }, '⎋ Sair')),
    h('main', { className: 'tela' }), pv));
}
function desenhar() {
  if (!$('.app')) montar();
  const [nome, sub, fn] = TELAS[tela];
  for (const k in TELAS) $('#m-' + k).classList.toggle('ativo', k === tela);
  $('.tela').replaceChildren(h('h1', {}, nome), h('p', { className: 'sub' }, sub), demo() ? h('p', { className: 'nota' }, 'Demonstração: mexa à vontade, nada é publicado.') : '', ...fn());
  $('.tela').scrollTop = 0;
  estado(); previa();
}

/* ---------- entrada ---------- */
function login(msg = '') {
  const url = 'https://github.com/settings/personal-access-tokens/new?name=Painel%20Remar&description=Painel%20do%20site%20remardigital.com&target_name=RennanMarcel&expires_in=365&contents=write';
  const cx = h('input', { type: 'password', autocomplete: 'off', placeholder: 'github_pat_...' }), lembrar = h('input', { type: 'checkbox' });
  const erro = h('p', { className: 'erro', role: 'alert' }, msg), bt = h('button', { className: 'btn btn-am' }, 'Entrar');
  const entrar = async e => {
    e.preventDefault(); chave = cx.value.trim();
    if (!chave) { erro.textContent = 'Cole a chave de acesso.'; return; }
    bt.disabled = true; erro.textContent = '';
    try {
      await gh('/git/blobs', { metodo: 'POST', corpo: { content: 'teste de acesso do painel', encoding: 'utf-8' } }); // confirma que a chave pode gravar
      await carregar();
      (lembrar.checked ? localStorage : sessionStorage).setItem(GUARDA, chave);
      desenhar();
    } catch (x) { chave = ''; erro.textContent = x.message; bt.disabled = false; }
  };
  const verDemo = async () => { chave = ''; try { await carregar(); desenhar(); } catch (x) { erro.textContent = x.message; } };
  raiz.replaceChildren(h('div', { className: 'login' }, h('form', { onsubmit: entrar },
    h('img', { src: '../img/logo-remar-digital-branca.png', alt: 'Remar Digital' }), h('h1', {}, 'Painel do site'),
    h('label', { className: 'campo' }, 'Chave de acesso', cx), h('label', { className: 'lembrar' }, lembrar, 'Lembrar neste computador'), erro, bt,
    h('button', { type: 'button', className: 'btn', onclick: verDemo }, 'Ver demonstração'),
    h('details', {}, h('summary', {}, 'Como criar a chave (só na primeira vez)'), h('ol', {},
      h('li', {}, h('a', { href: url, target: '_blank', rel: 'noopener' }, 'Abra esta página do GitHub'), ' e entre na sua conta.'),
      h('li', {}, 'Em ', h('b', {}, 'Repository access'), ', marque ', h('b', {}, 'Only select repositories'), ' e escolha ', h('b', {}, 'remardigital'), '.'),
      h('li', {}, 'Em ', h('b', {}, 'Permissions'), ', confira se ', h('b', {}, 'Contents'), ' está como ', h('b', {}, 'Read and write'), '.'),
      h('li', {}, 'Clique em ', h('b', {}, 'Generate token'), ', copie e cole aqui. Não mande a chave para ninguém.'))))));
}
addEventListener('beforeunload', e => { if (mudou()) e.preventDefault(); });
addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === 's' && $('.app')) { e.preventDefault(); if (mudou()) publicar(); } });
(async () => {
  chave = localStorage.getItem(GUARDA) || sessionStorage.getItem(GUARDA) || '';
  if (!chave) return login();
  try { await carregar(); desenhar(); } catch (e) {
    if (e.status === 401) { localStorage.removeItem(GUARDA); sessionStorage.removeItem(GUARDA); }
    chave = ''; login(e.message);
  }
})();
})();
