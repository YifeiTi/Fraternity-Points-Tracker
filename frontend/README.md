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
resulting attendance under Point history. Each recorded event attendance immediately
counts as one point in totals, history, and rankings; recording the same attendance
again does not add another point. The demo starts at zero points for every member.
Point history shows event attendance, and Officer tools has no manual points form.

The frontend has Events, Point history, Leaderboard, and Officer tools. Event
creation includes capacity (use 2 for the RFC demo). Event responses contain only
event information; there are no attendance-count fields or member attendance
badges, Overview dashboard, semester filters, or detailed officer member lookup.
Add/inactivate member forms remain because they are in the RFC summary.

Real backend persistence remains unfinished. Registration, FIFO waitlisting,
promotion, and email are still required for the RFC demo and remain student-owned
integration work. They are not implemented by the browser mock. See
[`docs/API.md`](../docs/API.md).

```powershell
npm.cmd test
npm.cmd run build
```

The [root README](../README.md) covers real API mode, Cognito integration,
configuration, and backend integration boundaries. `.env.example` contains only
public build settings. Authentication is isolated in `src/auth.ts`; API interfaces,
the HTTP adapter, and demo behavior live in `src/types.ts` and `src/api/`.

The static Vite build remains suitable for S3/CloudFront; the HTTP adapter and
Cognito auth interface remain available for API Gateway and the ECS backend.

The inactive Next.js implementation and starter assets have been removed.
TypeScript checks `src/` and the Vite configuration.
