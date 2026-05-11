require('dotenv').config();
const express = require('express');
const session = require('express-session');
const flash = require('connect-flash');
const methodOverride = require('method-override');
const bcrypt = require('bcryptjs');
const expressLayouts = require('express-ejs-layouts');
const path = require('path');

const {
  normalizeEmail,
  createUser,
  getUserWithPassword,
  getAllUsers,
  createProject,
  addProjectMember,
  removeProjectMember,
  getVisibleProjects,
  canAccessProject,
  getProject,
  getProjectMembers,
  getProjectTasks,
  getTaskById,
  createTask,
  updateTask,
  deleteTask,
  isProjectMember,
  getDashboard
} = require('./db');
const { attachLocals, requireAuth, requireAdmin } = require('./middleware');

const app = express();
const PORT = process.env.PORT || 3000;

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(expressLayouts);
app.set('layout', 'layout');

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(methodOverride('_method'));
app.use(express.static(path.join(__dirname, '..', 'public')));
app.use(session({
  secret: process.env.SESSION_SECRET || 'dev-secret-change-me',
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', maxAge: 1000 * 60 * 60 * 8 }
}));
app.use(flash());
app.use(attachLocals);

const statuses = ['todo', 'in_progress', 'done'];
const priorities = ['low', 'medium', 'high'];

function wantsJson(req) {
  return req.path.startsWith('/api') || req.accepts(['html', 'json']) === 'json';
}

function handleError(req, res, message, redirectTo = 'back', status = 400) {
  if (wantsJson(req)) return res.status(status).json({ error: message });
  req.flash('error', message);
  return res.redirect(redirectTo === 'back' ? (req.get('Referer') || '/dashboard') : redirectTo);
}

function validateText(value, min, label) {
  const text = String(value || '').trim();
  if (text.length < min) throw new Error(`${label} must be at least ${min} characters.`);
  return text;
}

function publicUser(user) {
  return user && { id: user.id, name: user.name, email: user.email, role: user.role };
}

app.get('/', (req, res) => {
  res.redirect(req.user ? '/dashboard' : '/login');
});

app.get('/signup', (req, res) => res.render('auth/signup', { title: 'Sign up' }));

app.post('/signup', async (req, res) => {
  try {
    const name = validateText(req.body.name, 2, 'Name');
    const email = normalizeEmail(req.body.email);
    const password = String(req.body.password || '');
    const role = req.body.role === 'admin' ? 'admin' : 'member';

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a valid email address.');
    if (password.length < 8) throw new Error('Password must be at least 8 characters.');

    const passwordHash = await bcrypt.hash(password, 10);
    const user = createUser({ name, email, passwordHash, role });

    req.session.userId = user.id;
    req.flash('success', 'Account created. Welcome in.');
    res.redirect('/dashboard');
  } catch (error) {
    const message = error.code === 'DUPLICATE_EMAIL' ? 'That email is already registered.' : error.message;
    handleError(req, res, message, '/signup');
  }
});

app.get('/login', (req, res) => res.render('auth/login', { title: 'Login' }));

app.post('/login', async (req, res) => {
  const user = getUserWithPassword(req.body.email);
  const passwordOk = user && await bcrypt.compare(String(req.body.password || ''), user.password_hash);
  if (!passwordOk) return handleError(req, res, 'Invalid email or password.', '/login', 401);

  req.session.userId = user.id;
  req.flash('success', `Welcome back, ${user.name}.`);
  res.redirect('/dashboard');
});

app.post('/logout', (req, res) => {
  req.session.destroy(() => res.redirect('/login'));
});

app.get('/dashboard', requireAuth, (req, res) => {
  const dashboard = getDashboard(req.user);
  const projects = getVisibleProjects(req.user);
  res.render('dashboard', { title: 'Dashboard', dashboard, projects });
});

app.get('/projects/new', requireAuth, requireAdmin, (req, res) => {
  const members = getAllUsers();
  res.render('projects/new', { title: 'New project', members });
});

app.post('/projects', requireAuth, requireAdmin, (req, res) => {
  try {
    const name = validateText(req.body.name, 3, 'Project name');
    const description = String(req.body.description || '').trim();
    const dueDate = req.body.due_date || null;
    const selectedMembers = Array.isArray(req.body.members) ? req.body.members : [req.body.members].filter(Boolean);

    const projectId = createProject({
      name,
      description,
      ownerId: req.user.id,
      dueDate,
      memberIds: selectedMembers
    });
    req.flash('success', 'Project created.');
    res.redirect(`/projects/${projectId}`);
  } catch (error) {
    handleError(req, res, error.message, '/projects/new');
  }
});

app.get('/projects/:id', requireAuth, (req, res) => {
  const projectId = Number(req.params.id);
  if (!canAccessProject(req.user, projectId)) return handleError(req, res, 'Project not found or access denied.', '/dashboard', 404);

  const project = getProject(projectId);
  const members = getProjectMembers(projectId);
  const tasks = getProjectTasks(projectId);
  const allUsers = req.user.role === 'admin'
    ? getAllUsers()
    : members;

  res.render('projects/show', { title: project.name, project, members, tasks, allUsers, statuses, priorities });
});

app.post('/projects/:id/members', requireAuth, requireAdmin, (req, res) => {
  const projectId = Number(req.params.id);
  const userId = Number(req.body.user_id);
  if (!getProject(projectId)) return handleError(req, res, 'Project not found.', '/dashboard', 404);
  addProjectMember(projectId, userId);
  req.flash('success', 'Member added to project.');
  res.redirect(`/projects/${projectId}`);
});

app.delete('/projects/:projectId/members/:userId', requireAuth, requireAdmin, (req, res) => {
  const projectId = Number(req.params.projectId);
  const userId = Number(req.params.userId);
  const project = getProject(projectId);
  if (!project || project.owner_id === userId) return handleError(req, res, 'Project owner cannot be removed.', `/projects/${projectId}`);
  removeProjectMember(projectId, userId);
  req.flash('success', 'Member removed.');
  res.redirect(`/projects/${projectId}`);
});

app.post('/projects/:id/tasks', requireAuth, (req, res) => {
  const projectId = Number(req.params.id);
  if (!canAccessProject(req.user, projectId)) return handleError(req, res, 'Access denied.', '/dashboard', 403);

  try {
    const title = validateText(req.body.title, 3, 'Task title');
    const description = String(req.body.description || '').trim();
    const assignedTo = req.body.assigned_to ? Number(req.body.assigned_to) : null;
    const status = statuses.includes(req.body.status) ? req.body.status : 'todo';
    const priority = priorities.includes(req.body.priority) ? req.body.priority : 'medium';
    const dueDate = req.body.due_date || null;

    if (assignedTo) {
      if (!isProjectMember(projectId, assignedTo)) throw new Error('Assignee must be a member of this project.');
    }

    createTask({ projectId, title, description, assignedTo, status, priority, dueDate, createdBy: req.user.id });

    req.flash('success', 'Task created.');
    res.redirect(`/projects/${projectId}`);
  } catch (error) {
    handleError(req, res, error.message, `/projects/${projectId}`);
  }
});

app.patch('/tasks/:id', requireAuth, (req, res) => {
  const task = getTaskById(Number(req.params.id));
  if (!task || !canAccessProject(req.user, task.project_id)) return handleError(req, res, 'Task not found or access denied.', '/dashboard', 404);

  const canEditAll = req.user.role === 'admin';
  const status = statuses.includes(req.body.status) ? req.body.status : task.status;
  const assignedTo = canEditAll && req.body.assigned_to ? Number(req.body.assigned_to) : task.assigned_to;
  const priority = canEditAll && priorities.includes(req.body.priority) ? req.body.priority : task.priority;
  const dueDate = canEditAll ? (req.body.due_date || null) : task.due_date;
  const title = canEditAll && req.body.title ? validateText(req.body.title, 3, 'Task title') : task.title;
  const description = canEditAll ? String(req.body.description || '') : task.description;

  updateTask(task.id, { title, description, assigned_to: assignedTo, status, priority, due_date: dueDate });

  req.flash('success', 'Task updated.');
  res.redirect(`/projects/${task.project_id}`);
});

app.delete('/tasks/:id', requireAuth, requireAdmin, (req, res) => {
  const task = getTaskById(Number(req.params.id));
  if (!task) return handleError(req, res, 'Task not found.', '/dashboard', 404);
  deleteTask(task.id);
  req.flash('success', 'Task deleted.');
  res.redirect(`/projects/${task.project_id}`);
});

app.get('/api/dashboard', requireAuth, (req, res) => {
  res.json(getDashboard(req.user));
});

app.get('/api/projects', requireAuth, (req, res) => {
  res.json(getVisibleProjects(req.user));
});

app.get('/api/projects/:id/tasks', requireAuth, (req, res) => {
  const projectId = Number(req.params.id);
  if (!canAccessProject(req.user, projectId)) return res.status(403).json({ error: 'Access denied.' });
  res.json(getProjectTasks(projectId));
});

app.use((req, res) => {
  res.status(404).render('not-found', { title: 'Not found' });
});

app.listen(PORT, () => {
  console.log(`Team Task Manager running on http://localhost:${PORT}`);
});
