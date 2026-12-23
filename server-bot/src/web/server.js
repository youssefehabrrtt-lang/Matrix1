import crypto from 'node:crypto';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { ChannelType, EmbedBuilder } from 'discord.js';
import { loadStore, saveStore } from '../services/store.js';

const PURPLE_ACCENT = 0x8b5cf6;

const TICKET_TYPE_META = [
  { id: 'suggestion', label: 'اقتراح' },
  { id: 'partnership', label: 'شراكة' },
  { id: 'mod', label: 'تقديم مود' },
  { id: 'ticket_team', label: 'تقديم على فريق التيكت' },
  { id: 'complaint', label: 'شكوى' },
  { id: 'support', label: 'دعم فني' },
];

function getAuthToken() {
  return process.env.DASHBOARD_TOKEN || process.env.WEB_ADMIN_TOKEN || '';
}

function safeEqualToken(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function isAuthorized(req) {
  const expected = getAuthToken();
  if (!expected) return true; // للتجربة المحلية فقط إذا لم يُضبط التوكن
  const headerToken =
    req.headers['x-dashboard-token'] ||
    req.headers.authorization?.replace(/^Bearer\s+/i, '') ||
    '';
  return safeEqualToken(headerToken, expected);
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

function parseRoleIds(input) {
  if (Array.isArray(input)) {
    return [...new Set(input.map((v) => String(v).trim()).filter((v) => /^\d{15,22}$/.test(v)))];
  }
  return [
    ...new Set(
      String(input || '')
        .split(/[\s,،\n]+/)
        .map((v) => v.replace(/[<@&>]/g, '').trim())
        .filter((v) => /^\d{15,22}$/.test(v))
    ),
  ];
}

function escapeHtml(value = '') {
  const amp = String.fromCharCode(38) + 'amp;';
  const lt = String.fromCharCode(38) + 'lt;';
  const gt = String.fromCharCode(38) + 'gt;';
  const quot = String.fromCharCode(38) + 'quot;';
  const apos = String.fromCharCode(38) + '#39;';
  return String(value)
    .replace(/&/g, amp)
    .replace(/</g, lt)
    .replace(/>/g, gt)
    .replace(/"/g, quot)
    .replace(/'/g, apos);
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

  // عارض سجل التذكرة أونلاين (زر Open Ticket في تشانل سجل التذاكر)
  app.get('/tickets/:ticketId', (req, res) => {
    const { ticketId } = req.params;
    const store = loadStore() || {};
    const transcripts = store.ticketTranscripts || {};
    const tickets = Array.isArray(store.tickets) ? store.tickets : [];

    const ticket =
      transcripts[ticketId] ||
      Object.values(transcripts).find(
        (t) =>
          String(t?.id) === String(ticketId) ||
          String(t?.channelId) === String(ticketId) ||
          String(t?.number) === String(ticketId)
      ) ||
      tickets.find(
        (t) =>
          String(t?.id) === String(ticketId) ||
          String(t?.channelId) === String(ticketId) ||
          String(t?.number) === String(ticketId)
      );

    if (!ticket) {
      return res.status(404).type('html').send(`<!doctype html>
<html lang="ar" dir="rtl">
<head><meta charset="utf-8" /><title>السجل غير موجود</title></head>
<body style="font-family:system-ui,sans-serif;background:#1e1f22;color:#dbdee1;display:grid;place-items:center;min-height:100vh;margin:0">
  <div style="background:#2b2d31;padding:24px 32px;border-radius:12px;border:1px solid #3f4147">
    <h2 style="margin:0 0 8px">لم يتم العثور على سجل هذه التذكرة</h2>
    <p style="margin:0;color:#949ba4">المعرف: \${escapeHtml(ticketId)}</p>
  </div>
</body></html>`);
    }

    const msgs = Array.isArray(ticket.messages) ? ticket.messages : [];
    const messagesHtml = msgs
      .map((m) => {
        const time = m.timestamp
          ? new Date(m.timestamp).toLocaleString('ar-EG')
          : '';
        const isStaff =
          ticket.claimedBy && String(m.authorId) === String(ticket.claimedBy);
        const isOwner =
          ticket.ownerId && String(m.authorId) === String(ticket.ownerId);
        const badgeText = isStaff ? 'المستلم' : isOwner ? 'صاحب التذكرة' : '';
        const badgeClass = isStaff ? 'staff' : isOwner ? 'owner' : '';
        const avatar = m.authorAvatar
          ? `<img class="avatar" src="\${escapeHtml(m.authorAvatar)}" alt="" />`
          : `<div class="avatar fallback">\${escapeHtml((m.authorTag || '?').slice(0, 1).toUpperCase())}</div>`;

        const atts = Array.isArray(m.attachments)
          ? m.attachments
              .map(
                (url) =>
                  `<div class="att"><a href="\${escapeHtml(url)}" target="_blank" rel="noreferrer">📎 فتح المرفق</a></div>`
              )
              .join('')
          : '';

        return `
          <div class="msg \${isStaff ? 'is-staff' : ''}">
            \${avatar}
            <div class="content-col">
              <div class="meta">
                <span class="author">\${escapeHtml(m.authorTag || m.authorId || 'مستخدم')}</span>
                \${badgeText ? `<span class="badge ${badgeClass}">${badgeText}</span>` : ''}
                <span class="time">\${escapeHtml(time)}</span>
              </div>
              <div class="body">\${escapeHtml(m.content || '(بدون نص)')}</div>
              \${atts}
            </div>
          </div>
        `;
      })
      .join('');

    return res.type('html').send(`<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>سجل تيكت #\${escapeHtml(String(ticket.number ?? ticketId))}</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    body { margin:0; font-family:system-ui,-apple-system,sans-serif; background:#1e1f22; color:#dbdee1; }
    header { position:sticky; top:0; z-index:10; background:#2b2d31; padding:16px 24px; border-bottom:1px solid #3f4147; display:flex; flex-wrap:wrap; gap:12px; justify-content:space-between; align-items:center; }
    header h1 { margin:0; font-size:18px; color:#fff; }
    .meta-bar { display:flex; flex-wrap:wrap; gap:10px; font-size:13px; color:#b5bac1; }
    .pill { background:#1e1f22; border:1px solid #3f4147; padding:5px 10px; border-radius:999px; }
    main { max-width:960px; margin:24px auto; padding:0 16px 40px; display:flex; flex-direction:column; gap:12px; }
    .msg { display:flex; gap:12px; background:#2b2d31; border-radius:10px; padding:14px 16px; border-right:3px solid #8b5cf6; }
    .msg.is-staff { border-right-color:#2ecc71; }
    .avatar { width:40px; height:40px; border-radius:50%; object-fit:cover; flex-shrink:0; }
    .avatar.fallback { display:grid; place-items:center; background:#4e5058; color:#fff; font-weight:700; }
    .content-col { min-width:0; flex:1; }
    .meta { display:flex; align-items:center; gap:8px; margin-bottom:6px; flex-wrap:wrap; }
    .author { font-weight:700; color:#fff; font-size:14px; }
    .badge { font-size:11px; padding:2px 7px; border-radius:4px; font-weight:700; }
    .badge.staff { background:#2ecc71; color:#0b1f14; }
    .badge.owner { background:#8b5cf6; color:#fff; }
    .time { color:#949ba4; font-size:12px; margin-right:auto; }
    .body { white-space:pre-wrap; word-break:break-word; line-height:1.6; font-size:14px; }
    .att { margin-top:8px; }
    .att a { color:#00a8fc; text-decoration:none; font-size:13px; }
  </style>
</head>
<body>
  <header>
    <h1>🎫 سجل التذكرة #${escapeHtml(String(ticket.number ?? ticketId))} — ${escapeHtml(ticket.typeLabel || ticket.type || 'تذكرة')}</h1>
    <div class="meta-bar">
      <span class="pill">صاحب التذكرة: <b>\${escapeHtml(ticket.ownerTag || ticket.ownerId || 'غير معروف')}</b></span>
      <span class="pill">المستلم: <b>\${escapeHtml(ticket.claimedTag || ticket.claimedBy || 'لم تُستلم')}</b></span>
      <span class="pill">المُغلق: <b>\${escapeHtml(ticket.closedByTag || ticket.closedBy || 'غير محدد')}</b></span>
      <span class="pill">الرسائل: <b>\${msgs.length}</b></span>
    </div>
  </header>
  <main>
    \${messagesHtml || '<div class="msg"><div class="content-col"><div class="body">لا توجد رسائل محفوظة لهذه التذكرة.</div></div></div>'}
  </main>
</body>
</html>`);
  });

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
    .card{max-width:1020px;margin:auto;background:#1e293b;border-radius:12px;padding:20px;box-shadow:0 10px 30px rgba(0,0,0,.35)}
    input,textarea,select,button{width:100%;box-sizing:border-box;margin-top:8px;padding:10px;border-radius:8px;border:1px solid #334155;background:#0f172a;color:#fff}
    button{background:#8b5cf6;border:none;font-weight:700;cursor:pointer}
    button.danger{background:#dc2626}
    .tabs{display:flex;gap:8px;flex-wrap:wrap;margin:14px 0}
    .tabs button{width:auto;padding:8px 14px;background:#334155}
    .tabs button.active{background:#8b5cf6}
    .tab{display:none}
    .tab.active{display:block}
    .row{display:grid;grid-template-columns:1fr 1fr;gap:12px}
    .chk{display:flex;align-items:center;gap:8px;margin-top:10px}
    .chk input{width:auto;margin:0}
    .list-item{display:flex;justify-content:space-between;align-items:center;background:#0f172a;border:1px solid #334155;padding:10px 12px;border-radius:8px;margin-top:8px}
    .list-item a{color:#38bdf8;text-decoration:none;font-weight:700}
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
      <button onclick="switchTab('tickets', this)">التذاكر (Tickets)</button>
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

    <div id="tab-tickets" class="tab">
      <h3>إعدادات أنواع التذاكر (رولات الرؤية والاستلام والقفل)</h3>
      <div class="row">
        <div>
          <label>نوع التذكرة</label>
          <select id="tkt_type" onchange="loadTicketTypeForm()">
            <option value="suggestion">اقتراح (suggestion)</option>
            <option value="partnership">شراكة (partnership)</option>
            <option value="mod">تقديم مود (mod)</option>
            <option value="ticket_team">تقديم على فريق التيكت (ticket_team)</option>
            <option value="complaint">شكوى (complaint)</option>
            <option value="support">دعم فني (support)</option>
          </select>
        </div>
        <div>
          <label>روم اللوج الخاص بالنوع (اختياري)</label>
          <select id="tkt_logChannelId"></select>
        </div>
      </div>

      <div class="row">
        <div>
          <label>رولات الرؤية (Role IDs مفصولة بفاصلة أو مسافة)</label>
          <input id="tkt_viewRoleIds" placeholder="123456789012345678, ..." />
        </div>
        <div>
          <label>رولات الاستلام (Role IDs)</label>
          <input id="tkt_claimRoleIds" placeholder="123456789012345678, ..." />
        </div>
      </div>

      <div class="row">
        <div>
          <label>رولات القفل (Role IDs)</label>
          <input id="tkt_closeRoleIds" placeholder="123456789012345678, ..." />
        </div>
        <div>
          <label>روم السجل (Transcript) الخاص بالنوع (اختياري)</label>
          <select id="tkt_transcriptChannelId"></select>
        </div>
      </div>

      <div class="row">
        <label class="chk"><input id="tkt_allowOpenerClaim" type="checkbox" /> السماح لصاحب التذكرة باستلامها</label>
        <label class="chk"><input id="tkt_allowOpenerClose" type="checkbox" /> السماح لصاحب التذكرة بإغلاقها</label>
      </div>

      <button onclick="saveTicketSettings()">حفظ إعدادات نوع التذكرة</button>

      <hr style="border-color:#334155;margin:20px 0" />
      <h3>سجلات التذاكر المحفوظة (Review Ticket)</h3>
      <div id="tickets_transcripts_list">لا توجد سجلات بعد.</div>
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
    tokenInput.value = localStorage.getItem('DASHBOARD_TOKEN') || localStorage.getItem('matrix_dashboard_token') || '';
    const logKeys = ['pointsLogChannelId','banLogChannelId','warnLogChannelId','softWarnLogChannelId','modLogChannelId','aiChannelId'];
    let ticketTypesState = {};

    function switchTab(name, btn) {
      document.querySelectorAll('.tab').forEach(el => el.classList.remove('active'));
      document.querySelectorAll('.tabs button').forEach(el => el.classList.remove('active'));
      document.getElementById('tab-' + name).classList.add('active');
      if (btn) btn.classList.add('active');
      if (name === 'tickets') loadTicketsTab();
    }
    function headers() {
      return { 'Content-Type': 'application/json', 'x-dashboard-token': tokenInput.value.trim() };
    }
    function loadTicketTypeForm() {
      const typeKey = document.getElementById('tkt_type').value;
      const cfg = ticketTypesState[typeKey] || {};
      document.getElementById('tkt_viewRoleIds').value = (cfg.viewRoleIds || []).join(', ');
      document.getElementById('tkt_claimRoleIds').value = (cfg.claimRoleIds || []).join(', ');
      document.getElementById('tkt_closeRoleIds').value = (cfg.closeRoleIds || []).join(', ');
      document.getElementById('tkt_logChannelId').value = cfg.logChannelId || '';
      document.getElementById('tkt_transcriptChannelId').value = cfg.transcriptChannelId || '';
      document.getElementById('tkt_allowOpenerClaim').checked = Boolean(cfg.allowOpenerClaim);
      document.getElementById('tkt_allowOpenerClose').checked = Boolean(cfg.allowOpenerClose);
    }
    async function loadTicketsTab() {
      const [settingsRes, transcriptsRes] = await Promise.all([
        fetch('/api/tickets/settings', { headers: headers() }).then(r => r.json()),
        fetch('/api/tickets/transcripts', { headers: headers() }).then(r => r.json()),
      ]);
      if (settingsRes.ok) {
        ticketTypesState = settingsRes.types || {};
        loadTicketTypeForm();
      }
      const listEl = document.getElementById('tickets_transcripts_list');
      if (transcriptsRes.ok && Array.isArray(transcriptsRes.items) && transcriptsRes.items.length) {
        listEl.innerHTML = transcriptsRes.items.map(item =>
          '<div class="list-item"><div><b>#' + item.id + '</b> — ' + (item.typeLabel || 'تذكرة') + ' (' + item.messagesCount + ' رسالة)</div><a href="/tickets/' + encodeURIComponent(item.id) + '" target="_blank">Review Ticket</a></div>'
        ).join('');
      } else {
        listEl.textContent = 'لا توجد سجلات محفوظة بعد.';
      }
    }
    async function saveTicketSettings() {
      const typeKey = document.getElementById('tkt_type').value;
      const payload = {
        typeKey,
        viewRoleIds: document.getElementById('tkt_viewRoleIds').value,
        claimRoleIds: document.getElementById('tkt_claimRoleIds').value,
        closeRoleIds: document.getElementById('tkt_closeRoleIds').value,
        logChannelId: document.getElementById('tkt_logChannelId').value || null,
        transcriptChannelId: document.getElementById('tkt_transcriptChannelId').value || null,
        allowOpenerClaim: document.getElementById('tkt_allowOpenerClaim').checked,
        allowOpenerClose: document.getElementById('tkt_allowOpenerClose').checked,
      };
      const r = await fetch('/api/tickets/settings', {
        method: 'POST', headers: headers(), body: JSON.stringify(payload)
      });
      const data = await r.json();
      if (data.ok) {
        ticketTypesState = data.types || ticketTypesState;
      }
      out(data);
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
          const el = document.getElementById
