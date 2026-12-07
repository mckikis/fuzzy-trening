// logika stranky: nacitanie modelu, posuvniky, scenare, vykreslenie vysledku a grafu
// samotny fuzzy vypocet je v subore fuzzy.js

const FARBY = { 'regenerácia': '#6594cb', 'ľahký': '#d086cb', 'bežný': '#8bd395', 'náročný': '#e7c885' };
const TMAVA = '#5f6b7a';
const POCIT_DNES = 6;   // pocit sa z hodiniek neda zistit, predvolena hodnota ako v notebooku
const $ = (id) => document.getElementById(id);

let data = null;        // obsah model.json
let model = null;       // instancia FuzzyModel
let casovac = null;

// pomocne formatovanie cisel a datumov po slovensky
const fmt = (x, d = 1) => Number(x).toLocaleString('sk-SK', { minimumFractionDigits: d, maximumFractionDigits: d });
const znam = (x, d = 1) => (x > 0 ? '+' : '') + fmt(x, d);
const datum = (s) => new Date(s).toLocaleDateString('sk-SK');
const medzi = (x, a, b) => Math.min(Math.max(x, a), b);

// ------------------------------------------------------------------ scenare
// hrv pre scenar sa dopocita tak, aby 3 dnovy priemer mal pozadovanu odchylku od priemeru
function hrvPreOdchylku(percent) {
  const d = data.dnes;
  const n = d.hrv_predosle.length + 1;
  const suma = d.hrv_predosle.reduce((a, b) => a + b, 0);
  return Math.round(medzi(n * d.hrv_priemer * (1 + percent / 100) - suma, 10, 140));
}

const SCENARE = {
  dnes: {
    popis: () => `Hodnoty z hodiniek za posledný deň v dátach (${datum(data.datum)}), pocit je predvolený na ${POCIT_DNES}/10.`,
    hodnoty: () => ({ tep: data.dnes.pokojovy_tep, hrv: data.dnes.hrv, pocit: POCIT_DNES, acwr: data.dnes.acwr }),
  },
  zla_noc: {
    popis: () => 'Zlá noc: pokojový tep o 8 bpm vyšší ako zvyčajne, HRV o 30 % nižšia a pocit 2/10.',
    hodnoty: () => ({ tep: Math.round(data.dnes.tep_priemer + 8), hrv: hrvPreOdchylku(-30), pocit: 2, acwr: data.dnes.acwr }),
  },
  regeneracia: {
    popis: () => 'Ideálna regenerácia: tep o 4 bpm nižší, HRV o 25 % vyššia, pocit 9/10 a záťaž v optimálnom pásme.',
    hodnoty: () => ({ tep: Math.round(data.dnes.tep_priemer - 4), hrv: hrvPreOdchylku(25), pocit: 9, acwr: 1.0 }),
  },
  narast: {
    popis: () => 'Náhly nárast záťaže: tep a HRV takmer v norme, pocit 7/10, ale za posledný týždeň 1,7-násobok bežnej záťaže.',
    hodnoty: () => ({ tep: Math.round(data.dnes.tep_priemer + 1), hrv: hrvPreOdchylku(-5), pocit: 7, acwr: 1.7 }),
  },
};

// nastavi posuvniky podla scenara a oznaci aktivne tlacidlo
function nastavScenar(kluc) {
  const h = SCENARE[kluc].hodnoty();
  $('tep').value = h.tep;
  $('hrv').value = h.hrv;
  $('pocit').value = h.pocit;
  $('acwr').value = h.acwr;
  document.querySelectorAll('.scenar').forEach((b) => b.classList.toggle('aktivny', b.dataset.scenar === kluc));
  $('scenar-popis').textContent = SCENARE[kluc].popis();
  prepocitaj();
}

// ------------------------------------------------------------------ vypocet
function popisPocitu(p) {
  const s = data.pocit_skala.find((s) => s.od <= p && p <= s.do);
  return s ? s.text : '';
}

function zonaAcwr(a) {
  if (a < 0.8) return 'Trénuješ menej ako zvyčajne';
  if (a <= 1.3) return 'Optimálne pásmo';
  if (a <= 1.5) return 'Mierne zvýšená záťaž';
  return 'Náhly nárast záťaže, riziko preťaženia';
}

// pri pohybe posuvnika sa hned prepisu hodnoty, vypocet sa spusti s malym oneskorenim
function prepocitaj() {
  $('tep-h').textContent = $('tep').value;
  $('hrv-h').textContent = $('hrv').value;
  $('pocit-h').textContent = $('pocit').value;
  $('acwr-h').textContent = fmt($('acwr').value, 2);
  clearTimeout(casovac);
  casovac = setTimeout(vypocitaj, 30);
}

function vypocitaj() {
  const vstup = {
    tep: Number($('tep').value), hrv: Number($('hrv').value),
    pocit: Number($('pocit').value), acwr: Number($('acwr').value),
  };
  zobraz(vstup, model.vyhodnot(vstup));
}

// ------------------------------------------------------------------ zobrazenie
function zobraz(v, r) {
  const d = data.dnes;
  // napovedy pod posuvnikmi, porovnanie s vlastnym priemerom
  $('tep-n').textContent = `Tvoj 28-dňový priemer ${fmt(d.tep_priemer)} bpm → odchýlka ${znam(r.tepOdch)} bpm.`;
  $('hrv-n').textContent = `Priemer dneška a 2 predošlých dní ${fmt(r.hrv3)} ms, tvoj 28-dňový priemer ${fmt(d.hrv_priemer)} ms → odchýlka ${znam(r.hrvOdch)} %.`;
  $('pocit-n').textContent = `${v.pocit} = ${popisPocitu(v.pocit)}.`;
  $('acwr-n').textContent = `${zonaAcwr(v.acwr)}. Z tréningov vychádza ${fmt(d.acwr, 2)}.`;

  // hlavny vysledok
  $('index').textContent = fmt(r.index, 0);
  const cip = $('kategoria');
  cip.textContent = r.kategoria;
  cip.style.background = FARBY[r.kategoria];
  $('popis').textContent = r.popis;
  const mu = Object.entries(r.prislusnost).filter(([, x]) => x > 0.005).map(([k, x]) => `${k} ${fmt(x, 2)}`).join(', ');
  $('detail').textContent = `Regenerácia ${fmt(r.regeneracia, 0)}/100 · stupeň príslušnosti: ${mu}`;

  kresliGraf(r);

  // typy treningu zoradene podla vhodnosti
  $('typy').innerHTML = r.typy.map((t, i) => `
    <div class="typ ${i === 0 ? 'prvy' : ''}" title="intenzita P1 = ${fmt(t.p1, 2)}, odstup P2 = ${fmt(t.p2, 2)}${t.hodiny !== null ? `, ${fmt(t.hodiny, 0)} h od posledného` : ''}">
      <span>${t.typ}</span><div class="pas"><div style="width:${t.skore * 100}%"></div></div>
      <span class="cislo">${fmt(t.skore, 2)}</span>
    </div>`).join('');

  // aktivovane pravidla so silou
  $('pravidla').innerHTML = r.pravidla.map((p) => `<li><b>${p.system} [${fmt(p.sila, 2)}]</b> ${p.text}</li>`).join('');
}

// graf vystupnych mnozin v svg, os x je pripravenost 0 az 100, os y stupen prislusnosti
function kresliGraf(r) {
  const S = 600, V = 210, L = 34, P = 12, H = 14, D = 182;
  const x = (v) => L + (v / 100) * (S - L - P);
  const y = (v) => D - v * (D - H);
  const cesta = (xs, ys) => xs.map((v, i) => `${i ? 'L' : 'M'}${x(v).toFixed(1)},${y(ys[i]).toFixed(1)}`).join('');
  const g = r.graf;
  let svg = '';
  // mriezka a popisy osi
  for (const t of [0, 0.5, 1]) svg += `<line x1="${L}" x2="${S - P}" y1="${y(t)}" y2="${y(t)}" stroke="#e3e8f0"/><text x="${L - 6}" y="${y(t) + 4}" text-anchor="end">${t}</text>`;
  for (const t of [0, 20, 40, 60, 80, 100]) svg += `<text x="${x(t)}" y="${V - 6}" text-anchor="middle">${t}</text>`;
  // povodne mnoziny prerusovane, orezane vyplnene
  const agreg = g.x.map(() => 0);
  for (const m of g.mnoziny) {
    const f = FARBY[m.nazov];
    svg += `<path d="${cesta(g.x, m.mf)}" fill="none" stroke="${f}" stroke-width="1.3" stroke-dasharray="4 3"/>`;
    svg += `<path d="${cesta(g.x, m.orezana)}L${x(100)},${y(0)}L${x(0)},${y(0)}Z" fill="${f}" fill-opacity="0.55"/>`;
    m.orezana.forEach((v, i) => { agreg[i] = Math.max(agreg[i], v); });
  }
  // agregacia maximom a tazisko
  svg += `<path d="${cesta(g.x, agreg)}" fill="none" stroke="${TMAVA}" stroke-width="2"/>`;
  svg += `<line x1="${x(r.index)}" x2="${x(r.index)}" y1="${y(0)}" y2="${y(1.05)}" stroke="${TMAVA}" stroke-width="2.5"/>`;
  const vpravo = r.index < 75;
  svg += `<text x="${x(r.index) + (vpravo ? 6 : -6)}" y="${y(1.0)}" text-anchor="${vpravo ? 'start' : 'end'}" style="font-weight:700;fill:${TMAVA}">COG = ${fmt(r.index)}</text>`;
  $('graf').innerHTML = svg;
  $('legenda').innerHTML = g.mnoziny.map((m) => `<span><i style="background:${FARBY[m.nazov]}"></i>${m.nazov} (sila ${fmt(m.sila, 2)})</span>`).join('')
    + `<span><i style="background:${TMAVA}"></i>agregácia (max)</span>`;
}

// ------------------------------------------------------------------ spustenie
async function start() {
  data = await (await fetch('model.json')).json();
  model = new FuzzyModel(data);
  $('skala').innerHTML = data.pocit_skala.map((s) => `<tr><td>${s.od === s.do ? s.od : `${s.od}–${s.do}`}</td><td>${s.text}</td></tr>`).join('');
  nastavScenar('dnes');
}

// udalosti, posuvnik zrusi oznacenie scenara, lebo hodnoty uz su vlastne
for (const id of ['tep', 'hrv', 'pocit', 'acwr']) {
  $(id).addEventListener('input', () => {
    document.querySelectorAll('.scenar').forEach((b) => b.classList.remove('aktivny'));
    $('scenar-popis').textContent = 'Vlastné hodnoty.';
    prepocitaj();
  });
}
document.querySelectorAll('.scenar').forEach((b) => b.addEventListener('click', () => nastavScenar(b.dataset.scenar)));
// ikonka i pri nazve rozbali alebo zbali kratky popis pojmu
document.querySelectorAll('.mini-info').forEach((b) => b.addEventListener('click', () => {
  const popis = $(b.dataset.pre);
  popis.hidden = !popis.hidden;
  b.classList.toggle('otvorene', !popis.hidden);
}));
$('btn-info').addEventListener('click', () => $('dlg-info').showModal());
document.querySelectorAll('[data-zavriet]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));
$('dlg-info').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });

// service worker, vdaka nemu aplikacia funguje ako pwa aj bez internetu
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js'));
}

start().catch(() => {
  $('scenar-popis').textContent = 'Nepodarilo sa načítať model.json. Aplikáciu treba otvoriť cez webový server, nie priamo zo súboru.';
});
