import fs from 'node:fs';
import path from 'node:path';

const filePath = path.resolve(process.env.DATA_DIR || 'data', 'store.json');

const defaultData = {
  shifts: {},
  vacations: [],
  tickets: [],
  ticketCounter: 0,
  antiRaid: { enabled: true, joinWindowMs: 10000, maxJoins: 6, recentJoins: [] },
};

export function loadStore() {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, JSON.stringify(defaultData, null, 2));
  }

  const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  return {
    ...defaultData,
    ...parsed,
    shifts: parsed.shifts ?? {},
    vacations: Array.isArray(parsed.vacations) ? parsed.vacations : [],
    tickets: Array.isArray(parsed.tickets) ? parsed.tickets : [],
    ticketCounter: Number.isInteger(parsed.ticketCounter) ? parsed.ticketCounter : 0,
    antiRaid: {
      ...defaultData.antiRaid,
      ...(parsed.antiRaid ?? {}),
    },
  };
}

export function saveStore(data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
}

export function getNextTicketNumber() {
  const store = loadStore();
  store.ticketCounter = (Number(store.ticketCounter) || 0) + 1;
  saveStore(store);
  return store.ticketCounter;
}

export function resetTicketCounter(startFrom = 0) {
  const store = loadStore();
  store.ticketCounter = Math.max(0, Number(startFrom) || 0);
  saveStore(store);
  return store.ticketCounter;
}

export function createTicketRecord(ticketData) {
  const store = loadStore();
  store.tickets.push(ticketData);
  saveStore(store);
  return ticketData;
}

export function getTicketByChannelId(channelId) {
  const store = loadStore();
  return store.tickets.find((t) => t.channelId === channelId) || null;
}

export function updateTicketRecord(channelId, patch) {
  const store = loadStore();
  const idx = store.tickets.findIndex((t) => t.channelId === channelId);
  if (idx === -1) return null;

  store.tickets[idx] = {
    ...store.tickets[idx],
    ...patch,
  };
  saveStore(store);
  return store.tickets[idx];
}
