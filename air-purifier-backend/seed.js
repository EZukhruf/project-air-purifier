require('dotenv').config();
const { upsertUser, readUsers, USERS_FILE } = require('./userStore');

const VALID_ROLES = ['admin', 'operator', 'viewer'];

function requiredEnv(name) {
  const value = (process.env[name] || '').trim();
  if (!value) {
    console.error(`[seed] Variabel ${name} wajib diisi di .env`);
    process.exit(1);
  }
  return value;
}

const USERNAME = requiredEnv('SEED_ADMIN_USERNAME');
const PASSWORD = requiredEnv('SEED_ADMIN_PASSWORD');
const ROLE = (process.env.SEED_ADMIN_ROLE || 'admin').trim().toLowerCase();

if (PASSWORD.length < 8) {
  console.error('[seed] SEED_ADMIN_PASSWORD minimal 8 karakter');
  process.exit(1);
}

if (!VALID_ROLES.includes(ROLE)) {
  console.error(`[seed] SEED_ADMIN_ROLE harus salah satu dari: ${VALID_ROLES.join(', ')}`);
  process.exit(1);
}

const result = upsertUser({ username: USERNAME, password: PASSWORD, role: ROLE });

console.log('[seed] Akun awal dibuat/diperbarui:');
console.log(`       username : ${result.username}`);
console.log(`       role     : ${result.role}`);
console.log(`       file     : ${USERS_FILE}`);
console.log(`       total    : ${readUsers().length} user`);
