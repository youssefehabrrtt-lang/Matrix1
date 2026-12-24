import fs from 'node:fs';
import path from 'node:path';

const filePath = path.resolve(process.env.DATA_DIR || 'data', 'store.json');

const defaultData = {
  shifts: {},
  vacations: [],
  tickets: [],
  ticketCounter: 0,
  guildConfigs: {},
  voiceControl: {},
  buildSnapshots: {},
  warnings: {},
  bans: {},
  softWarnings: {},
  antiRaid: {
    enabled: true,
    joinWindowMs: 10000,
    maxJoins: 6,
    recentJoins: [],
  },
};

function writeJsonAtomic(targetPath, payload) {
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });

  const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tmpPath, targetPath);
}

export function loadStore() {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });

  if (!fs.existsSync(filePath)) {
    const initial = structuredClone(defaultData);
    writeJsonAtomic(filePath, initial);
    return initial;
  }

  let parsed = {};
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    parsed = raw.trim() ? JSON.parse(raw) : {};
  } catch (err) {
    const backupPath = `${filePath}.corrupt.${Date.now()}.bak`;
    try {
      fs.copyFileSync(filePath, backupPath);
    } catch {
      // تجاهل فشل النسخ الاحتياطي
    }
    console.warn('[STORE PARSE WARN] Recovered with defaults:', err?.message || err);
    parsed = {};
  }

  return {
    ...defaultData,
    ...(parsed && typeof parsed === 'object' ? parsed : {}),
    shifts: parsed?.shifts && typeof parsed.shifts === 'object' ? parsed.shifts : {},
    vacations: Array.isArray(parsed?.vacations) ? parsed.vacations : [],
    tickets: Array.isArray(parsed?.tickets) ? parsed.tickets : [],
    ticketCounter: Number.isInteger(parsed?.ticketCounter)
      ? parsed.ticketCounter
      : Number(parsed?.ticketCounter) || 0,
    guildConfigs:
      parsed?.guildConfigs && typeof parsed.guildConfigs === 'object'
        ? parsed.guildConfigs
        : {},
    voiceControl:
      parsed?.voiceControl && typeof parsed.voiceControl === 'object'
        ? parsed.voiceControl
        : {},
    buildSnapshots:
      parsed?.buildSnapshots && typeof parsed.buildSnapshots === 'object'
        ? parsed.buildSnapshots
        : {},
    warnings:
      parsed?.warnings && typeof parsed.warnings === 'object'
        ? parsed.warnings
        : {},
    bans:
      parsed?.bans && typeof parsed.bans === 'object'
        ? parsed.bans
        : {},
    softWarnings:
      parsed?.softWarnings && typeof parsed.softWarnings === 'object'
        ? parsed.softWarnings
        : {},
    antiRaid: {
      ...defaultData.antiRaid,
      ...(parsed?.antiRaid && typeof parsed.antiRaid === 'object' ? parsed.antiRaid : {}),
      recentJoins: Array.isArray(parsed?.antiRaid?.recentJoins)
        ? parsed.antiRaid.recentJoins
        : [],
    },
  };
}

export function saveStore(data) {
  const safeData = data && typeof data === 'object' ? data : structuredClone(defaultData);
  writeJsonAtomic(filePath, safeData);
}

export function addWarningRecord(guildId, userId, entry) {
  const store = loadStore();
  store.warnings ??= {};
  store.warnings[guildId] ??= {};
  store.warnings[guildId][userId] ??= [];
  store.warnings[guildId][userId].push(entry);
  saveStore(store);
  return store.warnings[guildId][userId];
}

export function getUserWarnings(guildId, userId) {
  const store = loadStore();
  return Array.isArray(store.warnings?.[guildId]?.[userId])
    ? store.warnings[guildId][userId]
    : [];
}

export function addBanRecord(guildId, userId, entry) {
  const store = loadStore();
  store.bans ??= {};
  store.bans[guildId] ??= {};
  store.bans[guildId][userId] ??= [];
  store.bans[guildId][userId].push(entry);
  saveStore(store);
  return store.bans[guildId][userId];
}

export function getUserBans(guildId, userId) {
  const store = loadStore();
  return Array.isArray(store.bans?.[guildId]?.[userId])
    ? store.bans[guildId][userId]
    : [];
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
