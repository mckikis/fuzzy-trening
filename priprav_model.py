# pripravi subor model.json pre webovu aplikaciu
# z dennych dat a treningov vypocita len parametre modelu a hodnoty posledneho dna,
# takze na web sa nedostane cela historia zdravotnych dat
# spustenie: python priprav_model.py, data sa citaju z ../data
import json
import os

import pandas as pd

from fuzzy_model import (ACWR_Q, KATEGORIE, POCIT_SKALA, POPIS, TABULKA_FIS1, TABULKA_FIS2, TYPY,
                         acwr_k_dnu, priprav_vstupy)

TU = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(TU, '..', 'data')

# nacitanie dat, denne data maju jeden riadok na kazdy den
denne = pd.read_csv(os.path.join(DATA, 'denne_data.csv'), parse_dates=['datum']).set_index('datum').asfreq('D')
treningy = pd.read_csv(os.path.join(DATA, 'treningy.csv'), parse_dates=['zaciatok'])

# hranice funkcii prislusnosti pre tep a hrv su kvantily vlastnych dat, rovnako ako v notebooku
vstupy = priprav_vstupy(denne).dropna()
kvantily = lambda s: [round(float(s.quantile(p)), 1) for p in (0.15, 0.5, 0.5, 0.85)]

# aktualny den je posledny den v datach, odporucanie sa robi rano o 8:00
den = denne.index.max()
rano = den + pd.Timedelta(hours=8)
pred = denne.loc[:den - pd.Timedelta(days=1)]
tep = denne.pokojovy_tep.loc[:den].dropna()
hrv = denne.hrv_sdnn.loc[:den].dropna()


def hodiny_od_posledneho(skupiny):
    # kolko hodin uplynulo od posledneho treningu z danych skupin
    t = treningy[treningy.skupina.isin(skupiny) & (treningy.zaciatok < rano)]
    return None if t.empty else round((rano - t.zaciatok.max()).total_seconds() / 3600, 1)


model = {
    'datum': den.strftime('%Y-%m-%d'),
    'obdobie_od': denne.index.min().strftime('%Y-%m-%d'),
    'pocet_dni': int(len(denne)),
    'pocet_treningov': int(len(treningy)),
    # hranice pre fuzzy rozklad na tri lichobezniky
    'hranice': {
        'tep': kvantily(vstupy.tep_odch),
        'hrv': kvantily(vstupy.hrv_odch),
        'acwr': ACWR_Q,
        'pocit': [2, 5, 5, 8],
        'regeneracia': [25, 50, 50, 75],
    },
    # hodnoty posledneho dna, z nich sa nastavia posuvniky
    'dnes': {
        'pokojovy_tep': int(round(tep.iloc[-1])),
        'hrv': int(round(hrv.iloc[-1])),
        'acwr': round(acwr_k_dnu(denne, den), 2),
        'tep_priemer': round(float(pred.pokojovy_tep.dropna().tail(28).mean()), 2),
        'hrv_priemer': round(float(pred.hrv_sdnn.dropna().tail(28).mean()), 2),
        'hrv_predosle': [round(float(x), 2) for x in pred.hrv_sdnn.dropna().tail(2)],
    },
    'kategorie': KATEGORIE,
    'popis': POPIS,
    'pocit_skala': [{'od': a, 'do': b, 'text': t} for a, b, t in POCIT_SKALA],
    'fis1': [{'tep': t, 'hrv': h, 'regeneracia': z} for (t, h), z in TABULKA_FIS1.items()],
    'fis2': [{'pocit': p, 'regeneracia': g, 'zataz': z, 'pripravenost': zaver}
             for (p, g), zavery in TABULKA_FIS2.items()
             for z, zaver in zip(['nízka', 'optimálna', 'vysoká'], zavery)],
    'typy': [{'typ': n, 'pasmo': pasmo, 'odstup': list(odstup),
              'hodiny': hodiny_od_posledneho(skupiny) if skupiny else None}
             for n, (pasmo, skupiny, odstup) in TYPY.items()],
}

with open(os.path.join(TU, 'model.json'), 'w', encoding='utf-8') as f:
    json.dump(model, f, ensure_ascii=False, indent=1)
print('model.json pripraveny pre den', model['datum'])
