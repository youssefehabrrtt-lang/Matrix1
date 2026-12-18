import express from 'express';
import { loadStore, saveStore } from '../services/store.js';

export function startWebServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/tickets', (req, res) => {
    const store = loadStore();
    res.json(store.tickets);
  });

  app.get('/api/tickets/:id', (req, res) => {
    const store = loadStore();
    const ticket = store.tickets.find((t) => t.id === req.params.id);
    if (!ticket) return res.status(404).json({ error: 'Not found' });
    res.json(ticket);
  });

  app.post('/api/tickets/:id/status', (req, res) => {
    const key = req.header('x-admin-key');
    if (key !== process.env.WEB_ADMIN_KEY) return res.status(401).json({ error: 'Unauthorized' });

    const store = loadStore();
    const ticket = store.tickets.find((t) => t.id === req.params.id);
    if (!ticket) return res.status(404).json({ error: 'Not found' });

    ticket.status = req.body.status || 'closed';
    saveStore(store);
    res.json(ticket);
  });

  app.get('/', (req, res) => {
    res.type('html').send(`
      <!doctype html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="utf-8">
        <title>لوحة التذاكر والمحادثات</title>
        <style>
          body{font-family:sans-serif;background:#0f1117;color:#eef;margin:0;padding:24px;display:grid;grid-template-columns:340px 1fr;gap:20px}
          .card{background:#181b24;border:1px solid #2b3040;border-radius:10px;padding:14px;margin-bottom:10px;cursor:pointer}
          .msg{background:#12151c;border-right:3px solid #5865f2;padding:10px;margin:8px 0;border-radius:6px}
          button{background:#5865f2;color:#fff;border:0;padding:8px 14px;border-radius:6px;cursor:pointer}
        </style>
      </head>
      <body>
        <div>
          <h2>التذاكر</h2>
          <div id="list">جاري التحميل...</div>
        </div>
        <div>
          <h2>تفاصيل ومحادثة التذكرة</h2>
          <div id="details">اختر تذكرة لعرض المحادثة بين العضو والإدارة.</div>
        </div>
        <script>
          async function loadTickets() {
            const res = await fetch('/api/tickets');
            const tickets = await res.json();
            const list = document.getElementById('list');
            list.innerHTML = tickets.length
              ? tickets.map(t => \`
                  <div class="card" onclick="openTicket('\${t.id}')">
                    <div><b>#\${t.id}</b> — \${t.type || 'عام'} (\${t.status})</div>
                    <small>\${t.userTag || t.userId} — \${t.subject}</small>
                  </div>\`).join('')
              : 'لا توجد تذاكر بعد.';
          }

          async function openTicket(id) {
            const res = await fetch('/api/tickets/' + id);
            const t = await res.json();
            const msgs = (t.messages || []).map(m => \`
              <div class="msg">
                <b>\${m.authorTag}</b> <small>\${new Date(m.timestamp).toLocaleString('ar-EG')}</small>
                <div>\${m.content}</div>
              </div>\`).join('') || '<p>لا توجد رسائل مسجلة بعد.</p>';

            document.getElementById('details').innerHTML = \`
              <div class="card">
                <h3>تذكرة #\${t.id} — \${t.subject}</h3>
                <p>النوع: \${t.type || '-'} | الحالة: <b>\${t.status}</b></p>
                <button onclick="setStatus('\${t.id}', 'closed')">إغلاق التذكرة</button>
              </div>
              \${msgs}
            \`;
          }

          async function setStatus(id, status) {
            const key = prompt('أدخل WEB_ADMIN_KEY:');
            if (!key) return;
            await fetch('/api/tickets/' + id + '/status', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'x-admin-key': key },
              body: JSON.stringify({ status })
            });
            loadTickets();
            openTicket(id);
          }

          loadTickets();
        </script>
      </body>
      </html>
    `);
  });

  const port = Number(process.env.PORT || process.env.WEB_PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Tickets Web Portal listening on port ${port}`);
  });
}
