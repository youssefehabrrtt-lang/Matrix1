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

function findTicketByKey(store, ticketId) {
  const transcripts = store.ticketTranscripts || {};
  const tickets = Array.isArray(store.tickets) ? store.tickets : [];

  return (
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
    ) ||
    null
  );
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

  // عارض سجل التذكرة أونلاين (زر Review Ticket في تشانل سجل التذاكر)
  app.get('/tickets/:ticketId', (req, res) => {
    const { ticketId } = req.params;
    const store = loadStore() || {};
    const ticket = findTicketByKey(store, ticketId);

    if (!ticket) {
      return res.status(404).type('html').send(`<!doctype html>
<html lang="ar" dir="rtl">
<head><meta charset="utf-8" /><title>السجل غير موجود</title></head>
<body style="font-family:system-ui,sans-serif;background:#1e1f22;color:#dbdee1;display:grid;place-items:center;min-height:100vh;margin:0">
  <div style="background:#2b2d31;padding:24px 32px;border-radius:12px;border:1px solid #3f4147">
    <h2 style="margin:0 0 8px">لم يتم العثور على سجل هذه التذكرة</h2>
    <p style="margin:0;color:#949ba4">المعرف: ${escapeHtml(ticketId)}</p>
  </div>
</body></html>`);
    }

    const msgs = Array.isArray(ticket.messages) ? ticket.messages : [];
    const messagesHtml = msgs
      .map((m) => {
        const time = m.timestamp ? new Date(m.timestamp).toLocaleString('ar-EG') : '';
        const isStaff = ticket.claimedBy && String(m.authorId) === String(ticket.claimedBy);
        const isOwner = ticket.ownerId && String(m.authorId) === String(ticket.ownerId);
        const badgeText = isStaff ? 'المستلم' : isOwner ? 'صاحب التذكرة' : '';
        const badgeClass = isStaff ? 'staff' : isOwner ? 'owner' : '';
        const avatar = m.authorAvatar
          ? `<img class="avatar" src="${escapeHtml(m.authorAvatar)}" alt="" />`
          : `<div class="avatar fallback">${escapeHtml((m.authorTag || '?').slice(0, 1).toUpperCase())}</div>`;

        const atts = Array.isArray(m.attachments)
          ? m.attachments
              .map((url) => `<div class="att"><a href="${escapeHtml(url)}" target="_blank" rel="noreferrer">📎 فتح المرفق</a></div>`)
              .join('')
          : '';

        return `
          <div class="msg ${isStaff ? 'is-staff' : ''}">
            ${avatar}
            <div class="content-col">
              <div class="meta">
                <span class="author">${escapeHtml(m.authorTag || m.authorId || 'مستخدم')}</span>
                ${badgeText ? `<span class="badge ${badgeClass}">${badgeText}</span>` : ''}
                <span class="time">${escapeHtml(time)}</span>
              </div>
              <div class="body">${escapeHtml(m.content || '(بدون نص)')}</div>
              ${atts}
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
  <title>سجل تيكت #${escapeHtml(String(ticket.number ?? ticketId))}</title>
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
      <span class="pill">صاحب التذكرة: <b>${escapeHtml(ticket.ownerTag || ticket.ownerId || 'غير معروف')}</b></span>
      <span class="pill">المستلم: <b>${escapeHtml(ticket.claimedTag || ticket.claimedBy || 'لم تُستلم')}</b></span>
      <span class="pill">المُغلق: <b>${escapeHtml(ticket.closedByTag || ticket.closedBy || 'غير محدد')}</b></span>
      <span class="pill">الرسائل: <b>${msgs.length}</b></span>
    </div>
  </header>
  <main>
    ${messagesHtml || '<div class="msg"><div class="content-col"><div class="body">لا توجد رسائل محفوظة لهذه التذكرة.</div></div></div>'}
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
    .role-box{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:8px;background:#0f172a;border:1px solid #334155;padding:10px;border-radius:8px;max-height:190px;overflow:auto;margin-top:6px}
    .role-item{display:flex;align-items:center;gap:6px;font-size:13px;cursor:pointer}
    .role-item input{width:auto;margin:0}
    .list-item{display:flex;justify-content:space-between;align-items:center;background:#0f172a;border:1px solid #334155;padding:10px 12px;border-radius:8px;margin-top:8px}
    .list-item a{color:#38bdf8;text-decoration:none;font-weight:700}
    .chat-box{background:#020617;border:1px solid #334155;border-radius:8px;padding:12px;max-height:320px;overflow:auto;margin-top:10px;display:grid;gap:8px}
    .chat-msg{background:#0f172a;padding:8px 10px;border-radius:6px;border-right:3px solid #8b5cf6;font-size:13px}
    pre{background:#020617;padding:12px;border-radius:8px;overflow:auto;font-size:12px}
  </style>
</head>
<body>
  <div class="card">
    <h2>لوحة تحكم Matrix</h2>
    <label>Dashboard Token</label>
    <input id="token" type="password" placeholder="951357@matrix" />
    <button type="button" id="saveTokenBtn">حفظ التوكن وتحميل البيانات</button>

    <div class="tabs">
      <button type="button" class="active" data-tab="broadcast">الرسائل والسجل</button>
      <button type="button" data-tab="tickets">التذاكر (Tickets)</button>
      <button type="button" data-tab="channels">الرومات</button>
      <button type="button" data-tab="roles">الرولات</button>
      <button type="button" data-tab="mod">الإدارة واللوجات</button>
    </div>

    <div id="tab-broadcast" class="tab active">
      <h3>إرسال رسالة لقناة</h3>
      <select id="channelId"></select>
      <textarea id="channelMsg" rows="3" placeholder="اكتب الرسالة..."></textarea>
      <button type="button" id="sendChannelBtn">إرسال للقناة</button>

      <hr style="border-color:#334155;margin:20px 0" />
      <h3>إرسال رسالة خاصة (DM)</h3>
      <input id="dmTargets" placeholder="User IDs مفصولة بفاصلة أو مسافة" />
      <textarea id="dmMsg" rows="3" placeholder="اكتب الرسالة الخاصة..."></textarea>
      <button type="button" id="sendDmBtn">إرسال DM</button>
    </div>

    <div id="tab-tickets" class="tab">
      <h3>إعدادات أنواع التذاكر (اختيار مباشر للرولات)</h3>
      <div class="row">
        <div>
          <label>نوع التذكرة</label>
          <select id="tkt_type">
            <option value="suggestion">اقتراح (suggestion)</option>
            <option value="partnership">شراكة (partnership)</option>
            <option value="mod">تقديم مود (mod)</option>
            <option value="ticket_team">تقديم على فريق التيكت (ticket_team)</option>
            <option value="complaint">شكوى (complaint)</option>
            <option value="support">دعم فني (support)</option>
          </select>
        </div>
        <div>
          <label>روم اللوج الخاص بالنوع (إشعار الفتح فقط - اختياري)</label>
          <select id="tkt_logChannelId"></select>
        </div>
      </div>

      <label style="margin-top:12px;">رولات الرؤية</label>
      <div id="tkt_viewRoleIds" class="role-box"></div>

      <label style="margin-top:12px;">رولات الاستلام</label>
      <div id="tkt_claimRoleIds" class="role-box"></div>

      <label style="margin-top:12px;">رولات القفل</label>
      <div id="tkt_closeRoleIds" class="role-box"></div>

      <div class="row" style="margin-top:12px;">
        <div>
          <label>روم السجل (Transcript - اختياري)</label>
          <select id="tkt_transcriptChannelId"></select>
        </div>
        <div style="display:flex;align-items:flex-end;">
          <label class="chk"><input id="tkt_allowOpenerClose" type="checkbox" /> السماح لصاحب التذكرة بإغلاقها</label>
        </div>
      </div>

      <button type="button" id="saveTicketBtn">حفظ إعدادات نوع التذكرة</button>

      <hr style="border-color:#334155;margin:20px 0" />
      <h3>التذاكر المفتوحة والمحادثات (Live / Saved Log)</h3>
      <div id="tickets_live_list">لا توجد تذاكر حالياً.</div>
      <div id="tickets_chat_viewer" class="chat-box">اختر تذكرة لعرض المحادثة بين صاحبها والمستلم.</div>

      <hr style="border-color:#334155;margin:20px 0" />
      <h3>سجلات التذاكر المحفوظة (Review Ticket)</h3>
      <div id="tickets_transcripts_list">لا توجد سجلات محفوظة بعد.</div>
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
      <button type="button" id="createChannelBtn">إنشاء الروم</button>

      <hr style="border-color:#334155;margin:20px 0" />
      <h3>حذف روم</h3>
      <select id="deleteChannelId"></select>
      <button type="button" class="danger" id="deleteChannelBtn">حذف الروم المحدد</button>
    </div>

    <div id="tab-roles" class="tab">
      <h3>إسناد / إزالة رول</h3>
      <div class="row">
        <select id="roleMemberId"></select>
        <select id="roleId"></select>
      </div>
      <div class="row">
        <button type="button" id="addRoleBtn">إضافة الرول</button>
        <button type="button" class="danger" id="removeRoleBtn">إزالة الرول</button>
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
      <button type="button" class="danger" id="runModBtn">تنفيذ الإجراء</button>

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
      <button type="button" id="saveConfigBtn">حفظ إعدادات اللوجات</button>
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

    function switchTab(name) {
      document.querySelectorAll('.tab').forEach(el => el.classList.remove('active'));
      document.querySelectorAll('.tabs button').forEach(el => el.classList.toggle('active', el.dataset.tab === name));
      document.getElementById('tab-' + name)?.classList.add('active');
      if (name === 'tickets') loadTicketsTab();
    }
    document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.tab)));
    function headers() {
      return { 'Content-Type': 'application/json', 'x-dashboard-token': tokenInput.value.trim() };
    }
    function renderRoleCheckboxes(roles) {
      ['tkt_viewRoleIds', 'tkt_claimRoleIds', 'tkt_closeRoleIds'].forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        el.innerHTML = (roles || []).map(r =>
          '<label class="role-item"><input type="checkbox" value="' + r.id + '" /><span>' + r.name + '</span></label>'
        ).join('');
      });
      loadTicketTypeForm();
    }
    function setCheckedRoles(containerId, roleIds = []) {
      const set = new Set((roleIds || []).map(String));
      document.querySelectorAll('#' + containerId + ' input[type="checkbox"]').forEach(chk => {
        chk.checked = set.has(String(chk.value));
      });
    }
    function getCheckedRoles(containerId) {
      return [...document.querySelectorAll('#' + containerId + ' input[type="checkbox"]:checked')].map(c => c.value);
    }
    function loadTicketTypeForm() {
      const typeKey = document.getElementById('tkt_type').value;
      const cfg = ticketTypesState[typeKey] || {};
      setCheckedRoles('tkt_viewRoleIds', cfg.viewRoleIds || []);
      setCheckedRoles('tkt_claimRoleIds', cfg.claimRoleIds || []);
      setCheckedRoles('tkt_closeRoleIds', cfg.closeRoleIds || []);
      document.getElementById('tkt_logChannelId').value = cfg.logChannelId || '';
      document.getElementById('tkt_transcriptChannelId').value = cfg.transcriptChannelId || '';
      document.getElementById('tkt_allowOpenerClose').checked = Boolean(cfg.allowOpenerClose);
    }
    async function inspectTicketMessages(ticketId) {
      const box = document.getElementById('tickets_chat_viewer');
      box.textContent = 'جاري تحميل المحادثة...';
      const r = await fetch('/api/tickets/' + encodeURIComponent(ticketId) + '/messages', { headers: headers() }).then(x => x.json());
      if (!r.ok) { box.textContent = r.error || 'تعذر تحميل المحادثة'; return; }
      const msgs = r.messages || [];
      box.innerHTML = msgs.length
        ? msgs.map(m => '<div class="chat-msg"><b>' + (m.authorTag || m.authorId || 'مستخدم') + '</b>: ' + (m.content || '(بدون نص)') + '</div>').join('')
        : 'لا توجد رسائل مسجلة لهذه التذكرة.';
    }
    async function loadTicketsTab() {
      const [settingsRes, transcriptsRes, liveRes] = await Promise.all([
        fetch('/api/tickets/settings', { headers: headers() }).then(r => r.json()),
        fetch('/api/tickets/transcripts', { headers: headers() }).then(r => r.json()),
        fetch('/api/tickets/live', { headers: headers() }).then(r => r.json()),
      ]);
      if (settingsRes.ok) { ticketTypesState = settingsRes.types || {}; loadTicketTypeForm(); }
      const liveEl = document.getElementById('tickets_live_list');
      liveEl.innerHTML = (liveRes.ok && liveRes.items?.length)
        ? liveRes.items.map(t => '<div class="list-item"><div><b>#' + (t.number || t.id) + '</b> — ' + (t.typeLabel || t.type || 'تذكرة') + ' (' + (t.status || 'open') + ')</div><button type="button" style="width:auto;margin:0;padding:6px 12px" data-inspect="' + encodeURIComponent(t.channelId || t.number || t.id) + '">عرض المحادثة</button></div>').join('')
        : 'لا توجد تذاكر حالياً.';
      liveEl.querySelectorAll('[data-inspect]').forEach(b => b.addEventListener('click', () => inspectTicketMessages(b.dataset.inspect)));
      const listEl = document.getElementById('tickets_transcripts_list');
      listEl.innerHTML = (transcriptsRes.ok && transcriptsRes.items?.length)
        ? transcriptsRes.items.map(item => '<div class="list-item"><div><b>#' + item.id + '</b> — ' + (item.typeLabel || 'تذكرة') + ' (' + item.messagesCount + ' رسالة)</div><a href="/tickets/' + encodeURIComponent(item.id) + '" target="_blank">Review Ticket</a></div>').join('')
        : 'لا توجد سجلات محفوظة بعد.';
    }
    async function saveToken() {
      const t = tokenInput.value.trim();
      localStorage.setItem('DASHBOARD_TOKEN', t);
      localStorage.setItem('matrix_dashboard_token', t);
      const [ov, mg] = await Promise.all([
        fetch('/api/overview', { headers: headers() }).then(r => r.json()),
        fetch('/api/guild-management', { headers: headers() }).then(r => r.json()),
      ]);
      out({ overview: ov, management: mg });
      if (ov.channels) document.getElementById('channelId').innerHTML = ov.channels.map(c => '<option value="'+c.id+'">#'+c.name+'</option>').join('');
      if (ov.members) {
        const opts = ov.members.map(m => '<option value="'+m.id+'">'+m.displayName+' ('+m.id+')</option>').join('');
        document.getElementById('roleMemberId').innerHTML = opts;
        document.getElementById('modMemberId').innerHTML = opts;
      }
      if (mg.roles) {
        document.getElementById('roleId').innerHTML = mg.roles.map(r => '<option value="'+r.id+'">'+r.name+'</option>').join('');
        renderRoleCheckboxes(mg.roles);
      }
      if (mg.channels) {
        const textCh = mg.channels.filter(c => c.type === 0);
        document.getElementById('deleteChannelId').innerHTML = mg.channels.map(c => '<option value="'+c.id+'">'+c.name+' ('+c.id+')</option>').join('');
        const logOpts = '<option value="">-- غير محدد --</option>' + textCh.map(c => '<option value="'+c.id+'">#'+c.name+'</option>').join('');
        for (const k of logKeys) {
          const el = document.getElementById('cfg_' + k);
          el.innerHTML = logOpts;
          if (mg.config?.[k]) el.value = mg.config[k];
        }
        document.getElementById('tkt_logChannelId').innerHTML = logOpts;
        document.getElementById('tkt_transcriptChannelId').innerHTML = logOpts;
      }
      await loadTicketsTab();
    }
    document.getElementById('saveTokenBtn').addEventListener('click', saveToken);
    document.getElementById('tkt_type').addEventListener('change', loadTicketTypeForm);
    document.getElementById('saveTicketBtn').addEventListener('click', async () => {
      const payload = {
        typeKey: document.getElementById('tkt_type').value,
        viewRoleIds: getCheckedRoles('tkt_viewRoleIds'),
        claimRoleIds: getCheckedRoles('tkt_claimRoleIds'),
        closeRoleIds: getCheckedRoles('tkt_closeRoleIds'),
        logChannelId: document.getElementById('tkt_logChannelId').value || null,
        transcriptChannelId: document.getElementById('tkt_transcriptChannelId').value || null,
        allowOpenerClaim: false,
        allowOpenerClose: document.getElementById('tkt_allowOpenerClose').checked,
      };
      const data = await fetch('/api/tickets/settings', { method: 'POST', headers: headers(), body: JSON.stringify(payload) }).then(r => r.json());
      if (data.ok) ticketTypesState = data.types || ticketTypesState;
      out(data);
    });
    document.getElementById('sendChannelBtn').addEventListener('click', async () => {
      out(await fetch('/api/send-channel', { method: 'POST', headers: headers(), body: JSON.stringify({ channelId: document.getElementById('channelId').value, content: document.getElementById('channelMsg').value }) }).then(r => r.json()));
    });
    document.getElementById('sendDmBtn').addEventListener('click', async () => {
      out(await fetch('/api/send-dm', { method: 'POST', headers: headers(), body: JSON.stringify({ targets: document.getElementById('dmTargets').value, content: document.getElementById('dmMsg').value }) }).then(r => r.json()));
    });
    document.getElementById('createChannelBtn').addEventListener('click', async () => {
      out(await fetch('/api/channels/create', { method: 'POST', headers: headers(), body: JSON.stringify({ name: document.getElementById('newChannelName').value, type: Number(document.getElementById('newChannelType').value) }) }).then(r => r.json()));
      saveToken();
    });
    document.getElementById('deleteChannelBtn').addEventListener('click', async () => {
      out(await fetch('/api/channels/' + encodeURIComponent(document.getElementById('deleteChannelId').value), { method: 'DELETE', headers: headers() }).then(r => r.json()));
      saveToken();
    });
    document.getElementById('addRoleBtn').addEventListener('click', async () => {
      out(await fetch('/api/roles/toggle', { method: 'POST', headers: headers(), body: JSON.stringify({ userId: document.getElementById('roleMemberId').value, roleId: document.getElementById('roleId').value, action: 'add' }) }).then(r => r.json()));
    });
    document.getElementById('removeRoleBtn').addEventListener('click', async () => {
      out(await fetch('/api/roles/toggle', { method: 'POST', headers: headers(), body: JSON.stringify({ userId: document.getElementById('roleMemberId').value, roleId: document.getElementById('roleId').value, action: 'remove' }) }).then(r => r.json()));
    });
    document.getElementById('runModBtn').addEventListener('click', async () => {
      out(await fetch('/api/moderation', { method: 'POST', headers: headers(), body: JSON.stringify({ userId: document.getElementById('modMemberId').value, action: document.getElementById('modAction').value, minutes: Number(document.getElementById('modMinutes').value || 10), reason: document.getElementById('modReason').value || 'Dashboard moderation' }) }).then(r => r.json()));
    });
    document.getElementById('saveConfigBtn').addEventListener('click', async () => {
      const body = {};
      for (const k of logKeys) body[k] = document.getElementById('cfg_' + k).value || null;
      out(await fetch('/api/guild-config', { method: 'POST', headers: headers(), body: JSON.stringify(body) }).then(r => r.json()));
    });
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

  app.get('/api/tickets/settings', (req, res) => {
    try {
      const guild = resolveGuild(req);
      const guildId = guild?.id || process.env.GUILD_ID;
      if (!guildId) {
        return res.status(404).json({ ok: false, error: 'Guild not found' });
      }
      const store = loadStore() || {};
      const types = store.guildConfigs?.[guildId]?.ticketSettings?.types || {};
      return res.json({ ok: true, guildId, typesMeta: TICKET_TYPE_META, types });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.post('/api/tickets/settings', (req, res) => {
    try {
      const guild = resolveGuild(req);
      const guildId = guild?.id || process.env.GUILD_ID;
      if (!guildId) {
        return res.status(404).json({ ok: false, error: 'Guild not found' });
      }

      const {
        typeKey,
        viewRoleIds,
        claimRoleIds,
        closeRoleIds,
        logChannelId,
        transcriptChannelId,
        allowOpenerClose,
      } = req.body || {};

      const validType = TICKET_TYPE_META.some((t) => t.id === typeKey);
      if (!validType) {
        return res.status(400).json({ ok: false, error: 'Invalid ticket typeKey' });
      }

      const store = loadStore() || {};
      store.guildConfigs ??= {};
      const currentGuildCfg = store.guildConfigs[guildId] || {};
      currentGuildCfg.ticketSettings ??= { types: {} };
      currentGuildCfg.ticketSettings.types ??= {};

      currentGuildCfg.ticketSettings.types[typeKey] = {
        viewRoleIds: parseRoleIds(viewRoleIds),
        claimRoleIds: parseRoleIds(claimRoleIds),
        closeRoleIds: parseRoleIds(closeRoleIds),
        logChannelId: logChannelId ? String(logChannelId).trim() : null,
        transcriptChannelId: transcriptChannelId ? String(transcriptChannelId).trim() : null,
        allowOpenerClaim: false,
        allowOpenerClose: Boolean(allowOpenerClose),
        updatedAt: new Date().toISOString(),
      };

      currentGuildCfg.updatedAt = new Date().toISOString();
      store.guildConfigs[guildId] = currentGuildCfg;
      saveStore(store);

      return res.json({
        ok: true,
        guildId,
        typeKey,
        settings: currentGuildCfg.ticketSettings.types[typeKey],
        types: currentGuildCfg.ticketSettings.types,
      });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.get('/api/tickets/live', async (req, res) => {
    try {
      const store = loadStore() || {};
      const tickets = Array.isArray(store.tickets) ? store.tickets : [];
      const items = [...tickets]
        .sort((a, b) => Number(b?.number || 0) - Number(a?.number || 0))
        .slice(0, 50)
        .map((t) => ({
          id: String(t.number ?? t.channelId ?? ''),
          number: t.number ?? null,
          channelId: t.channelId || null,
          type: t.type || 'support',
          typeLabel: t.typeLabel || t.type || 'تذكرة',
          ownerId: t.ownerId || null,
          ownerTag: t.ownerTag || '',
          claimedBy: t.claimedBy || null,
          claimedTag: t.claimedTag || '',
          status: t.status || 'open',
          messagesCount: Array.isArray(t.messages) ? t.messages.length : 0,
        }));

      return res.json({ ok: true, items });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.get('/api/tickets/:ticketId/messages', async (req, res) => {
    try {
      const { ticketId } = req.params;
      const store = loadStore() || {};
      const ticket = findTicketByKey(store, ticketId);

      if (ticket?.channelId && client?.channels) {
        const ch = await client.channels.fetch(String(ticket.channelId)).catch(() => null);
        if (ch?.isTextBased?.()) {
          const fetched = await ch.messages.fetch({ limit: 50 }).catch(() => null);
          if (fetched) {
            const liveMsgs = [...fetched.values()]
              .sort((a, b) => a.createdTimestamp - b.createdTimestamp)
              .map((m) => ({
                authorId: m.author?.id || '',
                authorTag: m.author?.tag || m.author?.username || 'مستخدم',
                content: m.content || '',
                timestamp: new Date(m.createdTimestamp).toISOString(),
              }));
            return res.json({ ok: true, source: 'live', messages: liveMsgs });
          }
        }
      }

      if (!ticket) {
        return res.status(404).json({ ok: false, error: 'Ticket not found' });
      }

      return res.json({
        ok: true,
        source: 'store',
        messages: Array.isArray(ticket.messages) ? ticket.messages : [],
      });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.get('/api/tickets/transcripts', (req, res) => {
    try {
      const store = loadStore() || {};
      const transcripts = store.ticketTranscripts || {};
      const items = Object.entries(transcripts)
        .map(([id, t]) => ({
          id: String(t?.id || id),
          number: t?.number ?? id,
          typeLabel: t?.typeLabel || t?.type || 'تذكرة',
          ownerTag: t?.ownerTag || t?.ownerId || '',
          claimedTag: t?.claimedTag || t?.claimedBy || '',
          closedByTag: t?.closedByTag || t?.closedBy || '',
          messagesCount: Array.isArray(t?.messages) ? t.messages.length : 0,
          savedAt: t?.savedAt || t?.closedAt || '',
        }))
        .sort((a, b) => Number(b.number || 0) - Number(a.number || 0))
        .slice(0, 100);

      return res.json({ ok: true, items });
    } catch (err) {
      return res.status(500).json({ ok: false, error: err.message });
    }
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

      const body = req.body && typeof req.body === 'object' ? req.body : {};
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
        if (key in body) {
          current[key] = body[key] || null;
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
                .setColor(
                  Number.parseInt(String(embedColor || '8b5cf6').replace('#', ''), 16) ||
                    PURPLE_ACCENT
                )
                .setTitle(String(embedTitle).slice(0, 256))
                .setDescription(trimmed.slice(0, 4000))
                .setTimestamp(),
            ],
          }
        : { content: trimmed.slice(0, 2000) };

      const sent = await channel.send(payload);

      const store = loadStore() || {};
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
                    .setColor(PURPLE_ACCENT)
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

      const store = loadStore() || {};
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
    const store = loadStore() || {};
    return res.json({ ok: true, items: (store.webBroadcasts || []).slice(0, 30) });
  });

  app.listen(port, '0.0.0.0', () => {
    console.log(`[WEB PANEL] Running on http://localhost:${port}`);
  });

  return app;
}
