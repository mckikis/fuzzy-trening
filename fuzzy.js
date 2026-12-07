// fuzzy system pre odporucanie intenzity treningu
// rovnaka logika ako v notebooku, vypocty kopiruju kniznicu scikit-fuzzy, aby vysledky sedeli
// hierarchicky mamdaniho system: FIS 1 z tepu a hrv urci regeneraciu,
// FIS 2 z regeneracie, zataze acwr a pocitu urci pripravenost 0 az 100

// ------------------------------------------------------------------ univerza
// univerzum je mriezka hodnot, na ktorej su definovane funkcie prislusnosti, ako np.arange
function mriezka(od, po, krok) {
  const n = Math.ceil((po - od) / krok - 1e-9);
  return Array.from({ length: n }, (_, i) => od + i * krok);
}
const U = {
  tep: mriezka(-15, 20.01, 0.1),      // odchylka pokojoveho tepu v bpm
  hrv: mriezka(-60, 80.01, 0.5),      // odchylka hrv v percentach
  acwr: mriezka(0, 3.001, 0.01),      // pomer zataze 7 dni ku 28 dnom
  pocit: mriezka(0, 10.01, 0.1),      // subjektivny pocit 0 az 10
  sto: mriezka(0, 100.01, 0.5),       // regeneracia a pripravenost 0 az 100
};

// ------------------------------------------------------------------ funkcie prislusnosti
// trojuholnikova funkcia [a, b, c], rovnako ako skfuzzy.trimf
function trimf(x, [a, b, c]) {
  return x.map((v) => {
    if (v === b) return 1;
    if (a !== b && a < v && v < b) return (v - a) / (b - a);
    if (b !== c && b < v && v < c) return (c - v) / (c - b);
    return 0;
  });
}

// lichobeznikova funkcia [a, b, c, d], rovnako ako skfuzzy.trapmf
function trapmf(x, [a, b, c, d]) {
  return x.map((v) => {
    if (v < a || v > d) return 0;
    if (v <= b) return trimf([v], [a, b, b])[0];
    if (v >= c) return trimf([v], [c, c, d])[0];
    return 1;
  });
}

// linearna interpolacia, stupen prislusnosti hodnoty x podla funkcie zadanej na mriezke
function interp(x, xs, ys) {
  if (x <= xs[0]) return ys[0];
  if (x >= xs[xs.length - 1]) return ys[ys.length - 1];
  let i = 1;
  while (xs[i] < x) i++;
  return ys[i - 1] + ((x - xs[i - 1]) * (ys[i] - ys[i - 1])) / (xs[i] - xs[i - 1]);
}

// fuzzy rozklad na tri lichobezniky, nizka, stredna a vysoka hodnota, sucet prislusnosti je vzdy 1
function rozklad3(u, [a, b, c, d], nazvy) {
  const k = u[u.length - 1];
  return {
    [nazvy[0]]: trapmf(u, [u[0], u[0], a, b]),
    [nazvy[1]]: trapmf(u, [a, b, c, d]),
    [nazvy[2]]: trapmf(u, [c, d, k, k]),
  };
}

// ------------------------------------------------------------------ defuzzifikacia
// tazisko plochy pod po castiach linearnou funkciou, rovnako ako skfuzzy.defuzz centroid
function tazisko(x, y) {
  let moment = 0;
  let plocha = 0;
  for (let i = 1; i < x.length; i++) {
    const [x1, x2, y1, y2] = [x[i - 1], x[i], y[i - 1], y[i]];
    if ((y1 === 0 && y2 === 0) || x1 === x2) continue;
    let m;
    let p;
    if (y1 === y2) { m = 0.5 * (x1 + x2); p = (x2 - x1) * y1; }
    else if (y1 === 0) { m = (2 / 3) * (x2 - x1) + x1; p = 0.5 * (x2 - x1) * y2; }
    else if (y2 === 0) { m = (1 / 3) * (x2 - x1) + x1; p = 0.5 * (x2 - x1) * y1; }
    else { m = ((2 / 3) * (x2 - x1) * (y2 + 0.5 * y1)) / (y1 + y2) + x1; p = 0.5 * (x2 - x1) * (y1 + y2); }
    moment += m * p;
    plocha += p;
  }
  return moment / Math.max(plocha, Number.EPSILON);
}

// mamdaniho vystup, kazda vystupna mnozina sa oreze na silu pravidiel a spoja sa maximom
// do mriezky sa pridaju aj presne body, kde funkcia pretina orezanie, ako v skfuzzy
function mamdani(u, mnoziny, sily) {
  const body = new Set(u);
  for (const [nazov, mf] of Object.entries(mnoziny)) {
    const s = sily[nazov];
    for (let i = 0; i + 1 < u.length; i++) {
      if (Math.sign(mf[i] - s) !== Math.sign(mf[i + 1] - s)) {
        body.add(u[i] + ((s - mf[i]) * (u[i + 1] - u[i])) / (mf[i + 1] - mf[i]));
      }
    }
  }
  const x = [...body].sort((a, b) => a - b);
  const y = x.map((v) => Math.max(...Object.entries(mnoziny).map(([n, mf]) => Math.min(sily[n], interp(v, u, mf)))));
  return tazisko(x, y);
}

// ------------------------------------------------------------------ model
const KATEGORIE = ['regenerácia', 'ľahký', 'bežný', 'náročný'];
const ZATAZ = ['nízka', 'optimálna', 'vysoká'];

class FuzzyModel {
  constructor(m) {
    this.m = m;
    const h = m.hranice;
    // jazykove premenne, hranice tepu a hrv su kvantily vlastnych dat
    this.mf = {
      tep: rozklad3(U.tep, h.tep, ['znížený', 'normálny', 'zvýšený']),
      hrv: rozklad3(U.hrv, h.hrv, ['znížená', 'normálna', 'zvýšená']),
      acwr: rozklad3(U.acwr, h.acwr, ZATAZ),
      pocit: rozklad3(U.pocit, h.pocit, ['zlý', 'priemerný', 'dobrý']),
      reg: rozklad3(U.sto, h.regeneracia, ['zlá', 'stredná', 'dobrá']),
      pripr: {
        'regenerácia': trapmf(U.sto, [0, 0, 15, 35]),
        'ľahký': trimf(U.sto, [15, 35, 55]),
        'bežný': trimf(U.sto, [35, 55, 75]),
        'náročný': trapmf(U.sto, [55, 75, 100, 100]),
      },
    };
  }

  // stupne prislusnosti vstupnej hodnoty ku vsetkym jazykovym hodnotam premennej
  fuzzifikuj(premenna, u, x) {
    const v = Math.min(Math.max(x, u[0]), u[u.length - 1]);
    return Object.fromEntries(Object.entries(this.mf[premenna]).map(([n, mf]) => [n, interp(v, u, mf)]));
  }

  // hlavny vypocet, vstupom su absolutne hodnoty z posuvnikov
  vyhodnot({ tep, hrv, pocit, acwr }) {
    const d = this.m.dnes;
    // odchylky od vlastneho 28 dnoveho priemeru, hrv je vyhladena priemerom za 3 dni
    const tepOdch = tep - d.tep_priemer;
    const hrv3 = [...d.hrv_predosle, hrv];
    const hrvOdch = (hrv3.reduce((a, b) => a + b, 0) / hrv3.length / d.hrv_priemer - 1) * 100;

    // FIS 1, sila pravidla je minimum stupnov prislusnosti v podmienke
    const mTep = this.fuzzifikuj('tep', U.tep, tepOdch);
    const mHrv = this.fuzzifikuj('hrv', U.hrv, hrvOdch);
    const pravidla = [];
    const silyReg = { 'zlá': 0, 'stredná': 0, 'dobrá': 0 };
    for (const r of this.m.fis1) {
      const s = Math.min(mTep[r.tep], mHrv[r.hrv]);
      silyReg[r.regeneracia] = Math.max(silyReg[r.regeneracia], s);
      if (s > 0) pravidla.push({ system: 'FIS 1', sila: s, text: `AK tep je ${r.tep} A HRV je ${r.hrv} POTOM regenerácia je ${r.regeneracia}` });
    }
    const reg = mamdani(U.sto, this.mf.reg, silyReg);

    // FIS 2, regeneracia z FIS 1 je vstupom spolu so zatazou a pocitom
    const mReg = this.fuzzifikuj('reg', U.sto, reg);
    const mAcwr = this.fuzzifikuj('acwr', U.acwr, acwr);
    const mPocit = this.fuzzifikuj('pocit', U.pocit, pocit);
    const sily = Object.fromEntries(KATEGORIE.map((k) => [k, 0]));
    for (const r of this.m.fis2) {
      const s = Math.min(mPocit[r.pocit], mReg[r.regeneracia], mAcwr[r.zataz]);
      sily[r.pripravenost] = Math.max(sily[r.pripravenost], s);
      if (s > 0) pravidla.push({ system: 'FIS 2', sila: s, text: `AK pocit je ${r.pocit} A regenerácia je ${r.regeneracia} A záťaž je ${r.zataz} POTOM pripravenosť je ${r.pripravenost}` });
    }
    const index = mamdani(U.sto, this.mf.pripr, sily);

    // odporucanie je vystupna mnozina s najvyssou prislusnostou indexu
    const prislusnost = Object.fromEntries(KATEGORIE.map((k) => [k, interp(index, U.sto, this.mf.pripr[k])]));
    const kategoria = KATEGORIE.reduce((a, b) => (prislusnost[b] > prislusnost[a] ? b : a));

    // body pre graf, povodne a orezane vystupne mnoziny
    const x = mriezka(0, 101, 1);
    const graf = {
      x,
      mnoziny: KATEGORIE.map((k) => {
        const mf = x.map((v) => interp(v, U.sto, this.mf.pripr[k]));
        return { nazov: k, sila: sily[k], mf, orezana: mf.map((v) => Math.min(v, sily[k])) };
      }),
    };

    return {
      index, regeneracia: reg, kategoria, popis: this.m.popis[kategoria], prislusnost,
      tepOdch, hrvOdch, hrv3: hrv3.reduce((a, b) => a + b, 0) / hrv3.length,
      pravidla: pravidla.sort((a, b) => b.sila - a.sila), graf, typy: this.typyTreningu(index),
    };
  }

  // vyber typu treningu operatorom and if possible
  // P1 povinna podmienka, intenzita treningu zodpoveda pripravenosti
  // P2 zelanie, od posledneho podobneho treningu uplynulo dost casu
  typyTreningu(index, k = 0.5) {
    return this.m.typy.map((t) => {
      const p1 = trapmf([index], t.pasmo)[0];
      const [h0, h1] = t.odstup;
      const h = t.hodiny;
      const p2 = h === null || h >= h1 ? 1 : Math.max(0, (h - h0) / (h1 - h0));
      return { typ: t.typ, p1, p2, hodiny: h, skore: Math.min(p1, k * p1 + (1 - k) * p2) };
    }).sort((a, b) => b.skore - a.skore);
  }
}
