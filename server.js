const express = require('express');
const { Firestore } = require('@google-cloud/firestore');

const app = express();
app.use(express.json());

// Cloud Run 會自帶預設認證，用這個就好
const projectId = process.env.GOOGLE_CLOUD_PROJECT || process.env.GCP_PROJECT;
const db = new Firestore({ projectId });

// 你等一下在 Cloud Run 環境變數要設定 API_KEY
const API_KEY = process.env.API_KEY || '';

function checkKey(req, res, next) {
const key = (req.body && req.body.apiKey) || req.get('x-api-key') || '';
if (!API_KEY || key === API_KEY) return next();
return res.status(401).json({ ok: false, error: 'bad apiKey' });
}

app.post('/exec', checkKey, async (req, res) => {
const { op, key, value, ttlSec } = req.body || {};
try {
if (op === 'ping') {
return res.json({ ok: true, project: projectId, now: new Date().toISOString(), version: 'run.v1' });
}
if (!key) return res.status(400).json({ ok: false, error: 'key required' });

const col = db.collection('kv');
const now = Date.now();

if (op === 'put') {
const ttl = Math.max(0, Number(ttlSec || 0));
const expireAt = ttl ? new Date(now + ttl * 1000) : null;
await col.doc(String(key)).set({ value, expireAt, updatedAt: new Date(now) });
return res.json({ ok: true });
}

if (op === 'get') {
const snap = await col.doc(String(key)).get();
if (!snap.exists) return res.json({ ok: true, hit: false });
const data = snap.data();
if (data.expireAt && data.expireAt.toDate() < new Date()) {
await col.doc(String(key)).delete().catch(() => {});
return res.json({ ok: true, hit: false });
}
return res.json({ ok: true, hit: true, value: data.value });
}

if (op === 'del') {
await col.doc(String(key)).delete().catch(() => {});
return res.json({ ok: true });
}

return res.status(400).json({ ok: false, error: 'unknown op' });
} catch (err) {
console.error(err);
res.status(500).json({ ok: false, error: String(err.message || err) });
}
});

// Cloud Run 必須監聽 $PORT 且 0.0.0.0
const port = process.env.PORT || 8080;
app.listen(port, '0.0.0.0', () => console.log('listening on ' + port));
