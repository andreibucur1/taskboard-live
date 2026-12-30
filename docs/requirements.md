# Cerințe — taskboard-live

Tema 2, *Spațiu colaborativ de proiect*. Pachete obligatorii: **RTM** (colaborare în timp real) și **STA** (fluxuri cu stări).

## 1. Scop

O echipă gestionează proiecte, sarcini și comentarii pe un panou comun. Mai mulți membri lucrează simultan și văd modificările celorlalți fără refresh manual.

## 2. Termeni

| Termen | Înțeles |
|---|---|
| Proiect | Spațiul de lucru al unei echipe. Are membri și panouri. |
| Panou | Grupează sarcinile unui proiect, afișate pe coloane. |
| Coloană | Corespunde unei singure stări. Mutarea unui card între coloane este o tranziție. |
| Sarcină | Are titlu, descriere, stare, responsabil opțional, dată-limită opțională și versiune. |
| Responsabil | Membrul căruia îi este asignată sarcina. |
| Versiune | Număr care crește la fiecare modificare a sarcinii. |

## 3. Roluri și permisiuni

Rolul se stabilește **pe proiect**: aceeași persoană poate fi manager într-un proiect și membru în altul. Cine creează proiectul devine managerul lui.

| Operație | Manager | Membru | În afara proiectului |
|---|:---:|:---:|:---:|
| Vede proiectul, sarcinile, comentariile și istoricul | da | da | nu |
| Primește evenimente în timp real | da | da | nu |
| Adaugă sau scoate membri, schimbă roluri | da | nu | nu |
| Iese singur din proiect | da, dacă nu e ultimul manager | da | nu |
| Creează panouri, redenumește coloane | da | nu | nu |
| Creează sarcini | da | da | nu |
| Editează titlul și descrierea | orice sarcină | doar cele create de el sau asignate lui | nu |
| Stabilește data-limită | oricând | doar la crearea sarcinii | nu |
| Asignează o sarcină | oricui din proiect | doar sieși, dacă sarcina e liberă | nu |
| Scoate responsabilul | da, dacă sarcina nu e activă | doar pe sine, cât timp sarcina e în „De făcut” | nu |
| Comentează | da | da | nu |
| Șterge o sarcină | da | nu | nu |
| Schimbă starea | conform secțiunii 4 | conform secțiunii 4 | nu |

Managerul controlează planificarea (termene, responsabili), iar membrul se ocupă de conținut.

Permisiunile se verifică pe server la fiecare operație. Ascunderea unui buton în interfață nu este o protecție.

## 4. Stările unei sarcini (STA)

Stări: **De făcut** (starea inițială), **În lucru**, **Blocat**, **În revizuire**, **Finalizat**.

```mermaid
stateDiagram-v2
    state "De făcut" as todo
    state "În lucru" as in_progress
    state "Blocat" as blocked
    state "În revizuire" as in_review
    state "Finalizat" as done
    [*] --> todo
    todo --> in_progress: începe
    in_progress --> blocked: blochează
    blocked --> in_progress: deblochează
    in_progress --> in_review: trimite la revizuire
    in_review --> done: aprobă
    in_review --> in_progress: cere modificări
    done --> todo: redeschide
```

| Acțiune | Din | În | Cine | Condiție |
|---|---|---|---|---|
| Începe | De făcut | În lucru | responsabilul sau managerul | sarcina are un responsabil |
| Blochează | În lucru | Blocat | responsabilul sau managerul | motiv obligatoriu |
| Deblochează | Blocat | În lucru | responsabilul sau managerul | – |
| Trimite la revizuire | În lucru | În revizuire | responsabilul sau managerul | – |
| Aprobă | În revizuire | Finalizat | doar managerul | – |
| Cere modificări | În revizuire | În lucru | doar managerul | motiv obligatoriu |
| Redeschide | Finalizat | De făcut | doar managerul | motiv obligatoriu |

- Orice tranziție care nu apare în tabel este respinsă.
- Managerul își poate aproba propria sarcină. Altfel, un proiect cu un singur manager s-ar bloca.
- O cerere repetată nu produce a doua tranziție și nici a doua înregistrare în istoric.

## 5. Invariante

Sunt protejate de server și, unde se poate, de baza de date.

- **INV-1.** Starea unei sarcini se schimbă numai printr-o tranziție permisă.
- **INV-2.** O modificare bazată pe o versiune veche este respinsă, iar datele mai noi rămân neatinse.
- **INV-3.** Datele și evenimentele unui proiect ajung numai la membrii lui. Cine este scos din proiect nu mai primește nimic din acel moment.
- **INV-4.** O sarcină aflată În lucru, Blocat sau În revizuire are întotdeauna un responsabil.
- **INV-5.** Responsabilul unei sarcini este membru al proiectului.
- **INV-6.** Un proiect are întotdeauna cel puțin un manager.
- **INV-7.** Fiecare modificare reușită a unei sarcini apare exact o dată în istoric, cu autor și moment.

## 6. Fluxuri și criterii de acceptare

### F1. O sarcină, de la creare la aprobare

1. Un membru creează o sarcină și și-o asignează.
2. O începe, apoi o trimite la revizuire.
3. Managerul o aprobă sau cere modificări.

Criterii:
- **F1.1** Sarcina nouă apare în „De făcut”.
- **F1.2** O sarcină fără responsabil nu poate fi începută, iar utilizatorul vede motivul.
- **F1.3** Un membru care încearcă să aprobe este refuzat, inclusiv prin apel direct la API.
- **F1.4** Trecerea directă din „De făcut” în „Finalizat” este refuzată și starea rămâne neschimbată.
- **F1.5** „Cere modificări” fără motiv este refuzată.
- **F1.6** Un membru nu poate schimba data-limită după creare, nici la propria sarcină.
- **F1.7** Istoricul arată toate tranzițiile, în ordine, cu autorul fiecăreia.

### F2. Managerul administrează membrii

1. Managerul adaugă un utilizator existent, după email.
2. Îi poate schimba rolul.
3. Îl poate scoate din proiect.

Criterii:
- **F2.1** Utilizatorul adăugat vede proiectul; înainte de adăugare nu îl putea accesa.
- **F2.2** Un membru obișnuit nu poate adăuga, scoate sau promova pe nimeni.
- **F2.3** Același utilizator nu poate fi adăugat de două ori.
- **F2.4** Un utilizator scos pierde imediat accesul, inclusiv conexiunea în timp real deja deschisă.
- **F2.5** Ultimul manager nu poate fi scos sau retrogradat și nu poate ieși.
- **F2.6** Un membru cu sarcini active (INV-4) nu poate fi scos și nu poate ieși până când acestea nu sunt reasignate.

### F3. Doi membri editează aceeași sarcină

1. Ana și Mihai, ambii cu drept de editare, deschid aceeași sarcină.
2. Ana salvează prima. Mihai salvează după ea, pornind de la versiunea veche.
3. Mihai vede conflictul și decide ce păstrează.

Criterii:
- **F3.1** Din două salvări concurente pe aceeași versiune reușește exact una.
- **F3.2** Mihai primește varianta actuală a sarcinii și nu pierde textul scris de el.
- **F3.3** Modificarea Anei rămâne salvată cât timp Mihai nu alege explicit altceva.
- **F3.4** Modificarea Anei apare la ceilalți membri conectați fără refresh.

## 7. Timp real (RTM)

- **RT-1.** Cu 20 de clienți conectați, propagarea unei modificări durează sub 1 secundă în mediul local de test.
- **RT-2.** După reconectare, clientul ajunge la starea actuală fără refresh manual, inclusiv cu modificările făcute cât a fost deconectat.
- **RT-3.** Autorizarea se verifică la conectare și rămâne valabilă pe durata conexiunii (INV-3).
- **RT-4.** Un eveniment vechi sau duplicat nu înlocuiește o stare mai nouă din interfață.

## 8. Alte cerințe funcționale

- Înregistrare, autentificare și deconectare. Parolele nu se păstrează în clar.
- Lista de sarcini se poate filtra, ordona și pagina.
- Datele sunt validate pe server, iar erorile au un format unitar.
- Interfața este responsivă și arată stările de încărcare și de eroare.
- Integrare cu un serviciu extern sau cu un simulator. Propunere: un calendar de sărbători legale care avertizează dacă data-limită cade într-o zi liberă, cu simulator local. **De confirmat cu profesorul:** specificația cere ca substitutul să fie aprobat.

## 9. Ce nu facem

Fișiere atașate, chat, aplicație mobilă, notificări prin email și coloane fără stare asociată. Extensia opțională (notificări sau activitate live) se decide după cerințele obligatorii.

## 10. Trasabilitate

| Cerința din fișa temei | Unde este acoperită |
|---|---|
| Tranziția invalidă este respinsă | INV-1, F1.3–F1.5 |
| Versiunea veche nu suprascrie în tăcere | INV-2, F3 |
| Evenimentele ajung doar la membrii autorizați | INV-3, F2.4, RT-3 |
| Propagare sub 1 s, 20 de clienți | RT-1 |
| Reconectare | RT-2 |
| Minimum patru stări, tranziții permise și interzise | secțiunea 4 |
| Minimum trei fluxuri complete | secțiunea 6 |
