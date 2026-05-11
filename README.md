# Team Task Manager

A full-stack assignment project where users can create projects, assign tasks, track progress, and use role-based access control for Admin and Member users.

## Features

- Signup and login with hashed passwords
- Admin and Member roles
- Project creation and team membership management
- Task creation, assignment, priority, due date, and status tracking
- Dashboard with total, todo, in-progress, completed, and overdue tasks
- REST endpoints for dashboard, projects, and project tasks
- File-backed NoSQL document database with project, team, and task relationships

## Tech Stack

- Node.js
- Express
- EJS
- File-backed JSON document database
- Express sessions

## Run Locally

```bash
npm install
npm run seed
npm start
```

Open `http://localhost:3000`.

Demo accounts after seeding:

- `admin@example.com` / `Password123!`
- `member@example.com` / `Password123!`
- `neha@example.com` / `Password123!`

## REST API

The API requires an authenticated session.

- `GET /api/dashboard`
- `GET /api/projects`
- `GET /api/projects/:id/tasks`

## Role Rules

- Admins can create projects, add or remove project members, assign tasks, edit task details, and delete tasks.
- Members can view projects where they are team members, create tasks in those projects, and update task status.

## Railway Deployment

1. Push this folder to a GitHub repository.
2. Create a new Railway project from the GitHub repo.
3. Add environment variables:
   - `SESSION_SECRET`: any long random string
   - `DATABASE_PATH`: `./data/app.json`
4. Railway should detect Node.js and run `npm install`.
5. Set the start command to:

```bash
npm start
```

6. After deployment, open Railway's shell or run locally before pushing to seed demo data:

```bash
npm run seed
```

For a production demo, create accounts through the signup page or run the seed command once in the Railway environment.
