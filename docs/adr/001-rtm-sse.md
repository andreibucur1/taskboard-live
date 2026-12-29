# ADR-001: SSE pentru colaborarea în timp real (RTM)

**Stare:** acceptat la nivel de design. Experimentul nu a fost încă rulat.

## Problemă

Membrii unui proiect trebuie să vadă modificările celorlalți fără refresh. Ținta este o propagare sub 1 secundă cu 20 de clienți conectați, în mediul local de test. După o deconectare, clientul trebuie să recupereze ce a pierdut, iar evenimentele au voie să ajungă numai la membrii proiectului.

## Alternative

| | Polling | WebSocket | SSE |
|---|---|---|---|
| Direcție | clientul întreabă | ambele | de la server la client |
| Întârziere | până la un interval întreg | mică | mică |
| Reconectare | nu e nevoie | codul nostru | browserul |
| Reținerea ultimului eveniment | codul nostru | codul nostru | browserul |
| Căutarea evenimentelor pierdute | serverul nostru | serverul nostru | serverul nostru |
| Cost fără modificări | cereri continue | conexiune deschisă | conexiune deschisă |

- **Polling:** pentru o propagare sub 1 secundă, 20 de clienți ar trimite cel puțin 20 de cereri pe secundă, chiar dacă nu se schimbă nimic.
- **WebSocket:** comunicarea de la client la server nu ne este necesară, pentru că modificările merg prin REST. Reconectarea ar trebui scrisă de noi.

## Decizie

Folosim **SSE**. Modificările merg prin REST, iar serverul trimite evenimentele salvate în tabelul `events`. `id`-ul evenimentului este și poziția de la care se reia fluxul.

Starea se reconciliază în doi pași: serverul retrimite evenimentele de după `Last-Event-ID`, iar interfața ignoră versiunile care nu sunt mai noi decât cea afișată.

## Experiment

De rulat în M2 și M3:

1. 20 de clienți conectați: se măsoară întârzierea dintre trimiterea modificării și primirea ei, p50, p95 și maxim.
2. Un client deconectat, câteva modificări, apoi reconectare: se verifică dacă le primește pe toate, în ordine, și se măsoară durata.
3. Autorizare: cine nu este membru nu se poate conecta, iar un membru scos nu mai primește nimic.

**Rezultate:** urmează după implementare.

## Limite

- Pe HTTP/1.1, browserele limitează conexiunile către același site (de obicei 6), iar fiecare tab deschis ocupă una.
- Browserul se reconectează singur după o întrerupere de rețea, dar nu și după un răspuns de eroare, de exemplu 401 sau 404. Cazul acesta îl tratează interfața.
- Lista conexiunilor deschise este ținută în memoria unui singur proces. Mai multe instanțe ar avea nevoie de un canal comun între ele.
- Tabelul `events` crește continuu. Nu avem o regulă de arhivare.
