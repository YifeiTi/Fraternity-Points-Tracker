# Event Point Tracker frontend

The active application is React + Vite in `src/`. From this directory in PowerShell:

```powershell
npm.cmd ci
npm.cmd run dev
```

Open [the demo](http://127.0.0.1:5173). Choose a fictional member or officer account.
Demo state is in memory and resets on a browser refresh. No backend is required.
As Alex, open Officer tools and select an event and active members under Record
attendance. Previously recorded attendees remain checked. As a member, view the
resulting attendance under Events. Point awards remain a separate officer action.

```powershell
npm.cmd test
npm.cmd run build
```

The [root README](../README.md) covers real API mode, Cognito integration,
configuration, and backend integration boundaries. `.env.example` contains only
public build settings. Authentication is isolated in `src/auth.ts`; API interfaces,
the HTTP adapter, and demo behavior live in `src/types.ts` and `src/api/`.

The inactive Next.js implementation and starter assets have been removed.
TypeScript checks `src/` and the Vite configuration.
