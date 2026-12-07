# fuzzy model v pythone, z neho priprav_model.py berie nastavenia a vypocet vstupov
# rovnaka logika je prepisana v subore fuzzy.js pre webovu aplikaciu
import numpy as np
import pandas as pd
import skfuzzy as fuzz
from skfuzzy import control as ctrl

# univerza premennych
U_TEP = np.arange(-15, 20.01, 0.1)
U_HRV = np.arange(-60, 80.01, 0.5)
U_ACWR = np.arange(0, 3.001, 0.01)
U_POCIT = np.arange(0, 10.01, 0.1)
U_100 = np.arange(0, 100.01, 0.5)
ACWR_Q = [0.6, 0.85, 1.25, 1.5]

KATEGORIE = ['regenerácia', 'ľahký', 'bežný', 'náročný']
POPIS = {
    'regenerácia': 'Oddych alebo regenerácia – chôdza, mobilita, strečing.',
    'ľahký': 'Ľahký tréning – pokojný beh alebo bicykel, ľahšie váhy, nižší objem.',
    'bežný': 'Bežný tréning – štandardný silový tréning, karate alebo stredne náročný beh.',
    'náročný': 'Náročný tréning – ťažký silový tréning, intervaly, tempový beh.',
}
POCIT_SKALA = [
    (0, 0, 'úplne zle – som chorá, mám bolesť alebo horúčku, dnes netrénovať'),
    (1, 2, 'veľmi zle – vyčerpaná, takmer som nespala, silná svalovica'),
    (3, 4, 'skôr zle – unavená, ťažké nohy, slabší spánok alebo stres'),
    (5, 5, 'priemerne – bežný deň, žiadna veľká únava ani energia navyše'),
    (6, 7, 'dobre – oddýchnutá, bez svalovice, mám chuť trénovať'),
    (8, 9, 'veľmi dobre – plná energie, dobre vyspatá, motivovaná'),
    (10, 10, 'výborne – najlepší možný stav, cítim sa na osobný rekord'),
]

# typ treningu: vhodne pasmo pripravenosti, skupiny z dat, odstup v hodinach od a plne ok
TYPY = {
    'Intervaly / tempový beh': ([55, 75, 100, 100], ['beh', 'hiit'], (24, 48)),
    'Ťažký silový tréning': ([50, 70, 100, 100], ['silovy'], (24, 48)),
    'Karate': ([40, 55, 80, 95], ['bojove'], (24, 48)),
    'Stredný silový tréning': ([30, 45, 65, 85], ['silovy'], (24, 48)),
    'Ľahký beh / bicykel': ([15, 30, 55, 70], ['beh', 'bicykel'], (12, 24)),
    'Chôdza / mobilita': ([0, 0, 25, 45], [], (0, 0)),
}

TABULKA_FIS1 = {  # tep, hrv -> regeneracia
    ('zvýšený', 'znížená'): 'zlá', ('zvýšený', 'normálna'): 'zlá', ('zvýšený', 'zvýšená'): 'stredná',
    ('normálny', 'znížená'): 'zlá', ('normálny', 'normálna'): 'stredná', ('normálny', 'zvýšená'): 'dobrá',
    ('znížený', 'znížená'): 'stredná', ('znížený', 'normálna'): 'dobrá', ('znížený', 'zvýšená'): 'dobrá',
}
_R, _L, _B, _N = KATEGORIE
TABULKA_FIS2 = {  # pocit, regeneracia -> zataz nizka, optimalna, vysoka
    ('zlý', 'zlá'): [_R, _R, _R], ('zlý', 'stredná'): [_L, _L, _R], ('zlý', 'dobrá'): [_L, _L, _L],
    ('priemerný', 'zlá'): [_L, _L, _R], ('priemerný', 'stredná'): [_B, _B, _L], ('priemerný', 'dobrá'): [_N, _B, _L],
    ('dobrý', 'zlá'): [_L, _L, _R], ('dobrý', 'stredná'): [_B, _B, _L], ('dobrý', 'dobrá'): [_N, _N, _B],
}


def popis_pocitu(pocit):
    return next(text for od, do, text in POCIT_SKALA if od <= round(pocit) <= do)


def priprav_vstupy(denne):
    out = pd.DataFrame(index=denne.index)
    # odchylka tepu od priemeru predoslych 28 dni
    out['tep_odch'] = denne.pokojovy_tep - denne.pokojovy_tep.rolling(28, min_periods=14).mean().shift(1)
    # odchylka hrv v percentach, dnesok vyhladeny 3 dnovym priemerom
    hrv_3d = denne.hrv_sdnn.rolling(3, min_periods=1).mean()
    out['hrv_odch'] = (hrv_3d / denne.hrv_sdnn.rolling(28, min_periods=14).mean().shift(1) - 1) * 100
    # acwr, zataz do vcera za 7 dni voci 28 dnom, prvych 28 dni ostane prazdnych
    zataz = denne.trimp.shift(1)
    chronicka = zataz.rolling(28).mean()
    out['acwr'] = zataz.rolling(7).mean() / chronicka
    out.loc[chronicka == 0, 'acwr'] = 0
    return out


def acwr_k_dnu(denne, den):
    # pomer zataze za 7 dni k 28 dnom, zataz sa pocita do vcera
    zataz = denne.trimp.reindex(pd.date_range(den - pd.Timedelta(days=28), den - pd.Timedelta(days=1))).fillna(0)
    chronicka = zataz.mean()
    return 0.0 if chronicka == 0 else float(zataz.tail(7).mean() / chronicka)


def _rozklad3(premenna, hranice, nazvy):
    # fuzzy rozklad na 3 lichobezniky, nizka, stredna, vysoka
    u, (a, b, c, d) = premenna.universe, hranice
    premenna[nazvy[0]] = fuzz.trapmf(u, [u[0], u[0], a, b])
    premenna[nazvy[1]] = fuzz.trapmf(u, [a, b, c, d])
    premenna[nazvy[2]] = fuzz.trapmf(u, [c, d, u[-1], u[-1]])


class Model:
    def __init__(self, denne, treningy):
        self.denne, self.treningy = denne, treningy
        vstupy = priprav_vstupy(denne).dropna()
        # hranice tepu a hrv z kvantilov vlastnych dat
        kv = lambda s: [round(float(s.quantile(p)), 1) for p in (0.15, 0.5, 0.5, 0.85)]
        self.tep_q, self.hrv_q = kv(vstupy.tep_odch), kv(vstupy.hrv_odch)
        self.p = self._premenne()
        v = self.p
        self.pravidla1 = [ctrl.Rule(v['tep'][t] & v['hrv'][h], v['reg_out'][z]) for (t, h), z in TABULKA_FIS1.items()]
        self.pravidla2 = [ctrl.Rule(v['pocit'][p] & v['reg_in'][g] & v['zataz'][z], v['pripr'][zaver])
                          for (p, g), zavery in TABULKA_FIS2.items()
                          for z, zaver in zip(['nízka', 'optimálna', 'vysoká'], zavery)]
        self.fis1 = ctrl.ControlSystemSimulation(ctrl.ControlSystem(self.pravidla1))
        self.fis2 = ctrl.ControlSystemSimulation(ctrl.ControlSystem(self.pravidla2))

    def _premenne(self):
        v = {
            'tep': ctrl.Antecedent(U_TEP, 'odchýlka tepu'),
            'hrv': ctrl.Antecedent(U_HRV, 'odchýlka HRV'),
            'reg_out': ctrl.Consequent(U_100, 'regenerácia'),
            'reg_in': ctrl.Antecedent(U_100, 'regenerácia'),
            'zataz': ctrl.Antecedent(U_ACWR, 'záťaž (ACWR)'),
            'pocit': ctrl.Antecedent(U_POCIT, 'pocit'),
            'pripr': ctrl.Consequent(U_100, 'pripravenosť'),
        }
        _rozklad3(v['tep'], self.tep_q, ['znížený', 'normálny', 'zvýšený'])
        _rozklad3(v['hrv'], self.hrv_q, ['znížená', 'normálna', 'zvýšená'])
        _rozklad3(v['zataz'], ACWR_Q, ['nízka', 'optimálna', 'vysoká'])
        _rozklad3(v['pocit'], [2, 5, 5, 8], ['zlý', 'priemerný', 'dobrý'])
        for kluc in ('reg_out', 'reg_in'):
            _rozklad3(v[kluc], [25, 50, 50, 75], ['zlá', 'stredná', 'dobrá'])
        u = U_100
        v['pripr']['regenerácia'] = fuzz.trapmf(u, [0, 0, 15, 35])
        v['pripr']['ľahký'] = fuzz.trimf(u, [15, 35, 55])
        v['pripr']['bežný'] = fuzz.trimf(u, [35, 55, 75])
        v['pripr']['náročný'] = fuzz.trapmf(u, [55, 75, 100, 100])
        return v

    # ---------------------------------------------------------------- odvodzovanie
    def vyhodnot(self, tep_odch, hrv_odch, acwr, pocit):
        self.fis1.input['odchýlka tepu'] = float(np.clip(tep_odch, U_TEP[0], U_TEP[-1]))
        self.fis1.input['odchýlka HRV'] = float(np.clip(hrv_odch, U_HRV[0], U_HRV[-1]))
        self.fis1.compute()
        reg = float(self.fis1.output['regenerácia'])
        self.fis2.input['regenerácia'] = reg
        self.fis2.input['záťaž (ACWR)'] = float(np.clip(acwr, U_ACWR[0], U_ACWR[-1]))
        self.fis2.input['pocit'] = float(np.clip(pocit, 0, 10))
        self.fis2.compute()
        return reg, float(self.fis2.output['pripravenosť'])

    @staticmethod
    def _sily(pravidla, hodnoty):
        # sila pravidla je minimum stupnov prislusnosti v podmienke
        out = []
        for r in pravidla:
            stupne = []
            for t in r.antecedent_terms:
                u = t.parent.universe
                stupne.append(float(fuzz.interp_membership(u, t.mf, np.clip(hodnoty[t.parent.label], u[0], u[-1]))))
            out.append((min(stupne), r))
        return out

    @staticmethod
    def _text(r):
        podm = ' a '.join(f'{t.parent.label} je {t.label}' for t in r.antecedent_terms)
        z = r.consequent[0].term
        return f'AK {podm} POTOM {z.parent.label} je {z.label}'

    def prislusnost(self, index):
        pr = self.p['pripr']
        return {k: float(fuzz.interp_membership(pr.universe, pr[k].mf, index)) for k in KATEGORIE}

    # ---------------------------------------------------------------- predvolby a vysledok
    def predvolby(self, den):
        # hodnoty pre posuvniky, posledne zname hodnoty z hodiniek
        d = self.denne
        tep = d.pokojovy_tep.loc[:den].dropna()
        hrv = d.hrv_sdnn.loc[:den].dropna()
        return {
            'pokojovy_tep': int(round(tep.iloc[-1])) if len(tep) else 62,
            'hrv': int(round(hrv.iloc[-1])) if len(hrv) else 50,
            'acwr': round(acwr_k_dnu(d, den), 2),
            'datum_tep': tep.index[-1].strftime('%Y-%m-%d') if len(tep) else None,
        }

    def hodiny_od_posledneho(self, skupiny, cas):
        t = self.treningy
        pred = t[t.skupina.isin(skupiny) & (t.zaciatok < cas)]
        return None if pred.empty else (cas - pred.zaciatok.max()).total_seconds() / 3600

    def odporucanie(self, pokojovy_tep, hrv, pocit, acwr, den, teraz):
        d = self.denne
        pred = d.loc[:den - pd.Timedelta(days=1)]
        tep_priemer = float(pred.pokojovy_tep.dropna().tail(28).mean())
        hrv_priemer = float(pred.hrv_sdnn.dropna().tail(28).mean())
        tep_odch = pokojovy_tep - tep_priemer
        hrv_odch = (np.mean(pred.hrv_sdnn.dropna().tail(2).tolist() + [hrv]) / hrv_priemer - 1) * 100

        reg, index = self.vyhodnot(tep_odch, hrv_odch, acwr, pocit)
        mu = self.prislusnost(index)
        kat = max(mu, key=mu.get)

        sily1 = self._sily(self.pravidla1, {'odchýlka tepu': tep_odch, 'odchýlka HRV': hrv_odch})
        sily2 = self._sily(self.pravidla2, {'regenerácia': reg, 'záťaž (ACWR)': acwr, 'pocit': pocit})
        pravidla = [{'system': s, 'sila': round(sila, 2), 'text': self._text(r)}
                    for s, sily in (('FIS 1', sily1), ('FIS 2', sily2)) for sila, r in sily if sila > 0]

        # orezane vystupne mnoziny pre graf
        sila_termu = dict.fromkeys(KATEGORIE, 0.0)
        for sila, r in sily2:
            k = r.consequent[0].term.label
            sila_termu[k] = max(sila_termu[k], sila)
        pr = self.p['pripr']
        x = np.arange(0, 101, 1.0)
        graf = {'x': x.tolist(), 'mnoziny': []}
        for k in KATEGORIE:
            mf = fuzz.interp_membership(pr.universe, pr[k].mf, x)
            graf['mnoziny'].append({'nazov': k, 'sila': round(sila_termu[k], 2),
                                    'mf': np.round(mf, 3).tolist(),
                                    'orezana': np.round(np.fmin(mf, sila_termu[k]), 3).tolist()})

        # vyber typu treningu, operator and if possible
        typy = []
        for nazov, (pasmo, skupiny, (h0, h1)) in TYPY.items():
            p1 = float(fuzz.trapmf(np.array([index]), pasmo)[0])
            h = self.hodiny_od_posledneho(skupiny, teraz) if skupiny else None
            p2 = 1.0 if not skupiny or h is None or h >= h1 else max(0.0, (h - h0) / (h1 - h0))
            typy.append({'typ': nazov, 'p1': round(p1, 2), 'p2': round(p2, 2),
                         'hodiny': None if h is None else round(h),
                         'skore': round(float(min(p1, 0.5 * p1 + 0.5 * p2)), 2)})
        typy.sort(key=lambda t: -t['skore'])

        return {
            'index': round(index, 1), 'regeneracia': round(reg, 1),
            'kategoria': kat, 'popis': POPIS[kat], 'prislusnost': {k: round(v, 2) for k, v in mu.items()},
            'tep_priemer': round(tep_priemer, 1), 'tep_odch': round(tep_odch, 1),
            'hrv_priemer': round(hrv_priemer, 1), 'hrv_odch': round(float(hrv_odch), 1),
            'acwr': round(float(acwr), 2), 'pocit_popis': popis_pocitu(pocit),
            'pravidla': pravidla, 'graf': graf, 'typy': typy,
        }
