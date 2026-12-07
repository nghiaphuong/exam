const path = require('path');
const express = require('express');
const compression = require('compression');
const cookieParser = require('cookie-parser');
const config = require('./src/config');
const db = require('./src/db');
const content = require('./src/content');
const { attachUser } = require('./src/auth');

const app = express();
app.set('trust proxy', 1);
app.use(compression());
app.use(express.json({ limit: '4mb' }));
app.use(cookieParser());
app.use(attachUser);
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
});
// Basic CSRF protection for the JSON API: state-changing requests must carry the custom header.
app.use('/api', (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || req.get('x-exam') === '1') return next();
  res.status(403).json({ error: 'Forbidden' });
});
app.get('/healthz', (req, res) => res.json({ ok: true, db: db.driver() }));
app.use('/api/admin', require('./src/routes/admin'));
app.use('/api', require('./src/routes/api'));
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

const pub = path.join(__dirname, 'public');
app.use(express.static(pub, {
  index: false,
  setHeaders(res, file) {
    if (/\.(html|js|css|json|webmanifest)$/.test(file)) res.setHeader('Cache-Control', 'no-cache');
    else res.setHeader('Cache-Control', 'public, max-age=604800');
  },
}));
app.get('*', (req, res) => { res.setHeader('Cache-Control', 'no-cache'); res.sendFile(path.join(pub, 'index.html')); });

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Server error. Please try again.' });
});

(async () => {
  content.load();
  try {
    console.log(`Database ready (${await db.migrate()})`);
  } catch (e) {
    console.error('Database error – check DB_* variables:', e.message);
  }
  app.listen(config.port, () => console.log(`Exam simulator listening on ${config.port}`));
})();
