# Arhitectură — taskboard-live

Cerințele și invariantele (INV-1 … INV-7) sunt definite în [requirements.md](requirements.md).

## Privire de ansamblu

```mermaid
flowchart TB
    subgraph browser[Browser]
        ui[Interfața React]
    end
    subgraph node[Server Node.js]
        api[API REST<br/>Express]
        rules[Reguli de business<br/>mașina de stări, permisiuni]
        sse[Flux SSE]
        cal[Adaptor calendar]
    end
    db[(SQLite<br/>prin Sequelize)]
    ext[Sărbători legale<br/>serviciu extern sau simulator]

    ui -->|cereri HTTP/JSON| api
    api --> rules
    rules -->|modificare + eveniment| db
    rules -->|după salvare| sse
    db -->|evenimente pierdute| sse
    sse -->|evenimente| ui
    api --> cal
    cal --> ext
```

| Componentă | Responsabilitate | Folder |
|---|---|---|
| Interfața | afișează datele, trimite cereri, primește evenimente | `client/` |
| API-ul | autentificare, validare, permisiuni, răspunsuri | `server/` |
| Mașina de stări | decide ce tranziții sunt permise | `shared/` |
| Fluxul SSE | anunță membrii conectați și retrimite evenimentele pierdute | `server/` |
| Adaptorul de calendar | izolează aplicația de serviciul extern; dacă acesta nu răspunde, aplicația merge mai departe | `server/` |
| Baza de date | păstrează datele și impune constrângerile | `server/migrations/` |

Serverul este un singur proces. Modificarea și evenimentul ei se salvează în aceeași tranzacție.

Interfața nu accesează direct baza sau serviciul extern. Toate modificările trec prin API, unde se verifică drepturile. În producție, același proces livrează și interfața construită.

Diagrama arată arhitectura țintă. În M1 există scheletul serverului și al interfeței, schema bazei și mașina de stări.

## 1. Modelul de date

Bază de date: SQLite, accesată prin Sequelize.

```mermaid
erDiagram
    users ||--o{ sessions : are
    users ||--o{ memberships : are
    projects ||--o{ memberships : are
    projects ||--o{ boards : contine
    boards ||--|{ columns : are
    columns ||--o{ tasks : contine
    memberships |o--o{ tasks : responsabil
    tasks ||--o{ comments : are
    projects ||--o{ events : inregistreaza
```

### Schema

```sql
CREATE TABLE users (
  id            INTEGER PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name          TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at    TEXT NOT NULL
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);

CREATE TABLE projects (
  id         INTEGER PRIMARY KEY,
  name       TEXT NOT NULL,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);

CREATE TABLE memberships (
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  role       TEXT NOT NULL CHECK (role IN ('manager', 'member')),
  PRIMARY KEY (project_id, user_id)
);

CREATE TABLE boards (
  id         INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  UNIQUE (id, project_id)
);

CREATE TABLE columns (
  board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  status   TEXT NOT NULL
           CHECK (status IN ('todo', 'in_progress', 'blocked', 'in_review', 'done')),
  name     TEXT NOT NULL,
  position INTEGER NOT NULL,
  PRIMARY KEY (board_id, status)
);

CREATE TABLE tasks (
  id          INTEGER PRIMARY KEY,
  project_id  INTEGER NOT NULL,
  board_id    INTEGER NOT NULL,
  title       TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL DEFAULT 'todo',
  assignee_id INTEGER,
  created_by  INTEGER NOT NULL REFERENCES users(id),
  due_date    TEXT,
  version     INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  FOREIGN KEY (board_id, project_id)    REFERENCES boards(id, project_id) ON DELETE CASCADE,
  FOREIGN KEY (board_id, status)        REFERENCES columns(board_id, status),
  FOREIGN KEY (project_id, assignee_id) REFERENCES memberships(project_id, user_id),
  CHECK (status IN ('todo', 'done') OR assignee_id IS NOT NULL)
);

CREATE TABLE comments (
  id         INTEGER PRIMARY KEY,
  task_id    INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  author_id  INTEGER NOT NULL REFERENCES users(id),
  body       TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  task_id    INTEGER,
  actor_id   INTEGER NOT NULL REFERENCES users(id),
  type       TEXT NOT NULL,
  payload    TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX idx_events_project ON events (project_id, id);
CREATE INDEX idx_tasks_project_status ON tasks (project_id, status);
CREATE INDEX idx_comments_task ON comments (task_id, id);
```

Cheile străine trebuie activate pe fiecare conexiune SQLite (`PRAGMA foreign_keys = ON`).

### Decizii

- **Sarcina nu are `column_id`.** Perechea (panou, stare) determină coloana, deci cele două nu se pot contrazice.
- **`events` servește și istoricul, și timpul real.** Modificarea și evenimentul se salvează în aceeași tranzacție. La reconectare, clientul trimite ultimul `id` văzut și primește evenimentele următoare.
- **`events.task_id` nu este cheie străină.** La ștergerea unei sarcini dispar comentariile ei, dar evenimentele rămân în istoricul proiectului.
- **Scoaterea unui membru** lasă fără responsabil sarcinile lui din „De făcut” și „Finalizat”. Serverul face asta în aceeași tranzacție, cu versiune nouă și eveniment pentru fiecare sarcină. Dacă are sarcini active, scoaterea este refuzată.
- **Versiunea se verifică în comanda de salvare:**

```sql
UPDATE tasks SET title = ?, version = version + 1
WHERE id = ? AND version = ?;
```

Zero rânduri modificate la o sarcină existentă înseamnă conflict de versiune, iar serverul răspunde 409.

### Protecția invariantelor

| Invariantă | Protecție |
|---|---|
| INV-1 tranziții permise | serverul; baza acceptă doar cele cinci stări |
| INV-2 versiune veche | condiția pe `version` din `UPDATE` |
| INV-3 acces doar pentru membri | serverul, pe baza `memberships` |
| INV-4 sarcina activă are responsabil | `CHECK` pe `tasks` |
| INV-5 responsabilul este membru | cheia străină către `memberships` |
| INV-6 cel puțin un manager | serverul, în tranzacție |
| INV-7 istoric complet | serverul: modificarea și evenimentul în aceeași tranzacție |

## 2. API

Toate adresele încep cu `/api`. „M” înseamnă doar managerul proiectului.

| Metodă și adresă | Rol | Ce face |
|---|---|---|
| `POST /auth/register` | – | creează un cont și autentifică utilizatorul |
| `POST /auth/login` | – | autentifică și setează cookie-ul de sesiune |
| `POST /auth/logout` | autentificat | încheie sesiunea |
| `GET /auth/me` | autentificat | utilizatorul curent |
| `GET /projects` | autentificat | proiectele utilizatorului |
| `POST /projects` | autentificat | creează un proiect; autorul devine manager |
| `GET /projects/:id` | membru | detaliile proiectului |
| `PATCH /projects/:id` | M | redenumește |
| `DELETE /projects/:id` | M | șterge |
| `GET /projects/:id/members` | membru | lista membrilor |
| `POST /projects/:id/members` | M | adaugă după email |
| `PATCH /projects/:id/members/:userId` | M | schimbă rolul |
| `DELETE /projects/:id/members/:userId` | M sau utilizatorul însuși | scoate din proiect, respectiv iese din proiect |
| `GET /projects/:id/boards` | membru | lista panourilor |
| `POST /projects/:id/boards` | M | creează un panou cu cele cinci coloane |
| `GET /boards/:id` | membru | coloanele, sarcinile și `lastEventId` |
| `PATCH /boards/:id/columns/:status` | M | redenumește sau mută o coloană |
| `GET /projects/:id/tasks` | membru | listă cu filtrare, ordonare și paginare |
| `POST /boards/:id/tasks` | membru | creează o sarcină |
| `GET /tasks/:id` | membru | detaliile sarcinii |
| `PATCH /tasks/:id` | membru, conform cerințelor | titlu, descriere, dată-limită, responsabil |
| `DELETE /tasks/:id?version=` | M | șterge |
| `POST /tasks/:id/transitions` | conform mașinii de stări | schimbă starea |
| `GET /tasks/:id/comments` | membru | lista comentariilor |
| `POST /tasks/:id/comments` | membru | adaugă un comentariu |
| `GET /projects/:id/history` | membru | istoricul, paginat |
| `GET /projects/:id/events` | membru | fluxul SSE |
| `GET /holidays?year=` | autentificat | sărbătorile legale, din serviciul extern sau simulator |

### Schimbarea stării

Starea se schimbă numai prin `/transitions`. `PATCH /tasks/:id` refuză câmpul `status`.

```json
{ "action": "request_changes", "version": 4, "reason": "Lipsesc testele" }
```

| `action` | Din | În |
|---|---|---|
| `start` | `todo` | `in_progress` |
| `block` | `in_progress` | `blocked` |
| `unblock` | `blocked` | `in_progress` |
| `submit` | `in_progress` | `in_review` |
| `approve` | `in_review` | `done` |
| `request_changes` | `in_review` | `in_progress` |
| `reopen` | `done` | `todo` |

### Versiunea

`PATCH`, `DELETE` și tranzițiile pe sarcini cer versiunea pe care o are clientul. Fără ea, răspunsul este 400. Dacă este veche, răspunsul este 409, cu varianta actuală a sarcinii în `details`.

### Editarea unei sarcini

`PATCH /tasks/:id` primește versiunea și câmpurile de schimbat. Câmpurile trimise cu valoarea pe care o au deja sunt ignorate, iar o cerere fără schimbări nu produce versiune nouă sau eveniment. Dacă măcar un câmp schimbat este interzis utilizatorului, toată cererea este refuzată cu 403, iar `details.fields` spune care.

Regulile pe câmpuri sunt în `shared/taskPermissions.js`, folosite de server ca să decidă și de interfață ca să afișeze doar ce e permis.

### Lista de sarcini

`GET /projects/:id/tasks` întoarce `{ tasks, page, pageSize, total }`.

| Parametru | Valori |
|---|---|
| `boardId` | id-ul panoului |
| `status` | una dintre cele cinci stări |
| `assigneeId` | id-ul responsabilului sau `none` |
| `q` | text căutat în titlu |
| `dueFrom`, `dueTo` | interval pentru data-limită, `AAAA-LL-ZZ` |
| `sort` | `createdAt` (implicit), `updatedAt`, `dueDate`, `title` |
| `order` | `asc` (implicit), `desc` |
| `page`, `pageSize` | implicit 1 și 20; maximum 100 pe pagină |

La valori egale, ordinea este fixată de `id`, ca aceeași sarcină să nu apară pe două pagini. Sarcinile fără dată-limită sunt ultimele, în ambele ordini.

**Limite:** căutarea nu ține cont de majuscule doar pentru literele fără diacritice. Dacă apar sarcini noi în timp ce utilizatorul trece de la o pagină la alta, conținutul paginilor se poate deplasa.

### Erori

```json
{ "error": { "code": "VERSION_CONFLICT", "message": "Sarcina a fost modificată între timp.", "details": {} } }
```

| Status | Când |
|---|---|
| 400 | date invalide |
| 401 | utilizator neautentificat |
| 403 | membru fără dreptul necesar |
| 404 | resursa nu există sau utilizatorul nu este în proiect |
| 409 | versiune veche, tranziție nepermisă sau altă regulă încălcată |

Cine nu este în proiect primește 404, nu 403, ca să nu afle că proiectul există.

### Accesul la proiect

Toate verificările trec prin `server/src/projects/access.js`: întâi apartenența la proiect (404), apoi rolul (403). La scrieri, verificarea se face în aceeași tranzacție cu modificarea, deci folosește rolul actual, nu pe cel de la începutul cererii.

Tranzacțiile de scriere se execută pe rând, printr-o coadă ținută în procesul serverului. De exemplu, dacă doi manageri se retrogradează reciproc în același timp, a doua cerere vede rezultatul primei și este refuzată.

**Limite:** coada funcționează pentru un singur proces de server. Un manager poate afla dacă un email are cont, încercând să-l adauge în proiect.

### Autentificare

Sesiunea este ținută într-un cookie `HttpOnly`, `SameSite=Lax`, valabil 7 zile. Când aplicația rulează prin HTTPS, `COOKIE_SECURE=true` îl marchează și `Secure`. În bază se păstrează numai hash-ul tokenului, iar logout-ul șterge sesiunea de pe server. `EventSource` trimite cookie-ul automat, dar nu permite un header `Authorization`.

Parolele au între 8 și 128 de caractere și se păstrează ca hash `scrypt`, cu salt propriu. La login, răspunsul este același pentru parolă greșită și pentru email inexistent.

Interfața și API-ul au aceeași origine, deci serverul nu trimite headere CORS. În dezvoltare, Vite redirecționează `/api` către server.

**Limite:** încercările repetate de parolă nu sunt blocate. La crearea contului, mesajul „există deja un cont” arată că emailul este folosit.

## 3. Timp real

Modificările pleacă de la client prin REST. Serverul le anunță prin SSE. Alegerea este justificată în [ADR-001](adr/001-rtm-sse.md).

```mermaid
sequenceDiagram
    participant A as Ana
    participant S as Server
    participant D as SQLite
    participant M as Mihai
    M->>S: GET /boards/1
    S-->>M: sarcini + lastEventId 57
    M->>S: GET /projects/1/events?after=57
    A->>S: POST /tasks/9/transitions
    S->>D: tranzacție: sarcina + evenimentul 58
    S-->>A: 200, versiunea nouă
    S-->>M: id 58, sarcina actualizată
    Note over M,S: conexiunea se rupe, apar 59 și 60
    M->>S: reconectare cu Last-Event-ID 58
    S->>D: evenimentele cu id > 58
    S-->>M: 59, 60
```

- Evenimentul se trimite numai după ce tranzacția a reușit.
- La prima conectare, clientul pornește de la `lastEventId` primit odată cu panoul. La reconectare, headerul `Last-Event-ID` are prioritate față de `after`.
- Interfața ignoră un eveniment a cărui versiune de sarcină nu este mai nouă decât cea afișată.
- Serverul închide conexiunile unui utilizator când acesta este scos din proiect sau când îi expiră ori i se încheie sesiunea.
