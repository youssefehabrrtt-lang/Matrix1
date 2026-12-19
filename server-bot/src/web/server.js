import express from 'express';
import path from 'node:path';
import { ChannelType, EmbedBuilder } from 'discord.js';
import { loadStore, saveStore } from '../services/store.js';

function getAuthToken() {
  return process.env.DASHBOARD_TOKEN || process.env.WEB_ADMIN_TOKEN || '';
}

function isAuthorized(req) {
  const expected = getAuthToken();
  if (!expected) return true; // لو مش مضبوط في .env للتجربة المحلية فقط
  const headerToken =
    req.headers['x-dashboard-token'] ||
    req.headers.authorization?.replace(/^Bearer\s+/i, '') ||
    '';
  return headerToken === expected;
}

function parseUserIds(input) {
  if (Array.isArray(input)) {
    return [...new Set(input.map((v) => String(v).trim()).filter(Boolean))];
  }
  return [
    ...new Set(
      String(input || '')
        .split(/[\s,،\n]+/)
        .map((v) => v.replace(/[<@!>]/g, '').trim())
        .filter((v) => /^\d{15,22}$/.test(v))
    ),
  ];
}

export function startWebServer({ client } = {}) {
  const app = express();
  const port = Number(process.env.PORT || process.env.WEB_PORT || 3000);

  app.use(express.json({ limit: '1mb' }));
  app.use(express.static(path.resolve(process.cwd(), 'web', 'public')));

  app.use('/api', (req, res, next) => {
    if (!isAuthorized(req)) {
      return res.status(401).json({ ok: false, error: 'Unauthorized: invalid dashboard token' });
    }
    return next();
  });

  app.get('/api/overview', async (req, res) => {
    try {
      if (!client?.isReady?.()) {
        return res.status(503).json({ ok: false, error: 'Bot is not ready yet' });
      }

      const guildId = req.query.guildId || process.env.GUILD_ID || client.guilds.cache.first()?.id;
      const guild = guildId ? client.guilds.cache.get(guildId) : null;
      if (!guild) {
        return res.status(404).json({ ok: false, error: 'Guild not found' });
      }

      const channels = guild.channels.cache
        .filter((c) => c.type === ChannelType.GuildText && c.viewable)
        .map((c) => ({ id: c.id, name: c.name, category: c.parent?.name || '' }))
        .sort((a, b) => a.name.localeCompare(b.name, 'ar'));

      if (guild.members.cache.size < 200) {
        await guild.members.fetch({ time: 5000 }).catch(() => {});
      }

      const members = guild.members.cache
        .filter((m) => !m.user.bot)
        .map((m) => ({
          id: m.id,
          tag: m.user.tag,
          displayName: m.displayName,
        }))
        .slice(0, 300);

      return res.json({
        ok: true,
        botTag: client.user.tag,
        guild: { id: guild.id, name: guild.name },
        channels,
        members,
      });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.post('/api/send-channel', async (req, res) => {
    try {
      if (!client?.isReady?.()) {
        return res.status(503).json({ ok: false, error: 'Bot is not ready yet' });
      }

      const { channelId, content, embedTitle, embedColor } = req.body || {};
      const trimmed = String(content || '').trim();
      if (!channelId || !trimmed) {
        return res.status(400).json({ ok: false, error: 'channelId and content are required' });
      }

      const channel = await client.channels.fetch(channelId).catch(() => null);
      if (!channel?.isTextBased?.()) {
        return res.status(404).json({ ok: false, error: 'Text channel not found' });
      }

      const payload = embedTitle
        ? {
            embeds: [
              new EmbedBuilder()
                .setColor(Number.parseInt(String(embedColor || '5865f2').replace('#', ''), 16) || 0x5865f2)
                .setTitle(String(embedTitle).slice(0, 256))
                .setDescription(trimmed.slice(0, 4000))
                .setTimestamp(),
            ],
          }
        : { content: trimmed.slice(0, 2000) };

      const sent = await channel.send(payload);

      const store = loadStore();
      store.webBroadcasts ??= [];
      store.webBroadcasts.unshift({
        id: sent.id,
        mode: 'channel',
        channelId: channel.id,
        channelName: channel.name || channel.id,
        content: trimmed,
        sentAt: new Date().toISOString(),
      });
      store.webBroadcasts = store.webBroadcasts.slice(0, 100);
      saveStore(store);

      return res.json({ ok: true, messageId: sent.id });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.post('/api/send-dm', async (req, res) => {
    try {
      if (!client?.isReady?.()) {
        return res.status(503).json({ ok: false, error: 'Bot is not ready yet' });
      }

      const { targets, content, asEmbed } = req.body || {};
      const trimmed = String(content || '').trim();
      const userIds = parseUserIds(targets);

      if (!userIds.length || !trimmed) {
        return res.status(400).json({ ok: false, error: 'At least one valid user ID and content are required' });
      }

      const results = [];
      for (const userId of userIds) {
        try {
          const user = await client.users.fetch(userId);
          const payload = asEmbed
            ? {
                embeds: [
                  new EmbedBuilder()
                    .setColor(0x5865f2)
                    .setDescription(trimmed.slice(0, 4000))
                    .setTimestamp(),
                ],
              }
            : { content: trimmed.slice(0, 2000) };

          await user.send(payload);
          results.push({ userId, tag: user.tag, ok: true });
        } catch (err) {
          results.push({ userId, ok: false, error: err.message });
        }
      }

      const store = loadStore();
      store.webBroadcasts ??= [];
      store.webBroadcasts.unshift({
        id: `${Date.now()}`,
        mode: 'dm',
        targets: results,
        content: trimmed,
        sentAt: new Date().toISOString(),
      });
      store.webBroadcasts = store.webBroadcasts.slice(0, 100);
      saveStore(store);

      return res.json({
        ok: true,
        sentCount: results.filter((r) => r.ok).length,
        failedCount: results.filter((r) => !r.ok).length,
        results,
      });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.get('/api/history', (req, res) => {
    const store = loadStore();
    return res.json({ ok: true, items: (store.webBroadcasts || []).slice(0, 30) });
  });

  app.listen(port, () => {
    console.log(`[WEB PANEL] Running on http://localhost:${port}`);
  });

  return app;
}
