require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
process.env.TZ = process.env.TZ || 'Europe/Oslo';

const env = (k, d = '') => (process.env[k] !== undefined && process.env[k] !== '' ? process.env[k] : d);

module.exports = {
  port: parseInt(env('PORT', '3000'), 10),
  publicUrl: env('PUBLIC_URL', ''),
  // DB_NAME set → MySQL/MariaDB (production). Empty → local SQLite file (development only).
  db: {
    host: env('DB_HOST', '127.0.0.1').replace(/^localhost$/i, '127.0.0.1'),
    port: parseInt(env('DB_PORT', '3306'), 10),
    database: env('DB_NAME', ''),
    user: env('DB_USER', 'root'),
    password: env('DB_PASSWORD', ''),
  },
  sqliteFile: env('SQLITE_FILE', require('path').join(__dirname, '..', 'data', 'exam.db')),
  sessionSecret: env('SESSION_SECRET', 'dev-secret-change-me'),
  // Accounts with these e-mails become administrators when they register or log in.
  adminEmails: env('ADMIN_EMAILS', '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean),
};
