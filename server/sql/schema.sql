-- Run this whole file in Supabase Dashboard -> SQL Editor -> New query -> Run

create extension if not exists "pgcrypto";

-- ============ USERS ============
create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  username varchar(30) unique not null,
  email varchar(255) unique not null,
  password_hash text not null,
  avatar_color varchar(7) default '#26417A',
  created_at timestamptz default now()
);

-- ============ PROJECTS ============
create table if not exists projects (
  id uuid primary key default gen_random_uuid(),
  name varchar(120) not null,
  description text default '',
  owner_id uuid not null references users(id) on delete cascade,
  created_at timestamptz default now()
);

-- ============ PROJECT MEMBERS ============
-- Who belongs to a project. The owner is also added here with role='owner'.
create table if not exists project_members (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  role varchar(20) not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz default now(),
  unique(project_id, user_id)
);

create index if not exists idx_members_project on project_members(project_id);
create index if not exists idx_members_user on project_members(user_id);

-- ============ COLUMNS (board lanes: To Do / In Progress / Done, etc.) ============
create table if not exists columns (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  name varchar(60) not null,
  position int not null default 0,
  created_at timestamptz default now()
);

create index if not exists idx_columns_project on columns(project_id);

-- ============ TASKS (cards) ============
create table if not exists tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  column_id uuid not null references columns(id) on delete cascade,
  ticket_no int not null,              -- per-project sequential number, e.g. #14
  title varchar(200) not null,
  description text default '',
  priority varchar(10) not null default 'medium' check (priority in ('low', 'medium', 'high')),
  assignee_id uuid references users(id) on delete set null,
  due_date date,
  position int not null default 0,
  created_by uuid not null references users(id) on delete cascade,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create index if not exists idx_tasks_project on tasks(project_id);
create index if not exists idx_tasks_column on tasks(column_id);
create index if not exists idx_tasks_assignee on tasks(assignee_id);

-- ============ COMMENTS ============
create table if not exists comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references tasks(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  content text not null,
  created_at timestamptz default now()
);

create index if not exists idx_comments_task on comments(task_id);

-- ============ NOTIFICATIONS ============
create table if not exists notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,      -- who receives it
  actor_id uuid references users(id) on delete set null,             -- who caused it
  type varchar(30) not null,             -- 'assigned' | 'comment' | 'invited' | 'moved'
  message text not null,
  project_id uuid references projects(id) on delete cascade,
  task_id uuid references tasks(id) on delete cascade,
  is_read boolean default false,
  created_at timestamptz default now()
);

create index if not exists idx_notifications_user on notifications(user_id, is_read);

-- Note: We are NOT using Supabase Auth or Row Level Security here.
-- The Express server uses the service_role key and enforces all access
-- rules itself (via JWT auth middleware + membership checks).
