class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

// Permite usar funções async nas rotas do Express.
const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const pad = (n) => String(n).padStart(2, '0');

function todayStr(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function nowStr(d = new Date()) {
  return `${todayStr(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
function timeNowStr(d = new Date()) {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return todayStr(new Date(y, m - 1, d + n));
}
const hhmm = (t) => (t ? String(t).slice(0, 5) : '');

// Texto opcional: devolve null se vazio.
function str(v, max) {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  if (!s) return null;
  if (max && s.length > max) throw new HttpError(400, `Texto excede ${max} caracteres.`);
  return s;
}

function intOrNull(v) {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw new HttpError(400, 'Identificador inválido.');
  return n;
}

function dateOrNull(v, campo = 'Data') {
  if (v === undefined || v === null || v === '') return null;
  const s = String(v).slice(0, 10);
  const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00Z`) : null;
  if (!d || isNaN(d) || d.toISOString().slice(0, 10) !== s) {
    throw new HttpError(400, `${campo} inválida. Use o formato AAAA-MM-DD.`);
  }
  return s;
}

function timeOrNull(v) {
  if (v === undefined || v === null || v === '') return null;
  const s = String(v).trim();
  if (!/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(s)) {
    throw new HttpError(400, 'Horário inválido. Use o formato HH:MM.');
  }
  return s.length === 5 ? `${s}:00` : s;
}

function money(v, campo = 'Valor') {
  if (v === undefined || v === null || v === '') throw new HttpError(400, `Informe o ${campo.toLowerCase()}.`);
  let n;
  if (typeof v === 'number') n = v;
  else {
    const s = String(v).trim();
    n = s.includes(',') ? Number(s.replace(/\./g, '').replace(',', '.')) : Number(s);
  }
  if (!Number.isFinite(n) || n < 0 || n > 99999999.99) {
    throw new HttpError(400, `${campo} inválido.`);
  }
  return Math.round(n * 100) / 100;
}

function telefoneOrNull(v) {
  const s = str(v);
  if (!s) return null;
  const d = s.replace(/\D/g, '');
  if (d.length < 10 || d.length > 13) {
    throw new HttpError(400, 'Telefone inválido. Informe DDD + número.');
  }
  return d;
}

function escapeLike(s) {
  return String(s).replace(/[\\%_]/g, (m) => `\\${m}`);
}
const like = (s) => `%${escapeLike(s)}%`;

function limite(v, padrao = 200, max = 1000) {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? Math.min(n, max) : padrao;
}

module.exports = {
  HttpError, ah, todayStr, nowStr, timeNowStr, addDays, hhmm,
  str, intOrNull, dateOrNull, timeOrNull, money, telefoneOrNull, like, limite,
};
