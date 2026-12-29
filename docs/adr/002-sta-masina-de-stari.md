# ADR-002: Mașină de stări explicită pentru sarcini (STA)

**Stare:** acceptat. Mașina de stări și testele ei de unitate există; testele prin API urmează în M2.

## Problemă

O sarcină trece prin cinci stări, prin șapte acțiuni permise, fiecare cu actori și condiții proprii (vezi [cerințele, secțiunea 4](../requirements.md)). Orice altă tranziție trebuie respinsă, inclusiv la apel direct al API-ului. O cerere repetată nu are voie să producă a doua tranziție.

## Alternative

| | Condiții împrăștiate | Tabel de tranziții propriu | Bibliotecă (de exemplu XState) |
|---|---|---|---|
| Unde stau regulile | în fiecare acțiune | într-un singur loc | într-un singur loc |
| Risc de regulă uitată | mare | mic | mic |
| Testarea tuturor combinațiilor | greoaie | automată, din tabel | automată |
| Cost | mic la început | mic | dependență și concepte noi |

## Decizie

Folosim un **tabel de tranziții propriu**, într-un modul fără dependențe, folosit și de server, și de interfață.

```js
export const TRANSITIONS = {
  start:           { from: "todo",        to: "in_progress", actor: "assigneeOrManager", requiresAssignee: true },
  block:           { from: "in_progress", to: "blocked",     actor: "assigneeOrManager", requiresReason: true },
  unblock:         { from: "blocked",     to: "in_progress", actor: "assigneeOrManager" },
  submit:          { from: "in_progress", to: "in_review",   actor: "assigneeOrManager" },
  approve:         { from: "in_review",   to: "done",        actor: "manager" },
  request_changes: { from: "in_review",   to: "in_progress", actor: "manager", requiresReason: true },
  reopen:          { from: "done",        to: "todo",        actor: "manager", requiresReason: true },
};
```

Interfața îl folosește numai ca să afișeze acțiunile disponibile. Decizia aparține serverului.

### Ordinea verificărilor pe server

| Pas | Verificare | Răspuns la eșec |
|---|---|---|
| 1 | utilizatorul este în proiect | 404 |
| 2 | acțiunea există, versiunea este trimisă, motivul este completat dacă e cerut | 400 |
| 3 | versiunea este cea actuală | 409 `VERSION_CONFLICT` |
| 4 | acțiunea este permisă din starea actuală | 409 `INVALID_TRANSITION` |
| 5 | sarcina are responsabil, dacă e cerut | 409 `ASSIGNEE_REQUIRED` |
| 6 | utilizatorul are dreptul | 403 `FORBIDDEN` |

Responsabilul lipsă se verifică înaintea dreptului, ca utilizatorul să afle motivul real pentru care nu poate începe sarcina (F1.2).

Starea, versiunea și evenimentul se salvează în aceeași tranzacție. Salvarea este condiționată de versiune, deci din două cereri simultane reușește cel mult una.

### Cereri repetate

După prima reușită, versiunea crește. Aceeași cerere trimisă din nou are versiunea veche și primește 409, fără a doua înregistrare în istoric. Dacă clientul reîncarcă versiunea și repetă acțiunea, primește `INVALID_TRANSITION`, pentru că starea s-a schimbat deja.

## Experiment

De rulat în M2:

1. Toate cele 35 de combinații (5 stări × 7 acțiuni), trimise de manager, cu versiune corectă și motiv completat, pe o sarcină care are responsabil: 7 reușesc, 28 sunt respinse cu starea neschimbată.
2. Pentru fiecare acțiune permisă: manager, responsabil, membru fără legătură cu sarcina și utilizator din afara proiectului.
3. Condițiile: fără responsabil, fără motiv.
4. Aceeași cerere trimisă de două ori, consecutiv și simultan: o singură tranziție și un singur eveniment.

**Rezultate:** urmează după implementare.

## Limite

- Regulile sunt în cod. Schimbarea lor cere o versiune nouă a aplicației, iar un proiect nu își poate defini propriile stări.
- Baza de date acceptă doar cele cinci stări, dar nu verifică tranzițiile. O modificare făcută direct în bază ocolește regulile.
- Dacă răspunsul se pierde pe drum, clientul care repetă cererea primește 409, deși prima a reușit. Interfața trebuie să reîncarce sarcina și să arate starea actuală.
