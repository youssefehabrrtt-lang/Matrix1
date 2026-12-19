import express from 'express';
import fs from 'node:fs';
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
  const port = Number(process.env.PORT || process.env.WEB_PORT || 8080);
  const publicDir = path.resolve(process.cwd(), 'web', 'public');
  const indexHtmlPath = path.join(publicDir, 'index.html');

  app.use(express.json({ limit: '1mb' }));
  app.use(express.static(publicDir));

  function resolveGuild(req) {
    const guildId =
      req.query?.guildId ||
      req.body?.guildId ||
      process.env.GUILD_ID ||
      client?.guilds?.cache?.first()?.id;
    return guildId ? client?.guilds?.cache?.get(guildId) : null;
  }

  app.get('/', (req, res) => {
    if (fs.existsSync(indexHtmlPath)) {
      return res.sendFile(indexHtmlPath);
    }
    return res.status(200).type('html').send(`<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Matrix Dashboard</title>
  <style>
    body{font-family:system-ui,sans-serif;background:#0f172a;color:#e2e8f0;margin:0;padding:24px}
    .card{max-width:960px;margin:auto;background:#1e293b;border-radius:12px;padding:20px;box-shadow:0 10px 30px rgba(0,0,0,.35)}
    input,textarea,select,button{width:100%;box-sizing:border-box;margin-top:8px;padding:10px;border-radius:8px;border:1px solid #334155;background:#0f172a;color:#fff}
    button{background:#5865f2;border:none;font-weight:700;cursor:pointer}
    button.danger{background:#dc2626}
    .tabs{display:flex;gap:8px;flex-wrap:wrap;margin:14px 0}
    .tabs button{width:auto;padding:8px 14px;background:#334155}
    .tabs button.active{background:#5865f2}
    .tab{display:none}
    .tab.active{display:block}
    .row{display:grid;grid-template-columns:1fr 1fr;gap:12px}
    pre{background:#020617;padding:12px;border-radius:8px;overflow:auto;font-size:12px}
  </style>
</head>
<body>
  <div class="card">
    <h2>لوحة تحكم Matrix</h2>
    <label>Dashboard Token</label>
    <input id="token" type="password" placeholder="951357@matrix" />
    <button onclick="saveToken()">حفظ التوكن وتحميل البيانات</button>

    <div class="tabs">
      <button class="active" onclick="switchTab('broadcast', this)">الرسائل والسجل</button>
      <button onclick="switchTab('channels', this)">الرومات</button>
      <button onclick="switchTab('roles', this)">الرولات</button>
      <button onclick="switchTab('mod', this)">الإدارة واللوجات</button>
    </div>

    <div id="tab-broadcast" class="tab active">
      <h3>إرسال رسالة لقناة</h3>
      <select id="channelId"></select>
      <textarea id="channelMsg" rows="3" placeholder="اكتب الرسالة..."></textarea>
      <button onclick="sendChannel()">إرسال للقناة</button>

      <hr style="border-color:#334155;margin:20px 0" />
      <h3>إرسال رسالة خاصة (DM)</h3>
      <input id="dmTargets" placeholder="User IDs مفصولة بفاصلة أو مسافة" />
      <textarea id="dmMsg" rows="3" placeholder="اكتب الرسالة الخاصة..."></textarea>
      <button onclick="sendDm()">إرسال DM</button>
    </div>

    <div id="tab-channels" class="tab">
      <h3>إنشاء روم جديد</h3>
      <div class="row">
        <input id="newChannelName" placeholder="اسم الروم" />
        <select id="newChannelType">
          <option value="0">نصي (Text)</option>
          <option value="2">صوتي (Voice)</option>
        </select>
      </div>
      <button onclick="createChannel()">إنشاء الروم</button>

      <hr style="border-color:#334155;margin:20px 0" />
      <h3>حذف روم</h3>
      <select id="deleteChannelId"></select>
      <button class="danger" onclick="deleteChannel()">حذف الروم المحدد</button>
    </div>

    <div id="tab-roles" class="tab">
      <h3>إسناد / إزالة رول</h3>
      <div class="row">
        <select id="roleMemberId"></select>
        <select id="roleId"></select>
      </div>
      <div class="row">
        <button onclick="toggleRole('add')">إضافة الرول</button>
        <button class="danger" onclick="toggleRole('remove')">إزالة الرول</button>
      </div>
    </div>

    <div id="tab-mod" class="tab">
      <h3>إجراء إداري على عضو</h3>
      <div class="row">
        <select id="modMemberId"></select>
        <select id="modAction">
          <option value="timeout">Timeout</option>
          <option value="kick">Kick</option>
          <option value="ban">Ban</option>
        </select>
      </div>
      <div class="row">
        <input id="modMinutes" type="number" value="10" placeholder="مدة التايم أوت بالدقائق" />
        <input id="modReason" placeholder="السبب" />
      </div>
      <button class="danger" onclick="runMod()">تنفيذ الإجراء</button>

      <hr style="border-color:#334155;margin:20px 0" />
      <h3>قنوات اللوجات (store.json)</h3>
      <div class="row">
        <div><label>Points Log</label><select id="cfg_pointsLogChannelId"></select></div>
        <div><label>Ban Log</label><select id="cfg_banLogChannelId"></select></div>
        <div><label>Warn Log</label><select id="cfg_warnLogChannelId"></select></div>
        <div><label>Soft Warn Log</label><select id="cfg_softWarnLogChannelId"></select></div>
        <div><label>Mod Log</label><select id="cfg_modLogChannelId"></select></div>
        <div><label>AI Channel</label><select id="cfg_aiChannelId"></select></div>
      </div>
      <button onclick="saveConfig()">حفظ إعدادات اللوجات</button>
    </div>

    <h3>النتيجة / السجل</h3>
    <pre id="out">جاهز...</pre>
  </div>
  <script>
    const out = (d) => (document.getElementById('out').textContent = JSON.stringify(d, null, 2));
    const tokenInput = document.getElementById('token');
    tokenInput.value = localStorage.getItem('DASHBOARD_TOKEN') || '';
    const logKeys = ['pointsLogChannelId','banLogChannelId','warnLogChannelId','softWarnLogChannelId','modLogChannelId','aiChannelId'];

    function switchTab(name, btn) {
      document.querySelectorAll('.tab').forEach(el => el.classList.remove('active'));
      document.querySelectorAll('.tabs button').forEach(el => el.classList.remove('active'));
      document.getElementById('tab-' + name).classList.add('active');
      if (btn) btn.classList.add('active');
    }
    function headers() {
      return { 'Content-Type': 'application/json', 'x-dashboard-token': tokenInput.value.trim() };
    }
    async function saveToken() {
      localStorage.setItem('DASHBOARD_TOKEN', tokenInput.value.trim());
      const [ov, mg] = await Promise.all([
        fetch('/api/overview', { headers: headers() }).then(r => r.json()),
        fetch('/api/guild-management', { headers: headers() }).then(r => r.json()),
      ]);
      out({ overview: ov, management: mg });
      if (ov.channels) {
        const sel = document.getElementById('channelId');
        sel.innerHTML = ov.channels.map(c => '<option value="'+c.id+'">#'+c.name+'</option>').join('');
      }
      if (ov.members) {
        const opts = ov.members.map(m => '<option value="'+m.id+'">'+m.displayName+' ('+m.id+')</option>').join('');
        document.getElementById('roleMemberId').innerHTML = opts;
        document.getElementById('modMemberId').innerHTML = opts;
      }
      if (mg.roles) {
        document.getElementById('roleId').innerHTML = mg.roles.map(r => '<option value="'+r.id+'">'+r.name+'</option>').join('');
      }
      if (mg.channels) {
        const textCh = mg.channels.filter(c => c.type === 0);
        document.getElementById('deleteChannelId').innerHTML = mg.channels.map(c => '<option value="'+c.id+'">'+c.name+' ('+c.id+')</option>').join('');
        const logOpts = '<option value="">-- غير محدد --</option>' + textCh.map(c => '<option value="'+c.id+'">#'+c.name+'</option>').join('');
        for (const k of logKeys) {
          const el = document.getElementById('cfg_' + k);
          el.innerHTML = logOpts;
          if (mg.config && mg.config[k]) el.value = mg.config[k];
        }
      }
    }
    async function sendChannel() {
      const r = await fetch('/api/send-channel', {
        method: 'POST', headers: headers(),
        body: JSON.stringify({ channelId: document.getElementById('channelId').value, content: document.getElementById('channelMsg').value })
      });
      out(await r.json());
    }
    async function sendDm() {
      const r = await fetch('/api/send-dm', {
        method: 'POST', headers: headers(),
        body: JSON.stringify({ targets: document.getElementById('dmTargets').value, content: document.getElementById('dmMsg').value })
      });
      out(await r.json());
    }
    async function createChannel() {
      const r = await fetch('/api/channels/create', {
        method: 'POST', headers: headers(),
        body: JSON.stringify({ name: document.getElementById('newChannelName').value, type: Number(document.getElementById('newChannelType').value) })
      });
      out(await r.json());
      saveToken();
    }
    async function deleteChannel() {
      const r = await fetch('/api/channels/' + document.getElementById('deleteChannelId').value, {
        method: 'DELETE', headers: headers()
      });
      out(await r.json());
      saveToken();
    }
    async function toggleRole(action) {
      const r = await fetch('/api/roles/toggle', {
        method: 'POST', headers: headers(),
        body: JSON.stringify({ userId: document.getElementById('roleMemberId').value, roleId: document.getElementById('roleId').value, action })
      });
      out(await r.json());
    }
    async function runMod() {
      const r = await fetch('/api/moderation', {
        method: 'POST', headers: headers(),
        body: JSON.stringify({
          userId: document.getElementById('modMemberId').value,
          action: document.getElementById('modAction').value,
          minutes: Number(document.getElementById('modMinutes').value || 10),
          reason: document.getElementById('modReason').value || 'Dashboard moderation'
        })
      });
      out(await r.json());
    }
    async function saveConfig() {
      const body = {};
      for (const k of logKeys) body[k] = document.getElementById('cfg_' + k).value || null;
      const r = await fetch('/api/guild-config', { method: 'POST', headers: headers(), body: JSON.stringify(body) });
      out(await r.json());
    }
    if (tokenInput.value) saveToken();
  </script>
</body>
</html>`);
  });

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

      const guild = resolveGuild(req);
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

  app.get('/api/guild-management', async (req, res) => {
    try {
      if (!client?.isReady?.()) {
        return res.status(503).json({ ok: false, error: 'Bot is not ready yet' });
      }
      const guild = resolveGuild(req);
      if (!guild) {
        return res.status(404).json({ ok: false, error: 'Guild not found' });
      }

      const roles = guild.roles.cache
        .filter((r) => r.id !== guild.id)
        .sort((a, b) => b.position - a.position)
        .map((r) => ({ id: r.id, name: r.name, color: r.hexColor, managed: r.managed }));

      const channels = guild.channels.cache.map((c) => ({
        id: c.id,
        name: c.name,
        type: c.type,
        parentId: c.parentId || null,
      }));

      const store = loadStore() || {};
      const config = store.guildConfigs?.[guild.id] || {};

      return res.json({
        ok: true,
        guild: { id: guild.id, name: guild.name },
        roles,
        channels,
        config,
      });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.post('/api/channels/create', async (req, res) => {
    try {
      if (!client?.isReady?.()) {
        return res.status(503).json({ ok: false, error: 'Bot is not ready yet' });
      }
      const guild = resolveGuild(req);
      if (!guild) {
        return res.status(404).json({ ok: false, error: 'Guild not found' });
      }

      const { name, type = ChannelType.GuildText, parentId } = req.body || {};
      if (!String(name || '').trim()) {
        return res.status(400).json({ ok: false, error: 'Channel name is required' });
      }

      const channel = await guild.channels.create({
        name: String(name).trim(),
        type: Number(type),
        parent: parentId || undefined,
      });

      return res.json({ ok: true, channel: { id: channel.id, name: channel.name } });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.delete('/api/channels/:channelId', async (req, res) => {
    try {
      if (!client?.isReady?.()) {
        return res.status(503).json({ ok: false, error: 'Bot is not ready yet' });
      }
      const guild = resolveGuild(req);
      if (!guild) {
        return res.status(404).json({ ok: false, error: 'Guild not found' });
      }

      const channel = await guild.channels.fetch(req.params.channelId).catch(() => null);
      if (!channel) {
        return res.status(404).json({ ok: false, error: 'Channel not found' });
      }

      await channel.delete('Dashboard delete action');
      return res.json({ ok: true, deletedId: channel.id });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.post('/api/roles/toggle', async (req, res) => {
    try {
      if (!client?.isReady?.()) {
        return res.status(503).json({ ok: false, error: 'Bot is not ready yet' });
      }
      const guild = resolveGuild(req);
      if (!guild) {
        return res.status(404).json({ ok: false, error: 'Guild not found' });
      }

      const { userId, roleId, action = 'add' } = req.body || {};
      const member = await guild.members.fetch(String(userId || '')).catch(() => null);
      const role = guild.roles.cache.get(String(roleId || ''));
      if (!member || !role) {
        return res.status(404).json({ ok: false, error: 'Member or role not found' });
      }

      if (action === 'remove') {
        await member.roles.remove(role, 'Dashboard role remove');
      } else {
        await member.roles.add(role, 'Dashboard role add');
      }

      return res.json({ ok: true, userId: member.id, roleId: role.id, action });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.post('/api/moderation', async (req, res) => {
    try {
      if (!client?.isReady?.()) {
        return res.status(503).json({ ok: false, error: 'Bot is not ready yet' });
      }
      const guild = resolveGuild(req);
      if (!guild) {
        return res.status(404).json({ ok: false, error: 'Guild not found' });
      }

      const { action, userId, reason = 'Dashboard moderation', minutes = 10 } = req.body || {};
      if (!userId) {
        return res.status(400).json({ ok: false, error: 'userId is required' });
      }

      if (action === 'ban') {
        await guild.members.ban(String(userId), { reason });
      } else if (action === 'kick') {
        const member = await guild.members.fetch(String(userId));
        await member.kick(reason);
      } else if (action === 'timeout') {
        const member = await guild.members.fetch(String(userId));
        const ms = Math.max(1, Number(minutes) || 10) * 60 * 1000;
        await member.timeout(ms, reason);
      } else {
        return res.status(400).json({ ok: false, error: 'Unsupported moderation action' });
      }

      return res.json({ ok: true, action, userId });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.post('/api/guild-config', async (req, res) => {
    try {
      if (!client?.isReady?.()) {
        return res.status(503).json({ ok: false, error: 'Bot is not ready yet' });
      }
      const guild = resolveGuild(req);
      if (!guild) {
        return res.status(404).json({ ok: false, error: 'Guild not found' });
      }

      const allowedKeys = [
        'pointsLogChannelId',
        'banLogChannelId',
        'warnLogChannelId',
        'softWarnLogChannelId',
        'modLogChannelId',
        'aiChannelId',
      ];

      const store = loadStore() || {};
      store.guildConfigs ??= {};
      const current = store.guildConfigs[guild.id] || {};
      for (const key of allowedKeys) {
        if (key in (req.body || {})) {
          current[key] = req.body[key] || null;
        }
      }
      current.updatedAt = new Date().toISOString();
      store.guildConfigs[guild.id] = current;
      saveStore(store);

      return res.json({ ok: true, config: current });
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

  app.listen(port, '0.0.0.0', () => {
    console.log(`[WEB PANEL] Running on http://localhost:${port}`);
  });

  return app;
}
