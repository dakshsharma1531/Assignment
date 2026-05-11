const { getUserById } = require('./db');

function attachLocals(req, res, next) {
  const userId = req.session.userId;
  req.user = userId ? getUserById(userId) : null;
  res.locals.currentUser = req.user;
  res.locals.messages = {
    error: req.flash('error'),
    success: req.flash('success')
  };
  res.locals.path = req.path;
  next();
}

function requireAuth(req, res, next) {
  if (!req.user) {
    req.flash('error', 'Please log in to continue.');
    return res.redirect('/login');
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    req.flash('error', 'Only admins can perform that action.');
    return res.redirect('/dashboard');
  }
  next();
}

module.exports = { attachLocals, requireAuth, requireAdmin };
