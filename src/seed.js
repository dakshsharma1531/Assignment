require('dotenv').config();
const bcrypt = require('bcryptjs');
const {
  createUser,
  getUserWithPassword,
  createProject,
  getVisibleProjects,
  createTask
} = require('./db');

const passwordHash = bcrypt.hashSync('Password123!', 10);

function ensureUser(name, email, role) {
  const existing = getUserWithPassword(email);
  if (existing) return existing;
  return createUser({ name, email, passwordHash, role });
}

const admin = ensureUser('Aarav Admin', 'admin@example.com', 'admin');
const maya = ensureUser('Maya Member', 'member@example.com', 'member');
const neha = ensureUser('Neha Member', 'neha@example.com', 'member');

const exists = getVisibleProjects(admin).some((project) => project.name === 'Website Relaunch');
if (!exists) {
  const projectId = createProject({
    name: 'Website Relaunch',
    description: 'Refresh the marketing site, onboarding pages, and internal QA checklist.',
    ownerId: admin.id,
    dueDate: '2026-06-15',
    memberIds: [maya.id, neha.id]
  });

  createTask({
    projectId,
    title: 'Create wireframes',
    description: 'Draft core dashboard and project screens.',
    assignedTo: maya.id,
    status: 'done',
    priority: 'high',
    dueDate: '2026-05-18',
    createdBy: admin.id
  });
  createTask({
    projectId,
    title: 'Build task API',
    description: 'Add create, assign, and status update endpoints.',
    assignedTo: neha.id,
    status: 'in_progress',
    priority: 'high',
    dueDate: '2026-05-24',
    createdBy: admin.id
  });
  createTask({
    projectId,
    title: 'QA overdue reports',
    description: 'Verify dashboard overdue counts and filters.',
    assignedTo: maya.id,
    status: 'todo',
    priority: 'medium',
    dueDate: '2026-05-28',
    createdBy: admin.id
  });
}

console.log('Seeded demo accounts: admin@example.com / member@example.com / neha@example.com with password Password123!');
