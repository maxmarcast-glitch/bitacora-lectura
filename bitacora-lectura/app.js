const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ESTADOS = {porleer:'Por leer', leyendo:'Leyendo', leido:'Leído', abandonado:'Abandonado'};
const VISTAS = ['biblioteca','frases','resumen'];
const S = {books:[], goal:0, view:'biblioteca', filter:'todos', q:'', sort:'recientes', qf:'', loaded:false, open:null, editId:null, azar:null};

/* ---------- utilidades ---------- */
const hoy = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0'); };
const fecha = s => { if (!s) return ''; const [y,m,d] = s.split('-'); return d + '/' + m + '/' + y; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2,8);
const num = sel => { const v = parseInt($(sel).value, 10); return Number.isFinite(v) && v > 0 ? v : 0; };
const libro = id => S.books.find(b => b.id === id);
const norm = (id, d) => ({titulo:'', autor:'', estado:'porleer', genero:'', formato:'', paginas:0, paginaActual:0, inicio:'', fin:'', motivo:'', puntaje:0, notas:'', creado:0, actualizado:0, ...d, frases: Array.isArray(d.frases) ? d.frases : [], id});
const pct = b => b.paginas ? Math.min(100, Math.round(b.paginaActual / b.paginas * 100)) : 0;
function lomo(b, big) {
  let h = 0; for (const c of (b.titulo + b.autor)) h = (h * 31 + c.charCodeAt(0)) % 360;
  const ini = b.titulo.trim().split(/\s+/).filter(w => w.length > 2).slice(0,2).map(w => w[0].toUpperCase()).join('') || (b.titulo.trim()[0] || '?').toUpperCase();
  return `<span class="spine${big ? ' big' : ''}" style="background:hsl(${h} 42% 36%)" aria-hidden="true">${esc(ini)}</span>`;
}
const estrellas = n => n ? `<span class="stars" aria-label="${n} de 5 estrellas">${'★'.repeat(n)}${'☆'.repeat(5-n)}</span>` : '';

let toastT;
function toast(msg, accion, fn) {
  $('#toast-msg').textContent = msg;
  const a = $('#toast-act');
  a.hidden = !accion; a.textContent = accion || '';
  a.onclick = accion ? () => { $('#toast').hidden = true; fn(); } : null;
  $('#toast').hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => { $('#toast').hidden = true; }, accion ? 7000 : 3500);
}

/* ---------- guardado (localStorage: queda solo en este navegador) ---------- */
const CLAVE = 'bitacora-lectura-v1';
function persistir() {
  try {
    const libros = S.books.map(({id, ...resto}) => ({id, ...resto}));
    localStorage.setItem(CLAVE, JSON.stringify({libros, meta: S.goal}));
    aviso('');
  } catch {
    aviso('No se pudo guardar en este navegador. Revisá que no estés en modo incógnito o sin espacio.');
  }
}
function cargar() {
  try {
    const d = JSON.parse(localStorage.getItem(CLAVE) || '{}');
    S.books = Array.isArray(d.libros) ? d.libros.map(b => norm(b.id || uid(), b)) : [];
    S.goal = Number(d.meta) || 0;
  } catch { S.books = []; S.goal = 0; }
}
function guardar(b) {
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  const i = S.books.findIndex(x => x.id === b.id);
  if (i >= 0) S.books[i] = b; else S.books.push(b);
  persistir(); render();
}
function borrar(id) {
  S.books = S.books.filter(b => b.id !== id);
  persistir(); render();
}
function cambiar(id, cambios) {
  const b = libro(id); if (!b) return;
  guardar({...b, ...cambios, actualizado: Date.now()});
}

/* ---------- render ---------- */
function render() {
  VISTAS.forEach(v => { $('#v-' + v).hidden = v !== S.view; });
  document.querySelectorAll('nav.tabs a').forEach(a => { if (a.dataset.view === S.view) a.setAttribute('aria-current','page'); else a.removeAttribute('aria-current'); });
  const fab = $('#fab');
  fab.hidden = S.view === 'resumen' || (S.view === 'frases' && !S.books.length);
  fab.textContent = S.view === 'frases' ? '+ Agregar frase' : '+ Agregar libro';
  if (S.view === 'biblioteca') renderBiblioteca();
  if (S.view === 'frases') renderFrases();
  if (S.view === 'resumen') renderResumen();
  if (S.open && $('#dlg-libro').open) {
    const a = document.activeElement;
    const escribiendo = a && $('#detalle').contains(a) && (a.tagName === 'TEXTAREA' || a.tagName === 'INPUT');
    if (!escribiendo) renderDetalle();
  }
}

function renderBiblioteca() {
  const cuenta = e => S.books.filter(b => b.estado === e).length;
  const chips = [['todos','Todos',S.books.length],['leyendo','Leyendo',cuenta('leyendo')],['porleer','Por leer',cuenta('porleer')],['leido','Leídos',cuenta('leido')],['abandonado','Abandonados',cuenta('abandonado')]];
  $('#chips').innerHTML = chips.map(([k,t,n]) => `<button class="chip" type="button" data-filter="${k}" aria-pressed="${S.filter === k}">${t}<b>${n}</b></button>`).join('');
  const cont = $('#lista-libros');
  if (!S.loaded) { cont.innerHTML = `<div class="empty"><p>Cargando tu biblioteca…</p></div>`; return; }
  if (!S.books.length) {
    cont.innerHTML = `<div class="empty"><h2>Tu biblioteca está vacía</h2><p>Sumá el libro que estás leyendo o alguno que tengas pendiente. Después vas a poder registrar tu avance, puntuarlo y guardar sus frases.</p><button class="btn" type="button" data-act="nuevo">Agregar mi primer libro</button></div>`;
    return;
  }
  const q = S.q.trim().toLowerCase();
  let l = S.books.filter(b => (S.filter === 'todos' || b.estado === S.filter) && (!q || (b.titulo + ' ' + b.autor + ' ' + b.genero).toLowerCase().includes(q)));
  const cmp = {
    recientes: (a,b) => b.actualizado - a.actualizado,
    titulo: (a,b) => a.titulo.localeCompare(b.titulo, 'es'),
    autor: (a,b) => a.autor.localeCompare(b.autor, 'es') || a.titulo.localeCompare(b.titulo, 'es'),
    puntaje: (a,b) => b.puntaje - a.puntaje || b.actualizado - a.actualizado
  }[S.sort];
  l.sort(cmp);
  if (!l.length) { cont.innerHTML = `<div class="empty"><h2>Ningún libro coincide</h2><p>Probá con otra búsqueda o cambiá el filtro de estado.</p><button class="btn tonal" type="button" data-act="limpiar">Ver todos los libros</button></div>`; return; }
  cont.innerHTML = `<div class="list">${l.map(b => `
    <button class="book" type="button" data-open="${esc(b.id)}">
      ${lomo(b)}
      <span class="book-body">
        <span class="book-title">${esc(b.titulo)}</span>
        <span class="book-author">${esc(b.autor || 'Autor sin indicar')}</span>
        ${b.estado === 'leyendo' && b.paginas ? `<span class="bar" aria-hidden="true"><i style="width:${pct(b)}%"></i></span>` : ''}
        <span class="meta">
          <span class="pill ${b.estado}">${ESTADOS[b.estado] || 'Por leer'}</span>
          ${b.estado === 'leyendo' && b.paginas ? `<span>pág. ${b.paginaActual} de ${b.paginas} · ${pct(b)}%</span>` : ''}
          ${b.estado === 'leido' ? estrellas(b.puntaje) : ''}
          ${b.frases.length ? `<span>${b.frases.length} ${b.frases.length === 1 ? 'frase' : 'frases'}</span>` : ''}
        </span>
      </span>
    </button>`).join('')}</div>`;
}

function todasLasFrases() {
  const out = [];
  S.books.forEach(b => b.frases.forEach(f => out.push({...f, libroId: b.id, titulo: b.titulo, autor: b.autor})));
  return out.sort((a,b) => (b.creada || 0) - (a.creada || 0));
}
const citaHTML = (f, extra = '') => `
  <blockquote>${esc(f.texto)}</blockquote>
  ${f.nota ? `<div class="nota">${esc(f.nota)}</div>` : ''}
  <footer><span><b>${esc(f.autor || 'Autor sin indicar')}</b>, ${esc(f.titulo)}${f.pagina ? ` · pág. ${f.pagina}` : ''}</span>
  <span class="inline">${extra}<button class="mini" type="button" data-copy="${esc(f.libroId)}|${esc(f.id)}">Copiar</button></span></footer>`;

function renderFrases() {
  const all = todasLasFrases(), cont = $('#lista-frases'), az = $('#frase-azar');
  if (!S.loaded) { az.innerHTML = ''; cont.innerHTML = `<div class="empty"><p>Cargando tus frases…</p></div>`; return; }
  if (!all.length) {
    az.innerHTML = '';
    cont.innerHTML = S.books.length
      ? `<div class="empty"><h2>Todavía no guardaste frases</h2><p>Cuando algo que leas te quede dando vueltas, anotalo acá con su página y lo vas a tener siempre a mano.</p><button class="btn" type="button" data-act="nueva-frase">Agregar una frase</button></div>`
      : `<div class="empty"><h2>Primero sumá un libro</h2><p>Las frases se guardan dentro de cada libro, así quedan con su autor.</p><button class="btn" type="button" data-act="nuevo">Agregar un libro</button></div>`;
    return;
  }
  let pick = all.find(f => f.id === S.azar);
  if (!pick) { pick = all[Math.floor(Math.random() * all.length)]; S.azar = pick.id; }
  az.innerHTML = `<article class="quote azar"><span class="eyebrow">Una de tus frases</span>${citaHTML(pick, all.length > 1 ? `<button class="mini" type="button" data-act="otra">Mostrar otra</button>` : '')}</article>`;
  const q = S.qf.trim().toLowerCase();
  const l = all.filter(f => !q || (f.texto + ' ' + f.titulo + ' ' + f.autor + ' ' + (f.nota || '')).toLowerCase().includes(q));
  cont.innerHTML = l.length
    ? `<div class="qlist">${l.map(f => `<article class="quote">${citaHTML(f, `<button class="mini" type="button" data-open="${esc(f.libroId)}">Ver libro</button>`)}</article>`).join('')}</div>`
    : `<div class="empty"><h2>Ninguna frase coincide</h2><p>Probá con otra palabra, el título o el autor.</p></div>`;
}

function renderResumen() {
  const cont = $('#resumen');
  if (!S.loaded) { cont.innerHTML = `<div class="empty"><p>Cargando tu resumen…</p></div>`; return; }
  const anio = new Date().getFullYear();
  const leidos = S.books.filter(b => b.estado === 'leido');
  const delAnio = leidos.filter(b => (b.fin || '').startsWith(String(anio)));
  const paginas = S.books.reduce((t,b) => t + (b.estado === 'leido' ? (b.paginas || 0) : (b.paginaActual || 0)), 0);
  const frases = S.books.reduce((t,b) => t + b.frases.length, 0);
  const punt = leidos.filter(b => b.puntaje);
  const prom = punt.length ? (punt.reduce((t,b) => t + b.puntaje, 0) / punt.length).toFixed(1).replace('.', ',') : '';
  const meses = Array(12).fill(0);
  delAnio.forEach(b => { meses[parseInt(b.fin.slice(5,7), 10) - 1]++; });
  const maxM = Math.max(1, ...meses);
  const gen = {};
  leidos.forEach(b => { if (b.genero) gen[b.genero] = (gen[b.genero] || 0) + 1; });
  const tops = Object.entries(gen).sort((a,b) => b[1] - a[1]).slice(0,5);
  const maxG = tops.length ? tops[0][1] : 1;
  const g = S.goal, gp = g ? Math.min(100, Math.round(delAnio.length / g * 100)) : 0;
  cont.innerHTML = `
    <div class="tiles">
      <div class="tile"><strong>${delAnio.length}</strong><span>${delAnio.length === 1 ? 'libro leído' : 'libros leídos'} en ${anio}</span></div>
      <div class="tile"><strong>${paginas.toLocaleString('es-AR')}</strong><span>páginas leídas en total</span></div>
      <div class="tile"><strong>${S.books.filter(b => b.estado === 'leyendo').length}</strong><span>leyendo ahora</span></div>
      <div class="tile"><strong>${frases}</strong><span>${frases === 1 ? 'frase guardada' : 'frases guardadas'}</span></div>
    </div>
    <div class="panel">
      <h2>Meta de ${anio}</h2>
      ${g ? `<div class="bar" style="height:10px" role="img" aria-label="${delAnio.length} de ${g} libros"><i style="width:${gp}%"></i></div>
        <p class="small" style="margin:8px 0 0">${delAnio.length >= g ? `Cumpliste tu meta: ${delAnio.length} de ${g} libros.` : `Llevás ${delAnio.length} de ${g} libros. Te faltan ${g - delAnio.length}.`}</p>`
        : `<p class="small" style="margin:0">Ponete una cantidad de libros para este año y seguí acá cómo venís.</p>`}
      <form class="goal-row" id="form-meta">
        <label>Libros por año <input class="field" id="meta" type="number" min="0" max="999" inputmode="numeric" value="${g || ''}"></label>
        <button class="btn tonal" type="submit">Guardar meta</button>
      </form>
    </div>
    <div class="panel">
      <h2>Libros terminados por mes en ${anio}</h2>
      <div class="months">${meses.map((n,i) => `<div><span>${n || ''}</span><i class="${n ? '' : 'zero'}" style="height:${n ? Math.round(n / maxM * 80) : 3}px"></i><span>${'EFMAMJJASOND'[i]}</span></div>`).join('')}</div>
      <p class="small" style="margin:10px 0 0">Cuenta los libros marcados como leídos según su fecha de fin.${prom ? ` Tu puntaje promedio es ${prom} sobre 5.` : ''}</p>
    </div>
    ${tops.length ? `<div class="panel"><h2>Géneros que más leíste</h2>${tops.map(([n,c]) => `<div class="genre"><span>${esc(n)}</span><span class="bar"><i style="width:${Math.round(c / maxG * 100)}%;background:var(--primary)"></i></span><span>${c}</span></div>`).join('')}</div>` : ''}
    <div class="panel">
      <h2>Copia de seguridad</h2>
      <p class="small" style="margin:0 0 12px">Tus libros se guardan solo en este navegador. Descargá una copia cada tanto, o usala para pasar tus datos a otro dispositivo.</p>
      <div class="actions" style="justify-content:flex-start">
        <button class="btn tonal" type="button" data-act="exportar">Descargar copia</button>
        <button class="btn text" type="button" data-act="importar">Restaurar desde una copia</button>
      </div>
    </div>`;
}

function renderDetalle() {
  const b = libro(S.open);
  if (!b) { $('#dlg-libro').close(); S.open = null; return; }
  const datos = [b.genero, b.formato, b.paginas ? b.paginas + ' páginas' : ''].filter(Boolean).join(' · ');
  let bloque = '';
  if (b.estado === 'porleer') bloque = `<div class="actions" style="justify-content:flex-start"><button class="btn" type="button" data-act="empezar">Empezar a leer</button></div>`;
  if (b.estado === 'leyendo') bloque = `
    ${b.paginas ? `<div class="bar" style="height:10px" aria-hidden="true"><i style="width:${pct(b)}%"></i></div>` : ''}
    <form class="inline" id="form-pagina">
      <label style="display:contents"><span>Voy por la página</span>
      <input class="field" id="d-pagina" type="number" min="0" ${b.paginas ? `max="${b.paginas}"` : ''} inputmode="numeric" value="${b.paginaActual || ''}"></label>
      ${b.paginas ? `<span class="small">de ${b.paginas} (${pct(b)}%)</span>` : ''}
      <button class="btn tonal" type="submit">Guardar avance</button>
    </form>
    <div class="actions" style="justify-content:flex-start"><button class="btn" type="button" data-act="terminar">Lo terminé</button></div>`;
  if (b.estado === 'leido' || b.estado === 'abandonado') bloque = `
    <div><span class="small">Tu puntaje</span><div role="group" aria-label="Puntaje">${[1,2,3,4,5].map(n => `<button class="starbtn${n <= b.puntaje ? ' on' : ''}" type="button" data-star="${n}" aria-label="${n} ${n === 1 ? 'estrella' : 'estrellas'}" aria-pressed="${n === b.puntaje}">★</button>`).join('')}</div></div>`;
  const fechas = [b.inicio ? 'Empezado el ' + fecha(b.inicio) : '', b.estado === 'leido' && b.fin ? 'terminado el ' + fecha(b.fin) : ''].filter(Boolean).join(', ');
  $('#detalle').innerHTML = `
    <div class="head">${lomo(b, true)}
      <div><h2 id="dl-titulo">${esc(b.titulo)}</h2>
        <span class="book-author">${esc(b.autor || 'Autor sin indicar')}</span>
        <span><span class="pill ${b.estado}">${ESTADOS[b.estado]}</span></span>
        ${datos ? `<span class="small">${esc(datos)}</span>` : ''}
        ${fechas ? `<span class="small">${fechas}</span>` : ''}
      </div>
    </div>
    ${b.motivo ? `<p class="small" style="margin:0"><b>Por qué lo elegí:</b> ${esc(b.motivo)}</p>` : ''}
    ${bloque}
    <form id="form-notas" style="display:grid;gap:8px">
      <label>Notas y opinión<textarea class="field" id="d-notas" rows="3" maxlength="4000" placeholder="Qué te dejó, qué te gustó, qué no">${esc(b.notas)}</textarea></label>
      <div class="actions"><button class="btn tonal" type="submit">Guardar notas</button></div>
    </form>
    <h3>Frases de este libro (${b.frases.length})</h3>
    ${b.frases.map(f => `<div class="dq"><p>${esc(f.texto)}${f.pagina || f.nota ? `<br><small>${f.pagina ? 'pág. ' + f.pagina : ''}${f.pagina && f.nota ? ' · ' : ''}${esc(f.nota || '')}</small>` : ''}</p><button class="x" type="button" data-delq="${esc(f.id)}" aria-label="Eliminar frase">✕</button></div>`).join('')}
    <form id="form-dq" style="display:grid;gap:8px">
      <label>Nueva frase<textarea class="field" id="dq-texto" rows="2" maxlength="2000"></textarea></label>
      <div class="inline"><label style="display:contents"><span class="small">Página</span><input class="field" id="dq-pagina" type="number" min="0" inputmode="numeric"></label>
      <button class="btn tonal" type="submit">Agregar frase</button></div>
    </form>
    <div class="actions">
      <button class="btn danger" type="button" data-act="eliminar">Eliminar libro</button>
      <span class="spacer"></span>
      <button class="btn text" type="button" data-act="editar">Editar datos</button>
      <button class="btn" type="button" data-act="cerrar">Listo</button>
    </div>`;
}

/* ---------- formularios ---------- */
function camposSegunEstado() {
  const e = $('#f-estado').value;
  $('#w-actual').hidden = !(e === 'leyendo' || e === 'abandonado');
  $('#w-inicio').hidden = e === 'porleer';
  $('#w-fin').hidden = e !== 'leido';
}
function abrirForm(id) {
  const b = id ? libro(id) : null;
  S.editId = b ? b.id : null;
  $('#form-titulo').textContent = b ? 'Editar libro' : 'Agregar libro';
  $('#f-guardar').textContent = b ? 'Guardar cambios' : 'Guardar libro';
  $('#f-titulo').value = b ? b.titulo : '';
  $('#f-autor').value = b ? b.autor : '';
  $('#f-estado').value = b ? b.estado : (S.filter !== 'todos' ? S.filter : 'porleer');
  $('#f-formato').value = b ? b.formato : '';
  $('#f-genero').value = b ? b.genero : '';
  $('#f-paginas').value = b && b.paginas ? b.paginas : '';
  $('#f-actual').value = b && b.paginaActual ? b.paginaActual : '';
  $('#f-inicio').value = b ? b.inicio : '';
  $('#f-fin').value = b ? b.fin : '';
  $('#f-motivo').value = b ? b.motivo : '';
  $('#e-titulo').hidden = true; $('#e-actual').hidden = true;
  $('#generos').innerHTML = [...new Set(['Novela','Cuento','Ensayo','Filosofía','Fantasía','Ciencia ficción','Poesía','Historia','Manga','Técnico', ...S.books.map(x => x.genero).filter(Boolean)])].map(g => `<option value="${esc(g)}">`).join('');
  camposSegunEstado();
  if ($('#dlg-libro').open) $('#dlg-libro').close();
  $('#dlg-form').showModal();
  $('#f-titulo').focus();
}
function enviarForm(e) {
  e.preventDefault();
  const titulo = $('#f-titulo').value.trim();
  $('#e-titulo').hidden = !!titulo;
  if (!titulo) { $('#f-titulo').focus(); return; }
  const estado = $('#f-estado').value, paginas = num('#f-paginas');
  let actual = (estado === 'leyendo' || estado === 'abandonado') ? num('#f-actual') : 0;
  const pasa = paginas && actual > paginas;
  $('#e-actual').hidden = !pasa;
  if (pasa) { $('#f-actual').focus(); return; }
  const prev = S.editId ? libro(S.editId) : null;
  let inicio = estado === 'porleer' ? '' : $('#f-inicio').value;
  let fin = estado === 'leido' ? $('#f-fin').value : '';
  if (estado === 'leyendo' && !inicio) inicio = hoy();
  if (estado === 'leido') { if (!fin) fin = hoy(); actual = paginas; }
  const b = {...(prev || norm(uid(), {creado: Date.now()})),
    titulo, autor: $('#f-autor').value.trim(), estado, formato: $('#f-formato').value, genero: $('#f-genero').value.trim(),
    paginas, paginaActual: actual, inicio, fin, motivo: $('#f-motivo').value.trim(), actualizado: Date.now()};
  $('#dlg-form').close();
  guardar(b);
  toast(prev ? 'Se guardaron los cambios.' : `Se agregó «${titulo}».`);
  if (prev) { S.open = prev.id; setTimeout(() => { if (libro(S.open)) { renderDetalle(); $('#dlg-libro').showModal(); } }, 0); }
}
function abrirFrase() {
  const l = [...S.books].sort((a,b) => (b.estado === 'leyendo') - (a.estado === 'leyendo') || b.actualizado - a.actualizado);
  $('#q-libro').innerHTML = l.map(b => `<option value="${esc(b.id)}">${esc(b.titulo)}${b.autor ? ' — ' + esc(b.autor) : ''}</option>`).join('');
  $('#q-texto').value = ''; $('#q-pagina').value = ''; $('#q-nota').value = ''; $('#e-frase').hidden = true;
  $('#dlg-frase').showModal(); $('#q-texto').focus();
}
function sumarFrase(id, texto, pagina, nota) {
  const b = libro(id); if (!b) return;
  cambiar(id, {frases: [...b.frases, {id: uid(), texto, pagina, nota, creada: Date.now()}]});
  toast('Se guardó la frase.');
}
function abrirDetalle(id) { S.open = id; renderDetalle(); if (!$('#dlg-libro').open) $('#dlg-libro').showModal(); }

/* ---------- eventos ---------- */
document.addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.id === 'fab') { S.view === 'frases' ? abrirFrase() : abrirForm(); return; }
  if (t.dataset.filter) { S.filter = t.dataset.filter; renderBiblioteca(); return; }
  if (t.dataset.open) { abrirDetalle(t.dataset.open); return; }
  if (t.dataset.copy) {
    const [bid, fid] = t.dataset.copy.split('|'); const b = libro(bid); const f = b && b.frases.find(x => x.id === fid);
    if (!f) return;
    const txt = `«${f.texto}» — ${b.autor ? b.autor + ', ' : ''}${b.titulo}`;
    try { navigator.clipboard.writeText(txt).then(() => toast('Frase copiada.'), () => toast('No se pudo copiar. Seleccioná el texto y copialo a mano.')); }
    catch { toast('No se pudo copiar. Seleccioná el texto y copialo a mano.'); }
    return;
  }
  if (t.dataset.star) { const b = libro(S.open); if (b) cambiar(b.id, {puntaje: b.puntaje === +t.dataset.star ? 0 : +t.dataset.star}); return; }
  if (t.dataset.delq) {
    const b = libro(S.open); if (!b) return; const antes = b.frases;
    cambiar(b.id, {frases: antes.filter(f => f.id !== t.dataset.delq)});
    toast('Se eliminó la frase.', 'Deshacer', () => cambiar(b.id, {frases: antes}));
    return;
  }
  const act = t.dataset.act; if (!act) return;
  if (act === 'cerrar') { t.closest('dialog').close(); if (t.closest('#dlg-libro')) S.open = null; }
  if (act === 'exportar') {
    const datos = JSON.stringify({libros: S.books, meta: S.goal}, null, 2);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([datos], {type: 'application/json'}));
    a.download = 'bitacora-lectura-' + hoy() + '.json';
    a.click(); URL.revokeObjectURL(a.href);
    toast('Se descargó la copia.');
  }
  if (act === 'importar') $('#archivo').click();
  if (act === 'nuevo') abrirForm();
  if (act === 'nueva-frase') abrirFrase();
  if (act === 'limpiar') { S.filter = 'todos'; S.q = ''; $('#buscar-libro').value = ''; renderBiblioteca(); }
  if (act === 'otra') { const all = todasLasFrases().filter(f => f.id !== S.azar); if (all.length) { S.azar = all[Math.floor(Math.random() * all.length)].id; renderFrases(); } }
  if (act === 'editar') abrirForm(S.open);
  if (act === 'empezar') { cambiar(S.open, {estado: 'leyendo', inicio: libro(S.open).inicio || hoy()}); toast('Buena lectura.'); }
  if (act === 'terminar') { const b = libro(S.open); cambiar(b.id, {estado: 'leido', fin: hoy(), paginaActual: b.paginas || b.paginaActual}); toast('Libro terminado. Ponele un puntaje.'); }
  if (act === 'eliminar') {
    const b = libro(S.open); if (!b) return;
    $('#dlg-libro').close(); S.open = null; borrar(b.id);
    toast(`Se eliminó «${b.titulo}» con sus frases.`, 'Deshacer', () => guardar(b));
  }
});
document.addEventListener('submit', e => {
  const f = e.target;
  if (f.id === 'form-libro') return enviarForm(e);
  e.preventDefault();
  if (f.id === 'form-frase') {
    const texto = $('#q-texto').value.trim();
    $('#e-frase').hidden = !!texto; if (!texto) { $('#q-texto').focus(); return; }
    const id = $('#q-libro').value;
    $('#dlg-frase').close(); sumarFrase(id, texto, num('#q-pagina'), $('#q-nota').value.trim());
  }
  if (f.id === 'form-dq') { const texto = $('#dq-texto').value.trim(); if (!texto) { $('#dq-texto').focus(); return; } sumarFrase(S.open, texto, num('#dq-pagina'), ''); }
  if (f.id === 'form-notas') { cambiar(S.open, {notas: $('#d-notas').value.trim()}); toast('Se guardaron tus notas.'); }
  if (f.id === 'form-pagina') {
    const b = libro(S.open); let p = num('#d-pagina'); if (b.paginas && p > b.paginas) p = b.paginas;
    cambiar(b.id, {paginaActual: p}); toast(b.paginas && p === b.paginas ? 'Llegaste a la última página. Tocá «Lo terminé» para cerrarlo.' : 'Avance guardado.');
  }
  if (f.id === 'form-meta') {
    const g = num('#meta'); S.goal = g; document.activeElement.blur();
    persistir(); renderResumen();
    toast(g ? 'Meta guardada.' : 'Se quitó la meta.');
  }
});
$('#buscar-libro').addEventListener('input', e => { S.q = e.target.value; renderBiblioteca(); });
$('#buscar-frase').addEventListener('input', e => { S.qf = e.target.value; renderFrases(); });
$('#orden').addEventListener('change', e => { S.sort = e.target.value; renderBiblioteca(); });
$('#f-estado').addEventListener('change', camposSegunEstado);
$('#dlg-libro').addEventListener('close', () => { S.open = null; });
function ruta() { const h = location.hash.slice(1); S.view = VISTAS.includes(h) ? h : 'biblioteca'; render(); window.scrollTo(0, 0); }
window.addEventListener('hashchange', ruta);

/* ---------- copia de seguridad ---------- */
$('#archivo').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    if (!Array.isArray(d.libros)) throw new Error('formato');
    const antes = {books: S.books, goal: S.goal};
    S.books = d.libros.map(b => norm(b.id || uid(), b));
    S.goal = Number(d.meta) || 0;
    persistir(); render();
    toast(`Se restauraron ${S.books.length} libros.`, 'Deshacer', () => { S.books = antes.books; S.goal = antes.goal; persistir(); render(); });
  } catch {
    toast('Ese archivo no es una copia de Bitácora de lectura. Elegí el .json que descargaste desde acá.');
  }
});

/* ---------- arranque ---------- */
function aviso(t) { const b = $('#banner'); b.hidden = !t; b.textContent = t || ''; }
cargar();
S.loaded = true;
ruta();
