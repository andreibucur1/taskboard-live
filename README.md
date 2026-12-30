# taskboard-live

Panou colaborativ de proiect, cu actualizare în timp real. Proiect la Tehnologii Web 2026–2027, tema 2, pachetele **RTM** și **STA**.

**Stadiu:** M2, în lucru. API-ul pentru conturi, proiecte, membri, panouri și sarcini este gata. Urmează schimbarea stărilor, timpul real și interfața.

## Echipa

- Andrei Bucur ([andreibucur1](https://github.com/andreibucur1))
- Budea Eduard-Andrei ([Budea-Eduard-Andrei](https://github.com/Budea-Eduard-Andrei))
- Toma Balca ([TomaBalca](https://github.com/TomaBalca))

## Pornire

Ai nevoie de Node.js 22.12 sau mai nou. **Pe Windows, din seria 24 folosește 24.24 sau mai nou:** cu 24.15.0, procesul s-a oprit uneori brusc în timpul testelor (cod `0xC0000409`).

```
npm install
npm run dev
```

Interfața este la http://localhost:5173, iar serverul la http://localhost:3000. Baza de date se creează singură în `data/`.

Configurarea este opțională: copiază `.env.example` ca `.env` și modifică valorile. Dacă schimbi portul serverului, schimbă-l și în `client/vite.config.js`.

## Comenzi

| Comandă | Ce face |
|---|---|
| `npm run dev` | pornește serverul și interfața pentru dezvoltare |
| `npm test` | rulează testele |
| `npm run test:coverage` | rulează testele și scrie raportul de coverage în `coverage/` |
| `npm run build` | construiește interfața pentru producție |
| `npm start` | pornește serverul, care livrează și interfața construită |

## Structură

| Folder | Conținut |
|---|---|
| `server/` | API-ul Express, conexiunea la SQLite, migrările |
| `client/` | interfața React |
| `shared/` | mașina de stări, folosită de server și de interfață |
| `docs/` | cerințe, arhitectură, decizii, plan de teste |

## Documentație

- [Cerințe](docs/requirements.md)
- [Arhitectură](docs/architecture.md)
- [ADR-001: SSE pentru timp real](docs/adr/001-rtm-sse.md)
- [ADR-002: mașina de stări](docs/adr/002-sta-masina-de-stari.md)
- [Capacitate](docs/capacity.md)
- [Plan de teste](docs/testing.md)
