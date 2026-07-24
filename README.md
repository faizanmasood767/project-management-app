# ProjectHub — Collaborative Project Management Tool

Built for CodeAlpha Full Stack Development Internship — Task 3.

**Stack:** Express.js + Socket.io (backend) + Supabase/Postgres (database) + Bootstrap 5 + vanilla JS (frontend), with JWT authentication.

## Features
- **Auth**: register / log in (JWT, bcrypt-hashed passwords)
- **Projects**: create projects, add members by username, delete project (owner only)
- **Boards**: Trello-style columns (To Do / In Progress / Done by default — add or remove your own)
- **Tasks**: create, edit, assign to a member, set priority & due date, drag-and-drop between columns, delete
- **Comments**: threaded discussion on every task
- **Notifications**: in-app bell with unread badge — fires when you're assigned a task, someone comments on your task, or you're added to a project
- **Real-time**: all of the above sync live across every open browser tab via WebSockets (Socket.io) — no refresh needed

## Project structure
```
project-hub/
  server/
    src/
      config/         Supabase client + Socket.io singleton
      middleware/      JWT auth middleware
      controllers/     auth, projects, columns, tasks, comments, notifications
      routes/
      index.js         Express + HTTP + Socket.io server
    sql/schema.sql      Run this in Supabase to create your tables
    .env.example
  client/
    dashboard.html      Project list
    board.html           Kanban board (columns, task cards, drag & drop)
    login.html / register.html
    css/style.css        Bootstrap 5, re-themed ("Foreman" palette)
    js/                  config.js, api.js, ui.js, auth.js, dashboard.js, board.js
```

## Setup

### 1. Create a Supabase project
1. https://supabase.com → new project.
2. **SQL Editor → New query** → paste `server/sql/schema.sql` → Run.
   This creates `users`, `projects`, `project_members`, `columns`, `tasks`, `comments`, `notifications`.
3. **Project Settings → API** → copy your **Project URL** and **service_role key** (not `anon`).

### 2. Backend
```bash
cd server
cp .env.example .env
# fill in SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, JWT_SECRET, and CLIENT_ORIGIN
npm install
npm run dev
```
Runs the API + WebSocket server at `http://localhost:5000`.

### 3. Frontend
```bash
cd client
npx serve .
```
Open the URL it gives you. If your API runs elsewhere, update `API_BASE` and `SOCKET_URL` in `client/js/config.js`.

### 4. Try the real-time features
Open the app in two browser windows (or one normal + one incognito) logged in as two different users who are both members of the same project. Move a task, add a comment, or assign someone in one window — watch it update instantly in the other, and check the notification bell.

## API overview

| Method | Route | Description |
|---|---|---|
| POST | /api/auth/register, /login | Auth |
| GET | /api/auth/search-users?q= | Find users (autocomplete) |
| GET/POST | /api/projects | List / create projects |
| GET | /api/projects/:id | Full board (project, columns, tasks, members) |
| DELETE | /api/projects/:id | Delete project (owner only) |
| POST | /api/projects/:id/members | Add member by username (owner only) |
| POST | /api/projects/:id/columns | Add column |
| DELETE | /api/columns/:id | Delete column (cascades its tasks) |
| POST | /api/projects/:id/tasks | Create task |
| PUT | /api/tasks/:id | Edit task |
| PUT | /api/tasks/:id/move | Drag & drop reorder / recolumn |
| DELETE | /api/tasks/:id | Delete task |
| GET/POST | /api/tasks/:id/comments | Comment thread |
| GET | /api/notifications | Your notifications |
| PUT | /api/notifications/read-all | Mark all as read |

**WebSocket events** (Socket.io): `task:created`, `task:updated`, `task:moved`, `task:deleted`, `column:created`, `column:deleted`, `comment:created`, `notification`. Clients join a `project:<id>` room per open board and a `user:<id>` room for personal notifications.

## Design notes
- Same custom-JWT approach as the earlier social app, for consistency and full visibility into the auth flow.
- No Row Level Security — the Express server (service_role key) enforces every permission check (membership, ownership) itself.
- After any board mutation, the client re-fetches the board rather than patching state locally piece-by-piece. This trades a little network chatter for a UI that's always provably consistent — a reasonable choice at this scale, and the WebSocket events are what make that refetch feel instant across every connected client.
