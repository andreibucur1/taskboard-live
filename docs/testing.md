# Plan de teste — taskboard-live

**Stare:** plan stabilit în M1. Sunt scrise testele pentru mașina de stări, schelet, autentificare, proiecte, membri, panouri și sarcini.

## 1. Tipuri de teste

| Tip | Ce verifică | Unealtă propusă |
|---|---|---|
| Unitate | mașina de stări, permisiunile, validările | Vitest |
| Integrare | API-ul împreună cu o bază SQLite reală, temporară | Vitest + Supertest |
| Timp real | fluxul SSE pe un server pornit | Vitest |
| End-to-end | aplicația în browser | Playwright |
| Încărcare | nivelurile din [capacity.md](capacity.md) | script Node.js în repo |

Fiecare test de integrare pornește de la o bază curată, deci nu depinde de ordinea rulării.

Pentru încărcare, specificația dă ca exemple k6 și Artillery. Un script propriu poate măsura în același test și cererile HTTP, și propagarea prin SSE, fără instalări suplimentare.

## 2. Invariante

| Invariantă | Test |
|---|---|
| INV-1 | toate cele 35 de combinații stare × acțiune; `PATCH` cu `status` este refuzat |
| INV-2 | două editări simultane pe aceeași versiune: una reușește, una primește 409, iar în bază rămâne prima |
| INV-3 | un utilizator din afara proiectului primește 404 la fiecare endpoint al proiectului |
| INV-4 | începerea fără responsabil și scoaterea responsabilului de pe o sarcină activă sunt refuzate |
| INV-5 | asignarea către cineva din afara proiectului este refuzată |
| INV-6 | ultimul manager nu poate fi scos sau retrogradat, nici prin două cereri simultane |
| INV-7 | fiecare modificare reușită produce exact un eveniment, una respinsă niciunul |

## 3. Pachetul STA

- Tranziții valide și invalide, pentru toate combinațiile.
- Fiecare acțiune, pentru manager, responsabil, alt membru și utilizator din afara proiectului.
- Condiții: motiv lipsă, responsabil lipsă.
- Cerere repetată, consecutiv și simultan.

## 4. Pachetul RTM

- 20 de clienți conectați primesc aceeași modificare; se măsoară întârzierea.
- Un client deconectat recuperează la revenire toate evenimentele pierdute, în ordine și fără duplicate.
- Cine nu este membru nu se poate conecta.
- Un membru scos din proiect nu mai primește nimic pe conexiunea deja deschisă. La fel după deconectarea din cont.
- Evenimentele unui proiect nu ajung la membrii altuia.
- Un eveniment vechi nu înlocuiește o stare mai nouă din interfață.

## 5. Teste negative generale

- Date invalide: câmpuri lipsă, text prea lung, dată greșită, versiune lipsă.
- Acces neautentificat sau cu sesiune expirată.
- Un membru care încearcă operații de manager.
- Un membru care schimbă data-limită după creare.
- Hash-ul parolei nu apare în niciun răspuns.
- Serviciul de sărbători nu răspunde: aplicația funcționează în continuare, fără avertisment.

## 6. Test end-to-end

Fluxul F1 în browser, cu doi utilizatori în ferestre separate: membrul creează, își asignează, începe și trimite sarcina la revizuire, iar managerul o vede apărând fără refresh și o aprobă.

Dacă timpul permite, și fluxul F3: conflictul de editare.

## 7. Coverage

Praguri propuse de specificație pentru backend: **cel puțin 70% statement și 60% branch**.

Se exclud configurațiile, migrările și scripturile de seed. Raportul final descrie și ce a rămas insuficient testat, cu riscurile asociate.

## 8. Problemă cunoscută: Node 24.15.0 pe Windows

Pe un calculator de dezvoltare cu Windows 11, procesul Node s-a oprit uneori în timpul testelor, cu codul `0xC0000409`, fără ca vreun test să pice.

| Probă | Node 24.15.0 | Node 24.24.0 |
|---|---:|---:|
| Suita completă, cu o conexiune HTTP nouă la fiecare cerere | 4 din 12 rulări oprite | 0 din 12 |

Oprirea a apărut și într-un script care folosea doar Node, fără codul proiectului. Cauza exactă din Node nu a fost identificată. Testele folosesc acum conexiuni păstrate deschise, ceea ce o face mai rară, iar soluția recomandată este actualizarea Node.

## 9. Pe etape

| Etapă | Teste |
|---|---|
| M2 | unitate, integrare, STA complet, primele teste RTM, raport inițial de coverage |
| M3 | RTM complet, end-to-end, încărcare, analiza lacunelor |
