const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');

const USERS_FILE = process.env.USERS_FILE
  ? path.resolve(process.env.USERS_FILE)
  : path.join(__dirname, 'users.json');

const BCRYPT_ROUNDS = 10;

function readUsers() {
  try {
    const raw = fs.readFileSync(USERS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
}

function writeUsers(users) {
  fs.writeFileSync(USERS_FILE, `${JSON.stringify(users, null, 2)}\n`, 'utf8');
}

function getUserByUsername(username) {
  return readUsers().find((u) => u.username === username);
}

function upsertUser({ username, password, role }) {
  const users = readUsers();
  const passwordHash = bcrypt.hashSync(password, BCRYPT_ROUNDS);
  const record = { username, passwordHash, role };

  const index = users.findIndex((u) => u.username === username);
  if (index >= 0) {
    users[index] = record;
  } else {
    users.push(record);
  }

  writeUsers(users);
  return { username, role };
}

module.exports = {
  USERS_FILE,
  readUsers,
  writeUsers,
  getUserByUsername,
  upsertUser,
};
