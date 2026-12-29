# Capacitate și performanță — taskboard-live

**Stare:** model de sarcină stabilit în M1. Măsurătorile se fac după implementare.

## 1. Ce impune fișa temei

- 20 de clienți conectați.
- Două editări concurente ale aceleiași sarcini.
- Propagare sub 1 secundă în mediul local de test.

Celelalte cifre din acest document sunt alegerile echipei.

## 2. Date de test

Date sintetice, generate de un script de seed cu rezultat reproductibil:

- 5 proiecte;
- 20 de membri în proiectul testat;
- 1.000 de sarcini;
- 3.000 de comentarii.

## 3. Amestecul de operații

| Operație | Tip | Pondere |
|---|---|---:|
| Deschide panoul | citire | 30% |
| Listă filtrată și paginată | citire | 30% |
| Detalii și comentarii | citire | 15% |
| Editează o sarcină | scriere | 10% |
| Schimbă starea | scriere | 10% |
| Adaugă un comentariu | scriere | 5% |

Total: 75% citiri, 25% scrieri.

## 4. Niveluri de încărcare

| Nivel | Utilizatori simultani | Scop |
|---|---:|---|
| Redus | 5 | valori de referință |
| Țintă | 20 | nivelul din fișa temei |
| Ridicat | 60 | comportamentul la de trei ori mai mult |

Fiecare utilizator trimite următoarea cerere imediat ce a primit răspunsul la cea anterioară. Este mai solicitant decât un om, care face pauze între acțiuni.

## 5. Obiective, la 20 de utilizatori

| Măsură | Țintă |
|---|---|
| Propagarea unei modificări | sub 1 s |
| Citiri, p95 | sub 200 ms |
| Scrieri, p95 | sub 300 ms |
| Erori neașteptate | sub 1% |

Un 409 la editări simultane este comportamentul corect. Se raportează separat, nu ca eroare.

## 6. Ce raportăm

Pentru fiecare nivel: throughput, p50, p95, rata erorilor, numărul de conflicte 409, CPU și memorie pentru procesul serverului. Raportul descrie calculatorul, sistemul de operare și versiunea de Node.js. Nu comparăm cererile pe secundă cu rezultate de pe alte calculatoare.

## 7. Blocaj estimat

Scrierea în SQLite, care permite o singură scriere la un moment dat. Testul confirmă sau infirmă ipoteza.

## 8. Rezultate

Urmează după implementare.
