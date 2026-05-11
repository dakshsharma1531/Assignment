const path = require('path');
const fs = require('fs');

const dbPath = process.env.DATABASE_PATH || path.join(__dirname, '..', 'data', 'app.json');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const emptyState = {
  counters: { users: 0, projects: 0, tasks: 0 },
  users: [],
  projects: [],
  projectMembers: [],
  tasks: []
};

function loadState() {
  if (!fs.existsSync(dbPath)) return structuredClone(emptyState);
  const parsed = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
  return {
    ...structuredClone(emptyState),
    ...parsed,
    counters: { ...emptyState.counters, ...(parsed.counters || {}) }
  };
}

let state = loadState();

function save() {
  fs.writeFileSync(dbPath, JSON.stringify(state, null, 2));
}

function nextId(collection) {
  state.counters[collection] += 1;
  return state.counters[collection];
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function publicUser(user) {
  if (!user) return null;
  const { password_hash, ...safeUser } = user;
  return safeUser;
}

function createUser({ name, email, passwordHash, role }) {
  const cleanEmail = normalizeEmail(email);
  if (state.users.some((user) => user.email === cleanEmail)) {
    const error = new Error('That email is already registered.');
    error.code = 'DUPLICATE_EMAIL';
    throw error;
  }

  const user = {
    id: nextId('users'),
    name: String(name).trim(),
    email: cleanEmail,
    password_hash: passwordHash,
    role,
    created_at: new Date().toISOString()
  };
  state.users.push(user);
  save();
  return publicUser(user);
}

function getUserById(id) {
  return publicUser(state.users.find((user) => user.id === Number(id)));
}

function getUserWithPassword(email) {
  return state.users.find((user) => user.email === normalizeEmail(email));
}

function getAllUsers() {
  return state.users.map(publicUser).sort((a, b) => a.name.localeCompare(b.name));
}

function createProject({ name, description, ownerId, dueDate, memberIds }) {
  const project = {
    id: nextId('projects'),
    name: String(name).trim(),
    description: String(description || '').trim(),
    owner_id: Number(ownerId),
    due_date: dueDate || null,
    created_at: new Date().toISOString()
  };
  state.projects.push(project);

  const ids = new Set([Number(ownerId), ...memberIds.map(Number)]);
  for (const userId of ids) addProjectMember(project.id, userId, false);
  save();
  return project.id;
}

function addProjectMember(projectId, userId, persist = true) {
  const project = state.projects.find((item) => item.id === Number(projectId));
  const user = state.users.find((item) => item.id === Number(userId));
  if (!project || !user) throw new Error('Project or user not found.');

  const exists = state.projectMembers.some((item) => item.project_id === project.id && item.user_id === user.id);
  if (!exists) {
    state.projectMembers.push({ project_id: project.id, user_id: user.id, created_at: new Date().toISOString() });
  }
  if (persist) save();
}

function removeProjectMember(projectId, userId) {
  state.projectMembers = state.projectMembers.filter((item) => !(item.project_id === Number(projectId) && item.user_id === Number(userId)));
  for (const task of state.tasks) {
    if (task.project_id === Number(projectId) && task.assigned_to === Number(userId)) task.assigned_to = null;
  }
  save();
}

function canAccessProject(user, projectId) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  return state.projectMembers.some((item) => item.project_id === Number(projectId) && item.user_id === user.id);
}

function getProject(projectId) {
  const project = state.projects.find((item) => item.id === Number(projectId));
  if (!project) return null;
  return { ...project, owner_name: getUserById(project.owner_id)?.name || 'Unknown' };
}

function getVisibleProjects(user) {
  const visible = user.role === 'admin'
    ? state.projects
    : state.projects.filter((project) => canAccessProject(user, project.id));

  return visible
    .map((project) => {
      const tasks = state.tasks.filter((task) => task.project_id === project.id);
      return {
        ...project,
        owner_name: getUserById(project.owner_id)?.name || 'Unknown',
        member_count: state.projectMembers.filter((item) => item.project_id === project.id).length,
        task_count: tasks.length,
        done_count: tasks.filter((task) => task.status === 'done').length
      };
    })
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
}

function getProjectMembers(projectId) {
  return state.projectMembers
    .filter((item) => item.project_id === Number(projectId))
    .map((item) => getUserById(item.user_id))
    .filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name));
}

function getTaskById(taskId) {
  return state.tasks.find((task) => task.id === Number(taskId)) || null;
}

function getProjectTasks(projectId) {
  const statusOrder = { todo: 1, in_progress: 2, done: 3 };
  const priorityOrder = { high: 1, medium: 2, low: 3 };
  return state.tasks
    .filter((task) => task.project_id === Number(projectId))
    .map((task) => ({
      ...task,
      assignee_name: getUserById(task.assigned_to)?.name || null,
      creator_name: getUserById(task.created_by)?.name || 'Unknown'
    }))
    .sort((a, b) => {
      const statusDiff = statusOrder[a.status] - statusOrder[b.status];
      if (statusDiff) return statusDiff;
      const priorityDiff = priorityOrder[a.priority] - priorityOrder[b.priority];
      if (priorityDiff) return priorityDiff;
      return String(a.due_date || '9999-12-31').localeCompare(String(b.due_date || '9999-12-31'));
    });
}

function createTask({ projectId, title, description, assignedTo, status, priority, dueDate, createdBy }) {
  const task = {
    id: nextId('tasks'),
    project_id: Number(projectId),
    title: String(title).trim(),
    description: String(description || '').trim(),
    assigned_to: assignedTo ? Number(assignedTo) : null,
    status,
    priority,
    due_date: dueDate || null,
    created_by: Number(createdBy),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };
  state.tasks.push(task);
  save();
  return task;
}

function updateTask(taskId, updates) {
  const task = getTaskById(taskId);
  if (!task) return null;
  Object.assign(task, updates, { updated_at: new Date().toISOString() });
  save();
  return task;
}

function deleteTask(taskId) {
  const task = getTaskById(taskId);
  state.tasks = state.tasks.filter((item) => item.id !== Number(taskId));
  save();
  return task;
}

function isProjectMember(projectId, userId) {
  return state.projectMembers.some((item) => item.project_id === Number(projectId) && item.user_id === Number(userId));
}

function getDashboard(user) {
  const today = new Date().toISOString().slice(0, 10);
  const visibleProjectIds = new Set(getVisibleProjects(user).map((project) => project.id));
  const tasks = state.tasks.filter((task) => {
    if (!visibleProjectIds.has(task.project_id)) return false;
    return user.role === 'admin' || task.assigned_to === user.id;
  });

  const stats = {
    total: tasks.length,
    todo: tasks.filter((task) => task.status === 'todo').length,
    inProgress: tasks.filter((task) => task.status === 'in_progress').length,
    done: tasks.filter((task) => task.status === 'done').length,
    overdue: tasks.filter((task) => task.status !== 'done' && task.due_date && task.due_date < today).length
  };

  const upcoming = tasks
    .filter((task) => task.status !== 'done')
    .map((task) => ({
      ...task,
      project_name: getProject(task.project_id)?.name || 'Unknown project',
      assignee_name: getUserById(task.assigned_to)?.name || null
    }))
    .sort((a, b) => String(a.due_date || '9999-12-31').localeCompare(String(b.due_date || '9999-12-31')))
    .slice(0, 8);

  return { stats, upcoming };
}

module.exports = {
  normalizeEmail,
  createUser,
  getUserById,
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
};
