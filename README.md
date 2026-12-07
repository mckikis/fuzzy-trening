# Tréningová pripravenosť – fuzzy webová aplikácia

Webová aplikácia, ktorá z dát z Apple Watch (aplikácia Zdravie) a subjektívneho pocitu odporučí intenzitu
a typ dnešného tréningu pomocou hierarchického Mamdaniho fuzzy systému.

Dostupná na: https://mckikis.github.io/fuzzy-trening/


## Ako aplikácia funguje

* **Vstupy:** pokojový tep, HRV (variabilita srdcovej frekvencie), pocit 0–10 a ACWR (pomer záťaže za 7 a 28 dní).
  Tep a HRV sa porovnávajú s vlastným 28-dňovým priemerom.
* **FIS 1** (9 pravidiel): odchýlka tepu a HRV → regenerácia 0–100.
* **FIS 2** (27 pravidiel): regenerácia, ACWR a pocit → index pripravenosti 0–100,
  defuzzifikácia ťažiskom (COG).
* **Odporúčanie:** regenerácia, ľahký, bežný alebo náročný tréning.
* **Typ tréningu:** operátor *and if possible*. Intenzita musí sedieť s indexom a od podobného tréningu
  má podľa možnosti uplynúť dosť času.
* **Scenáre:** aktuálny deň, po zlej noci, po ideálnej regenerácii, náhly nárast záťaže.


## Súbory

| Súbor | Popis |
|---|---|
| `index.html` | jediná obrazovka aplikácie |
| `app.css` | vzhľad |
| `app.js` | posuvníky, scenáre, graf a výpis výsledku |
| `fuzzy.js` | fuzzy systém: funkcie príslušnosti, pravidlá, Mamdaniho odvodzovanie, COG, *and if possible* |
| `model.json` | parametre modelu a hodnoty posledného dňa, vytvorené z dát |
| `manifest.webmanifest`, `sw.js`, `ikony/` | PWA: inštalácia na plochu a fungovanie offline |
| `priprav_model.py`, `fuzzy_model.py` | Python skripty, ktoré z dát vytvoria `model.json` |

`model.json` obsahuje iba hranice funkcií príslušnosti, pravidlá a niekoľko hodnôt posledného dňa
(pokojový tep, HRV, priemery a ACWR).
