# Utilizarea AI — taskboard-live

## 1. Instrumente

| Instrument | Model | Folosit pentru |
|---|---|---|
| Claude Code (Anthropic) | Claude Opus 5.6 | discutarea arhitecturii, redactarea documentelor, generarea scheletului și a testelor lui, operații Git |

Commit-urile nu menționează instrumentul AI. Folosirea lui este declarată aici.

## 2. Ce s-a lucrat cu AI

| Etapă | Contribuția agentului | Contribuția echipei |
|---|---|---|
| M1, documente | a propus și a redactat cerințele, schema, API-ul, ADR-urile, modelul de sarcină și planul de teste | a discutat și a aprobat deciziile; a cerut separarea drepturilor de editare |
| M1, schelet | a generat serverul, interfața minimă, mașina de stări și testele | *de completat de echipă: ce a fost inspectat și verificat* |
| M1, completări | a redactat diagrama de ansamblu și descrierea componentelor | a cerut completarea; *de completat: ce s-a verificat* |
| M2, autentificare | a propus planul, a generat API-ul și testele | Budea Eduard-Andrei a condus scrierea codului și a testelor, iar Toma Balca rularea, verificarea și documentarea; *de completat de fiecare: ce a inspectat și verificat* |
| M2, proiecte și membri | a propus deciziile, a generat API-ul și testele, a verificat testele prin defecte introduse intenționat | Andrei Bucur a aprobat deciziile, inclusiv ieșirea voluntară; *de completat: ce a inspectat și verificat* |
| M2, panouri și sarcini | a propus deciziile, a generat API-ul și testele, a verificat testele prin defecte introduse intenționat | Andrei Bucur a aprobat deciziile, inclusiv renunțarea la o sarcină neîncepută; *de completat: ce a inspectat și verificat* |

## 3. Verificări făcute de agent

- Schema a fost rulată într-o bază SQLite temporară înainte de a fi folosită.
- La prima rulare a picat un test al scheletului: baza respingea corect datele, dar Sequelize ascundea mesajul original al erorii. A fost corectată verificarea din test. După corectură au trecut toate cele 59 de teste.
- Testele pentru sarcini au descoperit un defect al agentului, prezent și în API-ul de proiecte: la creare, datele calendaristice veneau în format ISO, iar la citire în formatul intern din SQLite. A fost corectat în modele, cu un test nou.
- Repetând testele, agentul a observat că procesul Node se oprea uneori brusc. A respins pe rând ipotezele despre driverul SQLite și despre serverele de test, apoi a comparat două versiuni de Node în aceleași condiții. Detalii în [testing.md](testing.md).
- `npm audit` raportează trei vulnerabilități în dependențe (`tar`, `uuid`, `sequelize`). Nu sunt remediate.

## 4. Cazuri tehnice individuale

Fiecare student descrie un caz real: cerința, intervenția agentului, ce a inspectat, defectul sau verificarea, remedierea și rezultatul.

### Andrei Bucur

*De completat.*

### Budea Eduard-Andrei

*De completat.*

### Toma Balca

*De completat.*
