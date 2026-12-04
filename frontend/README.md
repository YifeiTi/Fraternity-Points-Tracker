# Event Point Tracker frontend

The active application is React + Vite in `src/`. From this directory in PowerShell:

```powershell
npm.cmd ci
npm.cmd run dev
```

Open [the demo](http://127.0.0.1:5173). Choose a fictional member or officer account.
Demo state is in memory and resets on a browser refresh. No backend is required.

```powershell
npm.cmd test
npm.cmd run build
```

The [root README](../README.md) covers real API mode, Cognito integration,
configuration, and the retained legacy Next.js files. `.env.example` contains only
public build settings. Authentication is isolated in `src/auth.ts`; API interfaces,
the HTTP adapter, and demo behavior live in `src/types.ts` and `src/api/`.

`app/`, `lib/`, and the old Next-related configs are inactive reference material.
The Vite config ignores the legacy PostCSS config, and TypeScript checks only the
active `src/` tree and Vite config.
