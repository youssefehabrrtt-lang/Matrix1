import fs from 'node:fs';
import path from 'node:path';

const filePath = path.resolve(process.env.DATA_DIR || 'data', 'store.json');

const defaultData = {
  shifts: {},
  vacations: [],
  tickets: [],
  antiRaid: { enabled: true, joinWindowMs: 10000, maxJoins: 6, recentJoins: [] },
};

export function loadStore() {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, JSON.stringify(defaultData, null, 2));
  }
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

export function saveStore(data) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
}
