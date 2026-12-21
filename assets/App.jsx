import React, { useState, useEffect, useRef, useCallback } from 'react';

const SUPABASE_URL = 'https://vcbpdriijuxltbjvyqgq.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_pgUT4H0wC4YhGkwnkvHb4w_acJCXOKo';
/* ============================================================
   ШИФРОВАНИЕ ДЛЯ СИНХРОНИЗАЦИИ (AES-GCM + PBKDF2)
============================================================ */
async function deriveKey(pin, saltHex) {
  const enc = new TextEncoder();
  const salt = new Uint8Array(saltHex.match(/.{2}/g).map((h) => parseInt(h, 16)));
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode('a1work|' + String(pin || '')),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

function randomHex(bytes) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  let out = '';
  for (let i = 0; i < a.length; i++) out += a[i].toString(16).padStart(2, '0');
  return out;
}

async function encryptWithPin(obj, pin) {
  const enc = new TextEncoder();
  const saltHex = randomHex(16);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(pin, saltHex);
  const data = enc.encode(JSON.stringify(obj));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data);
  const ctBytes = new Uint8Array(ct);
  let ctHex = '';
  for (let i = 0; i < ctBytes.length; i++) ctHex += ctBytes[i].toString(16).padStart(2, '0');
  let ivHex = '';
  for (let i = 0; i < iv.length; i++) ivHex += iv[i].toString(16).padStart(2, '0');
  return { v: 1, salt: saltHex, iv: ivHex, ct: ctHex };
}

async function decryptWithPin(box, pin) {
  const key = await deriveKey(pin, box.salt);
  const iv = new Uint8Array(box.iv.match(/.{2}/g).map((h) => parseInt(h, 16)));
  const ct = new Uint8Array(box.ct.match(/.{2}/g).map((h) => parseInt(h, 16)));
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
  const text = new TextDecoder().decode(plain);
  return JSON.parse(text);
}
//ВЕРСИЯ ПРОГИ
const CURRENT_VERSION = 13;
const VERSION_URL = 'https://raw.githubusercontent.com/blogertemka-droid/a1beta/main/version.json';
const RELEASE_URL = 'https://github.com/blogertemka-droid/a1beta/releases/download/a1/A1.WORK.apk';

const todayKey = () => new Date().toISOString().slice(0, 10);
const daysLeftInMonth = () => {
  const now = new Date();
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return last - now.getDate() + 1;
};
const monthKey = (d = new Date()) => `d.getFullYear()-{String(d.getMonth() + 1).padStart(2, '0')}`;
const fmt = (x) => Number(x).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const safeDateStr = (dt) => {
  try { const d = new Date(dt); if (isNaN(d.getTime())) return '—'; return d.toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' }); } catch { return '—'; }
};
const safeLongDate = (s) => {
  try { const d = new Date(s); if (isNaN(d.getTime())) return s || '—'; return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', weekday: 'long' }); } catch { return s || '—'; }
};

const defaultMenuOrder = ['counters', 'calc', 'extra', 'reminders', 'shiftTimer', 'schedule', 'memo', 'passwords'];
const menuLabels = {
  counters: '📈 Прогресс', calc: '🧮 Калькулятор', extra: '🕒 Допы', reminders: '📝 Дела',
  shiftTimer: '⏱ Таймер смены', schedule: '📅 Расписание', memo: '📌 Памятка', passwords: '🔐 Пароли',
};
const COLOR_PALETTE = ['#0e7490','#22d3ee','#2e7d32','#4ade80','#5a3d8f','#a855f7','#b91c1c','#ef4444','#d97706','#f59e0b','#db2777','#f472b6'];
const NORMS = { '2026': [151,160,176,166,159,176,175,168,176,176,167,174], '2027': [151,160,176,175,159,176,175,176,176,168,176,182] };
const MONTH_NAMES = ['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];
const WEEKDAYS = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];

const SHIFT_TYPES = [
  { id: 'morning', label: '🌅 Утро', short: 'У', color: '#f59e0b', start: '08:00', end: '16:00' },
  { id: 'day',     label: '☀️ День', short: 'Д', color: '#0e7490', start: '10:00', end: '19:00' },
  { id: 'evening', label: '🌆 Вечер', short: 'В', color: '#a855f7', start: '16:00', end: '00:00' },
  { id: 'night',   label: '🌙 Ночь', short: 'Н', color: '#3730a3', start: '00:00', end: '08:00' },
  { id: 'off',     label: '🏖 Выходной', short: 'Вых', color: '#2e7d32', start: '', end: '' },
  { id: 'custom',  label: '➕ Своё', short: '★', color: '#db2777', start: '09:00', end: '18:00' },
];
const getShiftType = (id) => SHIFT_TYPES.find((s) => s.id === id) || SHIFT_TYPES[SHIFT_TYPES.length - 1];
const hoursBetween = (start, end) => {
  if (!start || !end) return 0;
  const [sh, sm] = String(start).split(':').map(Number);
  const [eh, em] = String(end).split(':').map(Number);
  if ([sh, sm, eh, em].some((n) => isNaN(n))) return 0;
  let mins = (eh * 60 + em) - (sh * 60 + sm);
  if (mins < 0) mins += 24 * 60;
  return mins / 60;
};

/* ============================================================
   БЕЗОПАСНАЯ ЗАПИСЬ localStorage
============================================================ */
let storageWarned = false;
const safeSet = (key, value, onWarn) => {
  try { localStorage.setItem(key, value); return true; }
  catch (e) { if (!storageWarned) { storageWarned = true; if (onWarn) onWarn(key); } return false; }
};

/* ============================================================
   МИГРАЦИЯ
============================================================ */
const DATA_VERSION = 3;
const migrate = () => {
  const v = Number(localStorage.getItem('dataVersion') || 0);
  if (v >= DATA_VERSION) return;
  try {
    const raw = localStorage.getItem('shiftSchedule');
    if (raw) {
      const old = JSON.parse(raw);
      const next = {};
      Object.entries(old).forEach(([k, val]) => {
        if (Array.isArray(val)) next[k] = val;
        else if (val && val.type) next[k] = [{
          id: Date.now() + Math.random(), type: val.type, note: val.note || '',
          customLabel: val.customLabel || '',
          start: val.start || getShiftType(val.type).start || '',
          end: val.end || getShiftType(val.type).end || '',
        }];
      });
      safeSet('shiftSchedule', JSON.stringify(next));
    }
  } catch {}
  safeSet('dataVersion', String(DATA_VERSION));
};

/* ============================================================
   ANDROIDAPI ХЕЛПЕРЫ
============================================================ */
const hasAndroidAPI = () => { try { return typeof AndroidAPI !== 'undefined'; } catch { return false; } };

const A = {
  pending: new Map(),
  sensorListeners: [],
  locationListeners: [],
  screenListeners: [],
  installed: false,

  install() {
    if (this.installed || typeof window === 'undefined') return;
    this.installed = true;
    window.onAndroidEvent = (event, data) => {
      const ev = String(event || '');
      try { console.log('AndroidEvent:', ev, data); } catch {}
      const queue = this.pending.get(ev);
      if (queue && queue.length > 0) {
        const first = queue.shift();
        try { first.resolve(data); } catch {}
        if (queue.length === 0) this.pending.delete(ev);
        return;
      }
      if (ev.toLowerCase().includes('sensor')) this.sensorListeners.forEach((fn) => { try { fn(ev, data); } catch {} });
      if (ev.toLowerCase().includes('location')) this.locationListeners.forEach((fn) => { try { fn(ev, data); } catch {} });
      if (ev.toLowerCase().includes('screen') || ev === 'screenCaptured') this.screenListeners.forEach((fn) => { try { fn(ev, data); } catch {} });
    };
  },

  waitForAny(events, timeoutMs = 60000) {
    const evList = Array.isArray(events) ? events : [events];
    return new Promise((resolve) => {
      let done = false;
      const cleanup = () => {
        evList.forEach((ev) => {
          const arr = this.pending.get(ev); if (!arr) return;
          const idx = arr.findIndex((x) => x.resolve === wrapped);
          if (idx >= 0) arr.splice(idx, 1);
          if (arr.length === 0) this.pending.delete(ev);
        });
      };
      const wrapped = (data) => { if (done) return; done = true; clearTimeout(timer); cleanup(); resolve(data); };
      const timer = setTimeout(() => { if (done) return; done = true; cleanup(); resolve(null); }, timeoutMs);
      evList.forEach((ev) => {
        const arr = this.pending.get(ev) || [];
        arr.push({ resolve: wrapped });
        this.pending.set(ev, arr);
      });
    });
  },
  waitFor(eventName, timeoutMs = 60000) { return this.waitForAny([eventName], timeoutMs); },
  call(name, ...args) {
    if (!hasAndroidAPI() || typeof AndroidAPI[name] !== 'function') return null;
    try { return AndroidAPI[name](...args); } catch (e) { return null; }
  },
};
if (typeof window !== 'undefined') A.install();

const callFirst = (names, ...args) => {
  for (const n of names) {
    if (hasAndroidAPI() && typeof AndroidAPI[n] === 'function') {
      try { return AndroidAPI[n](...args); } catch {}
    }
  }
  return null;
};

const nativeVibrate = (ms = 200) => { if (A.call('vibrate', ms) !== null) return true; try { if (navigator.vibrate) { navigator.vibrate(ms); return true; } } catch {} return false; };
const nativeNotify = (title, body) => { if (A.call('showNotification', title || '', body || '') !== null) return true; try { if (typeof Notification !== 'undefined' && Notification.permission === 'granted') { new Notification(title || '', { body: body || '' }); return true; } } catch {} return false; };
const nativeScheduleNotification = (id, title, body, delayMs, repeatMs = 0) => A.call('scheduleNotification', id, title || '', body || '', delayMs || 1000, repeatMs) !== null;
const nativeCancelScheduledNotification = (id) => A.call('cancelScheduledNotification', id) !== null;
const nativeCopy = (text) => { if (A.call('copyToClipboard', String(text)) !== null) return true; try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(String(text)); return true; } } catch {} return false; };
const nativeShare = (text) => { if (A.call('shareText', String(text)) !== null) return true; try { if (navigator.share) { navigator.share({ text: String(text) }).catch(() => {}); return true; } } catch {} return false; };
const nativeTorch = (on) => A.call('setTorch', !!on) !== null;
const nativeOpenExternal = (url) => { if (A.call('openExternal', url) !== null) return true; try { window.location.href = url; return true; } catch { return false; } };
const nativeWriteAppFile = (name, content, mime = 'application/json') => {
  const rid = 'w_' + Date.now();
  const direct = A.call('writeFile', name, String(content), mime, rid);
  if (direct !== null && direct !== undefined && direct !== false) return true;
  return A.call('writeAppFile', name, String(content)) !== null;
};

const parseNativeResult = (res, fallbackMime = '') => {
  if (!res) return null;
  let obj = res;
  if (typeof res === 'string') {
    try { const parsed = JSON.parse(res); obj = parsed && typeof parsed === 'object' ? parsed : { value: res }; } catch { obj = { value: res }; }
  }
  if (!obj || typeof obj !== 'object') return null;
  const rawB64 = obj.base64 || obj.base64Data || obj.imageBase64 || obj.data || obj.content || obj.value || null;
  const uri = obj.uri || obj.fileUri || obj.url || null;
  const pathVal = obj.path || obj.filePath || obj.localPath || uri || null;
  const name = obj.name || obj.fileName || obj.displayName || (pathVal ? String(pathVal).split('/').pop() : 'file');
  const mime = obj.mime || obj.mimeType || obj.type || fallbackMime || '';
  let base64 = null;
  if (rawB64 && typeof rawB64 === 'string') {
    const rv = rawB64;
    if (rv.indexOf('/') !== 0 && rv.indexOf('content://') !== 0 && rv.indexOf('file://') !== 0) base64 = rv;
  }
  return { base64, uri, path: pathVal, name, mime };
};

const nativeReadAny = async (target) => {
  const rid = 'r_' + Date.now();
  const direct = callFirst(['readFile', 'readUri', 'readAppFile'], target, rid);
  if (direct && direct !== null && direct !== undefined) return parseNativeResult(direct);
  const ev = await A.waitForAny(['readFileResult', 'readResult', 'fileReadResult', 'readUriResult'], 20000);
  return parseNativeResult(ev);
};

const nativeCapturePhoto = async () => {
  const rid = 'cam_' + Date.now();
  const direct = callFirst(['capturePhoto', 'takePhoto', 'pickImage'], rid);
  if (direct && typeof direct === 'object') return parseNativeResult(direct, 'image/jpeg');
  if (typeof direct === 'string' && direct.length > 20) {
    const p = parseNativeResult(direct, 'image/jpeg');
    if (p && (p.uri || p.path || p.base64)) return p;
  }
  const data = await A.waitForAny(['capturePhotoResult', 'photoResult', 'cameraResult', 'imageResult', 'captureResult', 'photoCaptureResult'], 90000);
  const parsed = parseNativeResult(data, 'image/jpeg');
  if (parsed && (parsed.uri || parsed.path) && !parsed.base64) {
    const read = await nativeReadAny(parsed.uri || parsed.path);
    if (read && read.base64) return { ...parsed, base64: read.base64 };
  }
  return parsed;
};

const nativePickFile = async (mime = '*/*') => {
  const rid = 'pick_' + Date.now();
  const direct = callFirst(['pickFile', 'selectFile', 'chooseFile'], mime, rid);
  if (direct && typeof direct === 'object') return parseNativeResult(direct, mime);
  if (typeof direct === 'string' && direct.length > 20) {
    const p = parseNativeResult(direct, mime);
    if (p && (p.uri || p.path || p.base64)) return p;
  }
  const data = await A.waitForAny(['pickFileResult', 'filePickResult', 'pickResult', 'fileResult', 'selectFileResult'], 90000);
  const parsed = parseNativeResult(data, mime);
  if (parsed && (parsed.uri || parsed.path) && !parsed.base64) {
    const read = await nativeReadAny(parsed.uri || parsed.path);
    if (read && read.base64) return { ...parsed, base64: read.base64 };
  }
  return parsed;
};

const nativeOpenSavedFile = (target) => {
  if (!target) return false;
  const names = ['openFile', 'openUrl', 'openExternal', 'viewFile'];
  for (const n of names) {
    const res = A.call(n, target);
    if (res !== null && res !== undefined && res !== false) {
      if (typeof res === 'string') { const s = res.toLowerCase(); if (s !== '' && s !== '0' && s !== 'false' && s.indexOf('error') < 0 && s.indexOf('fail') < 0) return true; } else return true;
    }
  }
  return false;
};

const nativeSecureStore = async (key, value, opts = {}) => {
  const res = A.call('secureStore', key, String(value), JSON.stringify({ requireBiometric: !!opts.requireBiometric, title: opts.title || 'Сохранение' }), `ss_${Date.now()}`);
  if (res === null) return false;
  if (typeof res === 'boolean') return res;
  if (res && typeof res === 'object' && 'success' in res) return !!res.success;
  const data = await A.waitFor('secureStoreResult', 60000);
  return !!(data && data.success);
};
const nativeSecureLoad = async (key, opts = {}) => {
  const res = A.call('secureLoad', key, JSON.stringify({ title: opts.title || 'Открытие' }), `sl_${Date.now()}`);
  if (res === null) return null;
  if (typeof res === 'string' && res.length > 0) { try { const parsed = JSON.parse(res); if (parsed && 'success' in parsed) return parsed.success ? parsed.value : null; } catch {} return res; }
  if (res && typeof res === 'object' && 'success' in res) return res.success ? res.value : null;
  const data = await A.waitFor('secureLoadResult', 60000);
  if (data && data.success) return data.value;
  return null;
};
const nativeBiometricStatus = async () => {
  const direct = A.call('biometricStatus');
  let obj = null;
  if (typeof direct === 'string') { try { obj = JSON.parse(direct); } catch { obj = { available: false }; } } else if (direct && typeof direct === 'object') obj = direct; else obj = await A.waitFor('biometricStatusResult', 5000);
  if (!obj) return { available: false };
  const avail = !!(obj.available || obj.isAvailable || obj.hasBiometric || obj.enrolled || obj.canAuthenticate || obj.biometricAvailable || obj.status === 'available' || obj.status === 'ok' || obj.status === 'enrolled' || obj.strong === true);
  return { ...obj, available: avail };
};
const nativeBiometricAuthenticate = async (title = 'Подтверждение') => {
  const res = A.call('biometricAuthenticate', JSON.stringify({ title, allowDeviceCredential: true }), `bio_${Date.now()}`);
  if (res === null) return false;
  if (typeof res === 'boolean') return res;
  if (res && typeof res === 'object' && 'success' in res) return !!res.success;
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), 60000);
    const orig = window.onAndroidEvent;
    window.onAndroidEvent = (event, data) => {
      try { orig && orig(event, data); } catch {}
      const ev = String(event || '').toLowerCase();
      if (ev.includes('biometric') || ev.includes('auth')) { clearTimeout(timer); window.onAndroidEvent = orig; resolve(!!(data && data.success)); }
    };
  });
};
const nativeGetLocation = async () => {
  const res = A.call('getLocation', `geo_${Date.now()}`);
  if (res === null) return null;
  if (typeof res === 'object' && res !== null) return res;
  return await A.waitForAny(['locationResult', 'geoResult'], 20000);
};
const nativeStartSensor = (type = 'accelerometer', rid = 'acc1') => A.call('startSensor', type, rid) !== null;
const nativeStopAllSensors = () => A.call('stopAllSensors') !== null;

function useDragSort(items, setItems, delay = 400) {
  const [dragIndex, setDragIndex] = useState(null);
  const [overIndex, setOverIndex] = useState(null);
  const startPos = useRef({ x: 0, y: 0 });
  const holdTimer = useRef(null);
  const itemEls = useRef([]);
  const onPointerDown = (e, idx) => {
    if (e.button && e.button !== 0) return;
    startPos.current = { x: e.clientX, y: e.clientY };
    holdTimer.current = setTimeout(() => { setDragIndex(idx); setOverIndex(idx); nativeVibrate(20); }, delay);
  };
  const onPointerMove = (e) => {
    if (dragIndex === null) { const dx = Math.abs(e.clientX - startPos.current.x); const dy = Math.abs(e.clientY - startPos.current.y); if (dx > 8 || dy > 8) { clearTimeout(holdTimer.current); holdTimer.current = null; } return; }
    const y = e.clientY; const els = itemEls.current;
    for (let i = 0; i < els.length; i++) { const el = els[i]; if (!el) continue; const rect = el.getBoundingClientRect(); if (y >= rect.top && y <= rect.bottom && i !== overIndex) { setOverIndex(i); break; } }
  };
  const onPointerUp = () => {
    clearTimeout(holdTimer.current); holdTimer.current = null;
    if (dragIndex !== null && overIndex !== null && dragIndex !== overIndex) { const arr = [...items]; const [moved] = arr.splice(dragIndex, 1); arr.splice(overIndex, 0, moved); setItems(arr); }
    setDragIndex(null); setOverIndex(null);
  };
  return { dragIndex, overIndex, itemEls, handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp, onPointerLeave: onPointerUp } };
}

function useTheme() {
  const [theme, setTheme] = useState(() => { const t = localStorage.getItem('theme') || 'dark'; return t === 'auto' ? 'dark' : t; });
  useEffect(() => { try { localStorage.setItem('theme', theme); } catch {} }, [theme]);
  return { theme, setTheme, effective: theme };
}

class ErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error, info) { try { console.error('App error:', error, info); } catch {} }
  render() {
    if (this.state.error) return (
      <div style={{ minHeight: '100vh', backgroundColor: '#131519', color: '#e8eaee', padding: 24, fontFamily: 'system-ui, sans-serif' }}>
        <h2 style={{ marginBottom: 8 }}>Ошибка отображения</h2>
        <p style={{ fontSize: 13, opacity: 0.8, wordBreak: 'break-word' }}>{String(this.state.error?.message || this.state.error)}</p>
        <div style={{ display: 'flex', gap: 8, marginTop: 16, flexWrap: 'wrap' }}>
          <button type="button" onClick={() => this.setState({ error: null })} style={{ padding: '10px 14px', borderRadius: 10, border: 'none', backgroundColor: '#22d3ee', color: '#0b1a1f', fontWeight: 700 }}>Попробовать снова</button>
          <button type="button" onClick={() => { try { ['reminders','shiftSchedule','extraShifts','counters','history'].forEach((k) => localStorage.removeItem(k)); } catch {} window.location.reload(); }} style={{ padding: '10px 14px', borderRadius: 10, border: 'none', backgroundColor: '#b91c1c', color: '#fff', fontWeight: 700 }}>Сбросить данные</button>
        </div>
      </div>
    );
    return this.props.children;
  }
}

export default function Root() { return (<ErrorBoundary><App /></ErrorBoundary>); }

function App() {
  const [toast, setToast] = useState('');
  const toastTimer = useRef(null);
  const showToast = useCallback((text) => {
    setToast(String(text || ''));
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 2500);
  }, []);
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  useEffect(() => {
    const prevent = (e) => { if (e.touches && e.touches.length > 1) e.preventDefault(); };
    document.addEventListener('touchstart', prevent, { passive: false });
    document.addEventListener('touchmove', prevent, { passive: false });
    return () => { document.removeEventListener('touchstart', prevent); document.removeEventListener('touchmove', prevent); };
  }, []);

  const [notificationsEnabled, setNotificationsEnabled] = useState(() => localStorage.getItem('notificationsEnabled') !== 'false');
  const [onlyReminders, setOnlyReminders] = useState(() => localStorage.getItem('onlyReminders') === 'true');
  const [vibrationEnabled, setVibrationEnabled] = useState(() => localStorage.getItem('vibrationEnabled') !== 'false');
  const [nativeNotificationsEnabled, setNativeNotificationsEnabled] = useState(() => localStorage.getItem('nativeNotificationsEnabled') !== 'false');
  const [persistentNotification, setPersistentNotification] = useState(() => localStorage.getItem('persistentNotification') === 'true');
  const [biometricEnabled, setBiometricEnabled] = useState(() => localStorage.getItem('biometricEnabled') === 'true');
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [shakeEnabled, setShakeEnabled] = useState(() => localStorage.getItem('shakeEnabled') === 'true');
  const [shakeTarget, setShakeTarget] = useState(() => localStorage.getItem('shakeTarget') || 'home');

  useEffect(() => { try { localStorage.setItem('notificationsEnabled', String(notificationsEnabled)); } catch {} }, [notificationsEnabled]);
  useEffect(() => { try { localStorage.setItem('onlyReminders', String(onlyReminders)); } catch {} }, [onlyReminders]);
  useEffect(() => { try { localStorage.setItem('vibrationEnabled', String(vibrationEnabled)); } catch {} }, [vibrationEnabled]);
  useEffect(() => { try { localStorage.setItem('nativeNotificationsEnabled', String(nativeNotificationsEnabled)); } catch {} }, [nativeNotificationsEnabled]);
  useEffect(() => { try { localStorage.setItem('persistentNotification', String(persistentNotification)); } catch {} }, [persistentNotification]);
  useEffect(() => { try { localStorage.setItem('biometricEnabled', String(biometricEnabled)); } catch {} }, [biometricEnabled]);
  useEffect(() => { try { localStorage.setItem('shakeEnabled', String(shakeEnabled)); } catch {} }, [shakeEnabled]);
  useEffect(() => { try { localStorage.setItem('shakeTarget', String(shakeTarget)); } catch {} }, [shakeTarget]);

  useEffect(() => { (async () => { const s = await nativeBiometricStatus(); setBiometricAvailable(!!(s && s.available)); })(); }, []);

  useEffect(() => {
    if (!persistentNotification || !notificationsEnabled) return;
    nativeNotify('Рабочий помощник', 'Приложение активно');
    const iv = setInterval(() => nativeNotify('Рабочий помощник', 'Приложение активно'), 15 * 60 * 1000);
    return () => clearInterval(iv);
  }, [persistentNotification, notificationsEnabled]);

  const notify = useCallback((title, body, kind = 'reminder') => {
    if (!notificationsEnabled) return;
    if (onlyReminders && kind !== 'reminder') return;
    let ok = false;
    if (nativeNotificationsEnabled) ok = nativeNotify(title, body);
    if (vibrationEnabled) nativeVibrate(200);
    if (!ok) { try { if (typeof Notification !== 'undefined' && Notification.permission === 'granted') { new Notification(title || '', { body: body || '' }); ok = true; } } catch {} }
    if (!ok) showToast(`⏰ title{body ? ' — ' + body : ''}`);
  }, [notificationsEnabled, onlyReminders, vibrationEnabled, nativeNotificationsEnabled, showToast]);

  const [pin, setPin] = useState(() => localStorage.getItem('pin') || '');
const [pinInput, setPinInput] = useState('');
const [pinNew, setPinNew] = useState('');
const [pinConfirm, setPinConfirm] = useState('');
const [pinOk, setPinOk] = useState(() => !!localStorage.getItem('pin'));
const [bioBusy, setBioBusy] = useState(false);

const hasPin = !!pin;

const checkPin = () => {
  if (pinInput === pin) { setPinOk(true); setPinInput(''); }
  else { setPinInput(''); showToast('Неверный PIN'); }
};

const createPin = () => {
  if (!/^\d{4}$/.test(pinNew)) { showToast('PIN должен быть из 4 цифр'); return; }
  if (pinNew !== pinConfirm) { showToast('PIN-коды не совпадают'); return; }
  try { localStorage.setItem('pin', pinNew); } catch {}
  setPin(pinNew);
  setPinNew('');
  setPinConfirm('');
  setPinOk(true);
  showToast('PIN установлен');
};

  const bioAutoShown = useRef(false);
  const loginBiometric = async () => {
    if (bioBusy) return;
    setBioBusy(true);
    try { const ok = await nativeBiometricAuthenticate('Вход в приложение'); if (ok) { setPinOk(true); setPinInput(''); } else showToast('Биометрия не подтверждена'); } finally { setBioBusy(false); }
  };
  useEffect(() => {
    if (pinOk || !biometricEnabled || !biometricAvailable || bioAutoShown.current) return;
    bioAutoShown.current = true;
    const t = setTimeout(() => { loginBiometric(); }, 400);
    return () => clearTimeout(t);
  }, [pinOk, biometricEnabled, biometricAvailable]);
  useEffect(() => {
    const onVis = () => { if (document.hidden) bioAutoShown.current = false; else if (!pinOk && biometricEnabled && biometricAvailable) { bioAutoShown.current = true; loginBiometric(); } };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [pinOk, biometricEnabled, biometricAvailable]);

  const { theme, setTheme, effective } = useTheme();
  const [storageError, setStorageError] = useState(false);
  const onStorageWarn = () => setStorageError(true);
  const [screen, setScreen] = useState('home');
  const [inner, setInner] = useState(null);
  const [statsSub, setStatsSub] = useState(null);

  const [counters, setCounters] = useState(() => { try { return JSON.parse(localStorage.getItem('counters') || '[]'); } catch { return []; } });
  const [history, setHistory] = useState(() => { try { return JSON.parse(localStorage.getItem('history') || '{}'); } catch { return {}; } });
  const [monthArchive, setMonthArchive] = useState(() => { try { return JSON.parse(localStorage.getItem('monthArchive') || '{}'); } catch { return {}; } });
  const [lastMonth, setLastMonth] = useState(() => localStorage.getItem('lastMonth') || monthKey());
  const [menuOrder, setMenuOrder] = useState(() => {
    try { const saved = JSON.parse(localStorage.getItem('menuOrder') || 'null'); const base = Array.isArray(saved) ? saved : []; const missing = defaultMenuOrder.filter((k) => !base.includes(k)); return [...base, ...missing]; } catch { return defaultMenuOrder; }
  });
  const [extraShifts, setExtraShifts] = useState(() => { try { return JSON.parse(localStorage.getItem('extraShifts') || '{}'); } catch { return {}; } });
  const [reminders, setReminders] = useState(() => { try { return JSON.parse(localStorage.getItem('reminders') || '[]'); } catch { return []; } });
  const [checklist, setChecklist] = useState(() => { try { return JSON.parse(localStorage.getItem('checklist') || '[]'); } catch { return []; } });
  const [shiftStartTime, setShiftStartTime] = useState(() => localStorage.getItem('shiftStartTime') || '');
  const [shiftDurationMin, setShiftDurationMin] = useState(() => Number(localStorage.getItem('shiftDurationMin') || 480));
  const [shiftStartedAt, setShiftStartedAt] = useState(() => Number(localStorage.getItem('shiftStartedAt') || 0));

  /* ----- синхронизация ----- */
  const [syncId, setSyncId] = useState(() => localStorage.getItem('syncId') || '');
  const [syncStatus, setSyncStatus] = useState('');

  const syncAll = useCallback(async (mode) => {
  if (!syncId) { setSyncStatus('Введите код синхронизации'); return; }

  const pinVal = localStorage.getItem('pin') || '';
  if (!pinVal) {
    setSyncStatus('Сначала установите PIN в Безопасности');
    return;
  }

  setSyncStatus(mode === 'push' ? 'Шифрование и отправка…' : 'Загрузка и расшифровка…');
  try {
    if (mode === 'push') {
      const hasData = (counters && counters.length > 0)
        || (reminders && reminders.length > 0)
        || (checklist && checklist.length > 0)
        || (history && Object.keys(history).length > 0)
        || (extraShifts && Object.keys(extraShifts).length > 0)
        || !!localStorage.getItem('memoSections')
        || !!localStorage.getItem('memoNotes')
        || !!localStorage.getItem('shiftSchedule');

      if (!hasData) {
        setSyncStatus('Нет данных для отправки');
        return;
      }

      const plain = {
        counters, history, monthArchive, extraShifts, menuOrder,
        reminders, checklist,
        lastMonth,
        salary: localStorage.getItem('salary'),
        norm: localStorage.getItem('norm'),
        memoSections: localStorage.getItem('memoSections'),
        memoNotes: localStorage.getItem('memoNotes'),
        shiftSchedule: localStorage.getItem('shiftSchedule'),
        scheduleItems: localStorage.getItem('scheduleItems'),
      };

      const box = await encryptWithPin(plain, pinVal);

      const res = await fetch(`${SUPABASE_URL}/rest/v1/sync_state`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates',
        },
        body: JSON.stringify({ id: syncId, data: { encrypted: box }, updated_at: new Date().toISOString() }),
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      setSyncStatus('✅ Зашифровано и отправлено');
    } else {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/sync_state?id=eq.${encodeURIComponent(syncId)}&select=data`, {
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const arr = await res.json();
      if (!arr || !arr[0] || !arr[0].data) { setSyncStatus('В облаке пусто'); return; }
      const raw = arr[0].data;

      let d = null;
      if (raw.encrypted && raw.encrypted.ct) {
        try {
          d = await decryptWithPin(raw.encrypted, pinVal);
        } catch {
          setSyncStatus('❌ Неверный PIN — данные не расшифрованы');
          return;
        }
      } else {
  setSyncStatus('В облаке старые незашифрованные данные — переотправьте с PIN');
  return;
}

      if (d.counters) localStorage.setItem('counters', JSON.stringify(d.counters));
      if (d.history) localStorage.setItem('history', JSON.stringify(d.history));
      if (d.monthArchive) localStorage.setItem('monthArchive', JSON.stringify(d.monthArchive));
      if (d.extraShifts) localStorage.setItem('extraShifts', JSON.stringify(d.extraShifts));
      if (d.menuOrder) localStorage.setItem('menuOrder', JSON.stringify(d.menuOrder));
      if (d.reminders) localStorage.setItem('reminders', JSON.stringify(d.reminders));
      if (d.checklist) localStorage.setItem('checklist', JSON.stringify(d.checklist));
      if (d.lastMonth) localStorage.setItem('lastMonth', d.lastMonth);
      if (d.salary) localStorage.setItem('salary', String(d.salary));
      if (d.norm) localStorage.setItem('norm', String(d.norm));
      if (d.memoSections) localStorage.setItem('memoSections', typeof d.memoSections === 'string' ? d.memoSections : JSON.stringify(d.memoSections));
      if (d.memoNotes) localStorage.setItem('memoNotes', typeof d.memoNotes === 'string' ? d.memoNotes : JSON.stringify(d.memoNotes));
      if (d.shiftSchedule) localStorage.setItem('shiftSchedule', typeof d.shiftSchedule === 'string' ? d.shiftSchedule : JSON.stringify(d.shiftSchedule));
      if (d.scheduleItems) localStorage.setItem('scheduleItems', typeof d.scheduleItems === 'string' ? d.scheduleItems : JSON.stringify(d.scheduleItems));
      setSyncStatus('✅ Загружено и расшифровано');
      setTimeout(() => { try { window.location.reload(); } catch {} }, 400);
    }
  } catch (e) {
    setSyncStatus('Ошибка: ' + String(e && e.message ? e.message : e));
  }
}, [syncId, counters, history, monthArchive, extraShifts, menuOrder, reminders, checklist, lastMonth]);

  useEffect(() => { migrate(); }, []);
  useEffect(() => { const t = setTimeout(() => safeSet('counters', JSON.stringify(counters), onStorageWarn), 150); return () => clearTimeout(t); }, [counters]);
  useEffect(() => { const t = setTimeout(() => safeSet('history', JSON.stringify(history), onStorageWarn), 150); return () => clearTimeout(t); }, [history]);
  useEffect(() => { const t = setTimeout(() => safeSet('monthArchive', JSON.stringify(monthArchive), onStorageWarn), 150); return () => clearTimeout(t); }, [monthArchive]);
  useEffect(() => { const t = setTimeout(() => safeSet('lastMonth', lastMonth, onStorageWarn), 150); return () => clearTimeout(t); }, [lastMonth]);
  useEffect(() => { const t = setTimeout(() => safeSet('menuOrder', JSON.stringify(menuOrder), onStorageWarn), 150); return () => clearTimeout(t); }, [menuOrder]);
  useEffect(() => { const t = setTimeout(() => safeSet('extraShifts', JSON.stringify(extraShifts), onStorageWarn), 150); return () => clearTimeout(t); }, [extraShifts]);
  useEffect(() => { const t = setTimeout(() => safeSet('reminders', JSON.stringify(reminders), onStorageWarn), 150); return () => clearTimeout(t); }, [reminders]);
  useEffect(() => { const t = setTimeout(() => safeSet('checklist', JSON.stringify(checklist), onStorageWarn), 150); return () => clearTimeout(t); }, [checklist]);
  useEffect(() => {
    const t = setTimeout(() => { safeSet('shiftStartTime', shiftStartTime, onStorageWarn); safeSet('shiftDurationMin', String(shiftDurationMin), onStorageWarn); safeSet('shiftStartedAt', String(shiftStartedAt), onStorageWarn); }, 150);
    return () => clearTimeout(t);
  }, [shiftStartTime, shiftDurationMin, shiftStartedAt]);


  useEffect(() => {
    const cur = monthKey();
    if (cur !== lastMonth) {
      const archive = { ...monthArchive };
      archive[lastMonth] = counters.reduce((acc, c) => { acc[c.name] = c.value; return acc; }, {});
      setMonthArchive(archive); setCounters(counters.map((c) => ({ ...c, value: 0 }))); setLastMonth(cur);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const check = () => {
      const now = Date.now(); const due = [];
      reminders.forEach((r) => { if (!r.notified) { const t = new Date(r.datetime).getTime(); if (!isNaN(t) && t <= now) due.push(r); } });
      if (due.length > 0) {
        const dueIds = new Set(due.map((r) => r.id));
        setReminders((prev) => prev.map((r) => (dueIds.has(r.id) ? { ...r, notified: true } : r)));
        due.forEach((r) => notify('Напоминание', `r.title{r.description ? '\n' + r.description : ''}`, 'reminder'));
      }
    };
    check(); const iv = setInterval(check, 20000); return () => clearInterval(iv);
  }, [reminders, notificationsEnabled, onlyReminders, vibrationEnabled, nativeNotificationsEnabled, notify]);

  const shiftNotifyRef = useRef({ warned: false, done: false });
  useEffect(() => {
    if (!shiftStartedAt) { shiftNotifyRef.current = { warned: false, done: false }; return; }
    const iv = setInterval(() => {
      const totalMs = shiftDurationMin * 60 * 1000; const remaining = totalMs - (Date.now() - shiftStartedAt);
      if (!shiftNotifyRef.current.warned && remaining <= 5 * 60 * 1000 && remaining > 0) { shiftNotifyRef.current.warned = true; notify('Смена', 'До конца смены осталось 5 минут', 'shift'); }
      if (!shiftNotifyRef.current.done && remaining <= 0) { shiftNotifyRef.current.done = true; notify('Смена завершена', 'Рабочая смена окончена', 'shift'); }
    }, 10000);
    return () => clearInterval(iv);
  }, [shiftStartedAt, shiftDurationMin, notificationsEnabled, onlyReminders, vibrationEnabled, nativeNotificationsEnabled, notify]);

  const achievedRef = useRef(null);
  useEffect(() => {
    const ach = getAchievements(counters, monthArchive, history, extraShifts, reminders);
    const ids = ach.filter((a) => a.done).map((a) => a.id);
    if (achievedRef.current === null) { achievedRef.current = new Set(ids); return; }
    const prev = achievedRef.current; const newly = ids.filter((id) => !prev.has(id));
    if (newly.length > 0) { const names = ach.filter((a) => newly.includes(a.id)).map((a) => a.title); notify('🏆 Новое достижение', names.join(', '), 'achievement'); achievedRef.current = new Set([...prev, ...newly]); }
  }, [counters, monthArchive, history, extraShifts, reminders, notificationsEnabled, onlyReminders, notify]);

  const shakeLastRef = useRef(0);
  const shakePendingRef = useRef(false);
  const shakePrevRef = useRef({ x: 0, y: 0, z: 0 });
  useEffect(() => {
    if (!shakeEnabled) { nativeStopAllSensors(); return; }
    nativeStartSensor('accelerometer', 'acc1');
    const handler = (event, data) => {
      try {
        let x, y, z;
        if (data && typeof data === 'object') { if (Array.isArray(data.values) && data.values.length >= 3) [x, y, z] = data.values; else { x = data.x; y = data.y; z = data.z; } }
        if ([x, y, z].some((n) => typeof n !== 'number' || isNaN(n))) return;
        const prev = shakePrevRef.current; const dx = x - prev.x, dy = y - prev.y, dz = z - prev.z; shakePrevRef.current = { x, y, z };
        const delta = Math.sqrt(dx * dx + dy * dy + dz * dz); const now = Date.now();
        if (delta > 18 && now - shakeLastRef.current > 800) {
          shakeLastRef.current = now; if (shakePendingRef.current) return; shakePendingRef.current = true; nativeVibrate(40);
          const target = shakeTarget;
          if (target === 'home') { setScreen('home'); setInner(null); setStatsSub(null); }
          else if (target === 'stats') { setScreen('stats'); setInner(null); setStatsSub(null); }
          else if (target === 'achievements') { setScreen('achievements'); setInner(null); setStatsSub(null); }
          else if (target === 'settings') { setScreen('settings'); setInner(null); setStatsSub(null); }
          else { setScreen('home'); setInner(target); setStatsSub(null); }
          setTimeout(() => { shakePendingRef.current = false; }, 500);
        }
      } catch {}
    };
    A.sensorListeners.push(handler);
    return () => { A.sensorListeners = A.sensorListeners.filter((f) => f !== handler); nativeStopAllSensors(); };
  }, [shakeEnabled, shakeTarget]);

  const changeCounter = (id, delta, manual = false) => {
    let reached = false;
    setCounters((prev) => prev.map((c) => { if (c.id !== id) return c; const next = Math.max(0, c.value + delta); if (c.value < c.goal && next >= c.goal) reached = true; return { ...c, value: next }; }));
    const key = todayKey();
    setHistory((prev) => {
      const day = { ...(prev[key] || {}) }; const c = counters.find((x) => x.id === id);
      if (c) { if (manual) day.__manual = true; else day[c.name] = (day[c.name] || 0) + delta; }
      return { ...prev, [key]: day };
    });
    if (delta > 0 && vibrationEnabled) nativeVibrate(15);
    if (reached) showToast('🎉 Цель достигнута!');
  };

  const setCounterValue = (id, val) => {
    setCounters((prev) => {
      const target = prev.find((c) => c.id === id); const oldVal = target ? target.value : 0; const newVal = Math.max(0, Number(val) || 0); const delta = newVal - oldVal;
      if (delta !== 0 && target) { const key = todayKey(); setHistory((h) => { const day = { ...(h[key] || {}) }; day.__manual = true; return { ...h, [key]: day }; }); }
      return prev.map((c) => (c.id === id ? { ...c, value: newVal } : c));
    });
  };

  const themeStyle = effective === 'dark' ? darkTheme : lightTheme;

  return (
    <div style={{ ...styles.root, backgroundColor: themeStyle.bg, color: themeStyle.text }}>
      <style>{`
        html, body { margin: 0; padding: 0; height: 100%; overflow: hidden; -webkit-tap-highlight-color: transparent; touch-action: manipulation; }
        body { background: ${themeStyle.bg}; }
        * { box-sizing: border-box; }
        input, select, textarea, button { font-family: inherit; }
      `}</style>

      {storageError && (<div style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 2000, backgroundColor: '#b91c1c', color: '#fff', padding: '8px 12px', fontSize: 13, textAlign: 'center' }}>⚠️ Не удалось сохранить данные: хранилище переполнено.</div>)}

      {toast && (<div style={{ position: 'fixed', bottom: 92, left: '50%', transform: 'translateX(-50%)', zIndex: 3000, backgroundColor: 'rgba(0,0,0,0.85)', color: '#fff', padding: '10px 16px', borderRadius: 12, fontSize: 14, fontWeight: 600, maxWidth: '85%', textAlign: 'center', pointerEvents: 'none' }}>{toast}</div>)}

      {!pinOk && (
  <div style={{ position: 'fixed', inset: 0, zIndex: 1000, backgroundColor: themeStyle.bg, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
    {!hasPin ? (
      <>
        <h2 style={{ color: themeStyle.text, marginBottom: 8 }}>Создайте PIN-код</h2>
        <p style={{ color: themeStyle.muted, fontSize: 13, marginBottom: 16, textAlign: 'center' }}>
          Он понадобится для входа и для расшифровки синхронизации.
        </p>
        <input
          type="password" inputMode="numeric" maxLength={4}
          value={pinNew}
          onChange={(e) => setPinNew(e.target.value.replace(/\D/g, ''))}
          placeholder="PIN"
          style={{ ...styles.input, width: 160, textAlign: 'center', fontSize: 24, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }}
        />
        <input
          type="password" inputMode="numeric" maxLength={4}
          value={pinConfirm}
          onChange={(e) => setPinConfirm(e.target.value.replace(/\D/g, ''))}
          placeholder="Повторите PIN"
          style={{ ...styles.input, width: 160, textAlign: 'center', fontSize: 24, marginTop: 10, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }}
        />
        <button type="button" style={{ ...styles.addBtn, marginTop: 12, backgroundColor: themeStyle.accent, color: themeStyle.accentText }} onClick={createPin}>Создать PIN</button>
      </>
    ) : (
      <>
        <h2 style={{ color: themeStyle.text, marginBottom: 16 }}>Введите PIN</h2>
        <input
          type="password" inputMode="numeric" maxLength={4}
          value={pinInput}
          onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
          style={{ ...styles.input, width: 160, textAlign: 'center', fontSize: 24, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }}
        />
        <button type="button" style={{ ...styles.addBtn, marginTop: 12, backgroundColor: themeStyle.accent, color: themeStyle.accentText }} onClick={checkPin}>Войти</button>
        {biometricEnabled && biometricAvailable && (
          <button type="button" disabled={bioBusy} style={{ ...styles.addBtn, marginTop: 10, backgroundColor: themeStyle.cardBg, color: themeStyle.text, border: `1px solid ${themeStyle.border}` }} onClick={loginBiometric}>
            {bioBusy ? '⏳ Ожидание…' : '👆 Войти по отпечатку'}
          </button>
        )}
      </>
    )}
  </div>
)}

      <AppHeader themeStyle={themeStyle} />

      <div style={styles.middle}>
        {screen === 'home' && !inner && (<HomeScreen setInner={setInner} menuOrder={menuOrder} setMenuOrder={setMenuOrder} themeStyle={themeStyle} />)}
        {screen === 'home' && inner === 'calc' && (<Calculator onBack={() => setInner(null)} themeStyle={themeStyle} showToast={showToast} />)}
        {screen === 'home' && inner === 'counters' && (<Counters onBack={() => setInner(null)} counters={counters} setCounters={setCounters} changeCounter={changeCounter} setCounterValue={setCounterValue} themeStyle={themeStyle} />)}
        {screen === 'home' && inner === 'extra' && (<ExtraWork onBack={() => setInner(null)} extraShifts={extraShifts} setExtraShifts={setExtraShifts} themeStyle={themeStyle} />)}
        {screen === 'home' && inner === 'reminders' && (<Reminders onBack={() => setInner(null)} reminders={reminders} setReminders={setReminders} checklist={checklist} setChecklist={setChecklist} themeStyle={themeStyle} showToast={showToast} notificationsEnabled={notificationsEnabled} onlyReminders={onlyReminders} />)}
        {screen === 'home' && inner === 'shiftTimer' && (<ShiftTimer onBack={() => setInner(null)} themeStyle={themeStyle} shiftStartTime={shiftStartTime} setShiftStartTime={setShiftStartTime} shiftDurationMin={shiftDurationMin} setShiftDurationMin={setShiftDurationMin} shiftStartedAt={shiftStartedAt} setShiftStartedAt={setShiftStartedAt} counters={counters} history={history} />)}
        {screen === 'home' && inner === 'schedule' && (<ScheduleScreen onBack={() => setInner(null)} themeStyle={themeStyle} showToast={showToast} />)}
        {screen === 'home' && inner === 'memo' && (<MemoScreen onBack={() => setInner(null)} themeStyle={themeStyle} showToast={showToast} />)}
        {screen === 'home' && inner === 'passwords' && (<PasswordsScreen onBack={() => setInner(null)} themeStyle={themeStyle} showToast={showToast} biometricEnabled={biometricEnabled} pin={pin} />)}
        {screen === 'stats' && !statsSub && (<StatsScreen history={history} monthArchive={monthArchive} counters={counters} extraShifts={extraShifts} themeStyle={themeStyle} onOpenSub={(sub) => setStatsSub(sub)} />)}
        {screen === 'stats' && statsSub === 'extra' && (<StatsExtraPage extraShifts={extraShifts} history={history} counters={counters} themeStyle={themeStyle} onBack={() => setStatsSub(null)} />)}
        {screen === 'stats' && statsSub === 'compare' && (<StatsComparePage history={history} monthArchive={monthArchive} counters={counters} themeStyle={themeStyle} onBack={() => setStatsSub(null)} />)}
        {screen === 'stats' && statsSub === 'plan' && (<StatsPlanPage counters={counters} themeStyle={themeStyle} onBack={() => setStatsSub(null)} />)}
        {screen === 'stats' && statsSub === 'export' && (<StatsExportPage counters={counters} extraShifts={extraShifts} history={history} themeStyle={themeStyle} onBack={() => setStatsSub(null)} showToast={showToast} />)}
        {screen === 'achievements' && (<AchievementsScreen counters={counters} monthArchive={monthArchive} history={history} extraShifts={extraShifts} reminders={reminders} themeStyle={themeStyle} />)}
        {screen === 'settings' && (
          <Settings
            theme={theme} setTheme={setTheme} themeStyle={themeStyle}
            counters={counters} history={history} monthArchive={monthArchive} extraShifts={extraShifts} menuOrder={menuOrder} reminders={reminders} checklist={checklist}
            showToast={showToast}
            notificationsEnabled={notificationsEnabled} setNotificationsEnabled={setNotificationsEnabled}
            onlyReminders={onlyReminders} setOnlyReminders={setOnlyReminders}
            vibrationEnabled={vibrationEnabled} setVibrationEnabled={setVibrationEnabled}
            nativeNotificationsEnabled={nativeNotificationsEnabled} setNativeNotificationsEnabled={setNativeNotificationsEnabled}
            persistentNotification={persistentNotification} setPersistentNotification={setPersistentNotification}
            biometricEnabled={biometricEnabled} setBiometricEnabled={setBiometricEnabled} biometricAvailable={biometricAvailable}
            shakeEnabled={shakeEnabled} setShakeEnabled={setShakeEnabled} shakeTarget={shakeTarget} setShakeTarget={setShakeTarget}
            syncId={syncId} setSyncId={setSyncId} syncStatus={syncStatus}
            onSyncPush={() => syncAll('push')} onSyncPull={() => syncAll('pull')}
          />
        )}
      </div>

      <div style={{ ...styles.fixedMenu, backgroundColor: themeStyle.glassBg, borderColor: themeStyle.border }}>
        <div style={{ ...styles.glassBar, backgroundColor: themeStyle.cardBg, borderColor: themeStyle.border }}>
          <TabBtn icon="🏠" label="Главная" active={screen === 'home'} onClick={() => { setScreen('home'); setInner(null); setStatsSub(null); }} themeStyle={themeStyle} />
          <TabBtn icon="📈" label="Статистика" active={screen === 'stats'} onClick={() => { setScreen('stats'); setInner(null); setStatsSub(null); }} themeStyle={themeStyle} />
          <TabBtn icon="🏆" label="Ачивки" active={screen === 'achievements'} onClick={() => { setScreen('achievements'); setInner(null); setStatsSub(null); }} themeStyle={themeStyle} />
          <TabBtn icon="⚙️" label="Настройки" active={screen === 'settings'} onClick={() => { setScreen('settings'); setInner(null); setStatsSub(null); }} themeStyle={themeStyle} />
        </div>
      </div>
    </div>
  );
}
/* ============================================================
   ОБЩИЕ КОМПОНЕНТЫ
============================================================ */
function Modal({ visible, title, text, onConfirm, onCancel, confirmText = 'Удалить', themeStyle }) {
  if (!visible) return null;
  return (
    <div style={styles.modalBackdrop}>
      <div style={{ ...styles.modalCard, backgroundColor: themeStyle.cardBg, borderColor: themeStyle.border }}>
        <strong style={{ color: themeStyle.text, fontSize: 17 }}>{title}</strong>
        {text && <p style={{ color: themeStyle.muted, fontSize: 14, margin: '8px 0 16px' }}>{text}</p>}
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" style={{ ...styles.addBtn, flex: 1, backgroundColor: themeStyle.btnBg, color: themeStyle.text }} onClick={onCancel}>Отмена</button>
          <button type="button" style={{ ...styles.addBtn, flex: 1, backgroundColor: '#b91c1c', color: '#fff' }} onClick={onConfirm}>{confirmText}</button>
        </div>
      </div>
    </div>
  );
}

function BackButton({ onClick, themeStyle }) {
  return (<button type="button" onClick={onClick} style={{ ...styles.backPill, backgroundColor: themeStyle.cardBg, borderColor: themeStyle.border, color: themeStyle.accent }}>← Назад</button>);
}

function AppHeader({ themeStyle }) {
  return (
    <div style={{ ...styles.appHeader, backgroundColor: themeStyle.bg, borderBottomColor: themeStyle.border }}>
      <div style={{ ...styles.appHeaderTitle, color: themeStyle.text }}>Рабочий помощник</div>
      <div style={{ ...styles.appHeaderSub, color: themeStyle.muted }}>A1 · 2026</div>
    </div>
  );
}

function TabBtn({ icon, label, active, onClick, themeStyle }) {
  return (
    <button type="button" onClick={onClick} style={{ ...styles.tabBtn, backgroundColor: active ? themeStyle.activeBg : 'transparent', color: active ? themeStyle.accent : themeStyle.muted }}>
      <span style={{ fontSize: 18 }}>{icon}</span>
      <span style={{ fontSize: 10, fontWeight: active ? 700 : 500 }}>{label}</span>
    </button>
  );
}

function Row({ k, v, bold, themeStyle }) {
  return (<div style={{ ...styles.row, borderBottomColor: themeStyle.border }}><span style={{ color: themeStyle.muted }}>{k}</span><span style={{ fontWeight: bold ? '700' : '400', color: themeStyle.text }}>{v}</span></div>);
}

/* ============================================================
   ГЛАВНАЯ
============================================================ */
function HomeScreen({ setInner, menuOrder, setMenuOrder, themeStyle }) {
  const [edit, setEdit] = useState(false);
  const { dragIndex, overIndex, itemEls, handlers } = useDragSort(menuOrder, setMenuOrder);

  const move = (idx, dir) => {
    const arr = [...menuOrder]; const j = idx + dir;
    if (j < 0 || j >= arr.length) return;
    [arr[idx], arr[j]] = [arr[j], arr[idx]]; setMenuOrder(arr);
  };

  return (
    <div style={styles.page}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <span style={{ ...styles.subtitle, color: themeStyle.muted, marginBottom: 0 }}>Главное меню</span>
        <button type="button" style={themeStyle.toggle} onClick={() => setEdit(!edit)}>{edit ? '✓ Готово' : '✎ Изменить'}</button>
      </div>

      <div style={styles.grid2}>
        {menuOrder.map((key, idx) => (
          <div key={key} ref={(el) => { itemEls.current[idx] = el; }}
            onPointerDown={(e) => handlers.onPointerDown(e, idx)}
            onPointerMove={handlers.onPointerMove}
            onPointerUp={handlers.onPointerUp}
            onPointerCancel={handlers.onPointerCancel}
            onPointerLeave={handlers.onPointerLeave}
            style={{
              display: 'flex', flexDirection: 'column', gap: 6,
              opacity: dragIndex === idx ? 0.6 : 1,
              border: overIndex === idx && dragIndex !== null && dragIndex !== idx ? `2px dashed ${themeStyle.accent}` : '2px solid transparent',
              borderRadius: 20, touchAction: dragIndex !== null ? 'none' : 'auto',
            }}>
            <button type="button"
              style={{ ...themeStyle.bigBtn, textAlign: 'center', height: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15 }}
              onClick={() => { if (dragIndex !== null) return; setInner(key); }}>
              {menuLabels[key] || key}
            </button>
            {edit && (
              <div style={{ display: 'flex', gap: 6, justifyContent: 'center' }}>
                <button type="button" style={themeStyle.toggle} onClick={() => move(idx, -1)}>↑</button>
                <button type="button" style={themeStyle.toggle} onClick={() => move(idx, 1)}>↓</button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ============================================================
   ПАМЯТКА
============================================================ */
function MemoScreen({ onBack, themeStyle, showToast }) {
  const [sections, setSections] = useState(() => { try { return JSON.parse(localStorage.getItem('memoSections') || '[]'); } catch { return []; } });
  const [notes, setNotes] = useState(() => { try { return JSON.parse(localStorage.getItem('memoNotes') || '{}'); } catch { return {}; } });

  const [query, setQuery] = useState('');
  const [editMode, setEditMode] = useState(false);
  const [showAddSection, setShowAddSection] = useState(false);
  const [newSectionTitle, setNewSectionTitle] = useState('');
  const [newSectionLocked, setNewSectionLocked] = useState(false);

  const [openSection, setOpenSection] = useState(null);
  const [noteQuery, setNoteQuery] = useState('');
  const [showAddNote, setShowAddNote] = useState(false);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [noteLink, setNoteLink] = useState('');
  const [notePhoto, setNotePhoto] = useState(null);
  const [noteFile, setNoteFile] = useState(null);
  const [noteGeo, setNoteGeo] = useState(null);
  const [noteEditMode, setNoteEditMode] = useState(false);
  const [preview, setPreview] = useState(null);
  const [busyAttach, setBusyAttach] = useState(false);

  useEffect(() => { const t = setTimeout(() => { try { localStorage.setItem('memoSections', JSON.stringify(sections)); } catch {} }, 150); return () => clearTimeout(t); }, [sections]);
  useEffect(() => { const t = setTimeout(() => { try { localStorage.setItem('memoNotes', JSON.stringify(notes)); } catch {} }, 150); return () => clearTimeout(t); }, [notes]);

  const unlockSection = async (sec) => {
    if (!sec.locked) return true;
    const ok = await nativeBiometricAuthenticate(`Открыть «${sec.title}»`);
    if (!ok) { showToast && showToast('Биометрия не подтверждена'); return false; }
    return true;
  };

  const openSectionHandler = async (s) => {
    const ok = await unlockSection(s);
    if (!ok) return;
    setOpenSection(s.id); setNoteQuery(''); setNoteEditMode(false);
  };

  const addSection = () => {
    if (!newSectionTitle.trim()) return;
    const sec = { id: Date.now(), title: newSectionTitle.trim(), locked: !!newSectionLocked };
    setSections([...sections, sec]);
    setNewSectionTitle(''); setNewSectionLocked(false); setShowAddSection(false);
    showToast && showToast(sec.locked ? 'Защищённый раздел добавлен' : 'Раздел добавлен');
  };

  const removeSection = (id) => {
    setSections(sections.filter((s) => s.id !== id));
    const copy = { ...notes }; delete copy[id]; setNotes(copy);
  };

  const addNote = () => {
    if (!openSection) return;
    if (!noteTitle.trim() && !noteBody.trim()) return;
    const list = notes[openSection] || [];
    const newNote = {
      id: Date.now(),
      title: noteTitle.trim() || 'Без названия',
      body: noteBody.trim(),
      link: noteLink.trim(),
      photo: notePhoto,
      file: noteFile,
      geo: noteGeo,
    };
    setNotes({ ...notes, [openSection]: [...list, newNote] });
    setNoteTitle(''); setNoteBody(''); setNoteLink('');
    setNotePhoto(null); setNoteFile(null); setNoteGeo(null);
    setShowAddNote(false);
  };

  const removeNote = (sectionId, noteId) => {
    const list = (notes[sectionId] || []).filter((n) => n.id !== noteId);
    setNotes({ ...notes, [sectionId]: list });
  };

  const toDataUrl = (item) => {
    if (!item) return null;
    if (item.base64) {
      if (item.base64.indexOf('data:') === 0) return item.base64;
      const mime = item.mime || (item.name && /\.(jpg|jpeg)$/i.test(item.name) ? 'image/jpeg' : item.name && /\.png$/i.test(item.name) ? 'image/png' : 'image/jpeg');
      return `data:mime;base64,{item.base64}`;
    }
    return item.uri || item.path || null;
  };

  const takePhoto = async () => {
    if (busyAttach) return;
    setBusyAttach(true);
    try {
      const res = await nativeCapturePhoto();
      if (!res) { showToast && showToast('Камера недоступна или отменена'); return; }
      const dataUrl = toDataUrl(res);
      if (res.base64 || res.uri || res.path) {
        setNotePhoto({
          base64: res.base64 ? (res.base64.indexOf('data:') === 0 ? res.base64 : `data:image/jpeg;base64,${res.base64}`) : null,
          uri: res.uri || null,
          path: res.path || null,
          name: res.name || `photo_${Date.now()}.jpg`,
          mime: res.mime || 'image/jpeg',
          preview: dataUrl,
        });
        showToast && showToast('Фото добавлено');
      } else {
        showToast && showToast('Не удалось получить фото');
      }
    } catch (e) {
      showToast && showToast('Ошибка камеры');
    } finally {
      setBusyAttach(false);
    }
  };

  const pickFile = async (mime) => {
    if (busyAttach) return;
    setBusyAttach(true);
    try {
      const res = await nativePickFile(mime || '*/*');
      if (!res) { showToast && showToast('Файл не выбран'); return; }
      if (res.base64 || res.uri || res.path) {
        setNoteFile({
          name: res.name || 'file',
          mime: res.mime || mime || 'application/octet-stream',
          base64: res.base64 || null,
          uri: res.uri || null,
          path: res.path || null,
        });
        showToast && showToast('Файл добавлен');
      } else {
        showToast && showToast('Не удалось получить файл');
      }
    } catch (e) {
      showToast && showToast('Ошибка выбора файла');
    } finally {
      setBusyAttach(false);
    }
  };

  const takeGeo = async () => {
    try {
      const res = await nativeGetLocation();
      if (!res) { showToast && showToast('Геолокация недоступна'); return; }
      const lat = res.latitude ?? res.lat ?? (res.coords && res.coords.latitude);
      const lng = res.longitude ?? res.lng ?? (res.coords && res.coords.longitude);
      if (typeof lat === 'number' && typeof lng === 'number') {
        setNoteGeo({ lat, lng });
        showToast && showToast('Геометка добавлена');
      } else {
        showToast && showToast('Не удалось получить координаты');
      }
    } catch (e) { showToast && showToast('Ошибка геолокации'); }
  };

  const openStoredFile = async (item) => {
    if (!item) return;
    const target = item.uri || item.path;
    if (target) {
      const ok = nativeOpenSavedFile(target);
      if (ok) return;
    }
    if (item.base64) {
      const mime = item.mime || 'application/octet-stream';
      const isImg = mime.indexOf('image/') === 0;
      const isPdf = mime.indexOf('pdf') >= 0 || (item.name && /\.pdf$/i.test(item.name));
      if (isImg) {
        setPreview({ url: `data:mime;base64,{item.base64}`, name: item.name || 'photo', isImage: true });
        return;
      }
      if (isPdf) {
        const okOpen = target ? nativeOpenSavedFile(target) : false;
        if (!okOpen) {
          const okWrite = nativeWriteAppFile(item.name || 'document.pdf', item.base64, 'application/pdf');
          if (!okWrite) {
            setPreview({ url: `data:application/pdf;base64,${item.base64}`, name: item.name || 'document.pdf', isImage: false });
          } else {
            showToast && showToast('PDF сохранён — откройте его через «Файлы»');
          }
        }
        return;
      }
      setPreview({ url: `data:mime;base64,{item.base64}`, name: item.name || 'file', isImage: false });
      return;
    }
    showToast && showToast('Файл недоступен');
  };

  const filteredSections = query.trim()
    ? sections.filter((s) => s.title.toLowerCase().includes(query.trim().toLowerCase()))
    : sections;

  if (openSection) {
    const section = sections.find((s) => s.id === openSection);
    if (!section) { setOpenSection(null); return null; }
    const list = notes[openSection] || [];
    const filteredNotes = noteQuery.trim()
      ? list.filter((n) => ((n.title || '') + ' ' + (n.body || '')).toLowerCase().includes(noteQuery.trim().toLowerCase()))
      : list;

    return (
      <div style={styles.page}>
        <div style={styles.headerRow}>
          <BackButton onClick={() => { setOpenSection(null); setNoteQuery(''); setNoteEditMode(false); }} themeStyle={themeStyle} />
          <h2 style={{ ...styles.h2, color: themeStyle.text }}>{section.locked ? '🔒 ' : ''}{section.title}</h2>
          <button type="button" style={{ ...themeStyle.toggle, marginLeft: 'auto' }} onClick={() => setNoteEditMode(!noteEditMode)}>
            {noteEditMode ? '✓ Готово' : '✎'}
          </button>
        </div>

        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          <input style={{ ...styles.input, flex: 1, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }} type="search" placeholder="🔎 Поиск по записям…" value={noteQuery} onChange={(e) => setNoteQuery(e.target.value)} />
          <button type="button" style={{ ...styles.addBtn, backgroundColor: themeStyle.accent, color: themeStyle.accentText, padding: '10px 16px', fontSize: 18, fontWeight: 700 }} onClick={() => setShowAddNote(true)}>+</button>
        </div>

        {list.length === 0 && (<p style={{ color: themeStyle.muted }}>Пока нет записей. Нажми «+» — добавь заметку.</p>)}
        {list.length > 0 && filteredNotes.length === 0 && (<p style={{ color: themeStyle.muted }}>Ничего не найдено по «{noteQuery}».</p>)}

        {filteredNotes.map((n) => (
          <div key={n.id} style={{ ...themeStyle.counterCard }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
              <div style={{ flex: 1 }}>
                <strong style={{ color: themeStyle.text, fontSize: 14 }}>{n.title}</strong>
                {n.body && <div style={{ color: themeStyle.muted, fontSize: 13, marginTop: 4, whiteSpace: 'pre-wrap' }}>{n.body}</div>}
                {n.photo && (
                  <div style={{ marginTop: 6 }}>
                    {(n.photo.base64 || n.photo.preview) ? (
                      <img src={n.photo.base64 || n.photo.preview} alt={n.photo.name || 'photo'} style={{ maxWidth: '100%', maxHeight: 160, borderRadius: 8 }} onClick={() => setPreview({ url: n.photo.base64 || n.photo.preview, name: n.photo.name, isImage: true })} />
                    ) : (
                      <button type="button" style={{ ...styles.addBtn, backgroundColor: themeStyle.btnBg, color: themeStyle.text }} onClick={() => openStoredFile(n.photo)}>📷 Открыть фото</button>
                    )}
                  </div>
                )}
                {n.file && (
                  <div style={{ marginTop: 6 }}>
                    <button type="button" style={{ ...styles.addBtn, backgroundColor: themeStyle.btnBg, color: themeStyle.text }} onClick={() => openStoredFile(n.file)}>
                      📄 {n.file.name}
                    </button>
                  </div>
                )}
                {n.link && (
                  <div style={{ marginTop: 6 }}>
                    <button type="button" style={{ ...styles.addBtn, backgroundColor: themeStyle.btnBg, color: themeStyle.text }} onClick={() => setPreview({ url: n.link, name: n.link, isLink: true })}>🔗 Открыть ссылку</button>
                  </div>
                )}
                {n.geo && (
                  <div style={{ marginTop: 6, fontSize: 12, color: themeStyle.muted }}>
                    📍 {n.geo.lat.toFixed(5)}, {n.geo.lng.toFixed(5)}
                    <button type="button" style={{ ...styles.addBtn, marginLeft: 8, padding: '4px 8px', fontSize: 12, backgroundColor: themeStyle.btnBg, color: themeStyle.text }} onClick={() => setPreview({ url: `https://maps.google.com/?q=n.geo.lat,{n.geo.lng}`, name: 'Карта', isLink: true })}>Карта</button>
                  </div>
                )}
              </div>
              <button type="button" style={{ ...styles.addBtn, padding: '6px 10px', fontSize: 13, backgroundColor: themeStyle.btnBg, color: themeStyle.text }} onClick={() => { const t = `${n.title}\n${n.body}`.trim(); const ok = nativeShare(t); if (!ok) { nativeCopy(t); showToast && showToast('Скопировано (share недоступен)'); } }}>📤</button>
              {noteEditMode && (<button type="button" style={styles.delBtn} onClick={() => removeNote(openSection, n.id)}>✕</button>)}
            </div>
          </div>
        ))}

        {showAddNote && (
          <div style={styles.modalBackdrop}>
            <div style={{ ...styles.modalCard, maxWidth: 460, backgroundColor: themeStyle.cardBg, borderColor: themeStyle.border }}>
              <strong style={{ color: themeStyle.text, fontSize: 16 }}>Новая запись</strong>

              <input style={{ ...styles.input, marginTop: 10, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }} placeholder="Заголовок" value={noteTitle} onChange={(e) => setNoteTitle(e.target.value)} />
              <textarea style={{ ...styles.input, marginTop: 8, minHeight: 90, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }} placeholder="Текст заметки…" value={noteBody} onChange={(e) => setNoteBody(e.target.value)} />
              <input style={{ ...styles.input, marginTop: 8, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }} placeholder="Ссылка (https://…)" value={noteLink} onChange={(e) => setNoteLink(e.target.value)} />

              <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                <button type="button" disabled={busyAttach} style={{ ...styles.addBtn, backgroundColor: themeStyle.btnBg, color: themeStyle.text }} onClick={takePhoto}>📷 Фото</button>
                <button type="button" disabled={busyAttach} style={{ ...styles.addBtn, backgroundColor: themeStyle.btnBg, color: themeStyle.text }} onClick={() => pickFile('*/*')}>📄 Файл / PDF</button>
                <button type="button" style={{ ...styles.addBtn, backgroundColor: themeStyle.btnBg, color: themeStyle.text }} onClick={takeGeo}>📍 Геометка</button>
              </div>

              {(notePhoto || noteFile || noteGeo) && (
                <div style={{ marginTop: 10, fontSize: 12, color: themeStyle.muted }}>
                  {notePhoto && <div>📷 {notePhoto.name}</div>}
                  {noteFile && <div>📄 {noteFile.name}</div>}
                  {noteGeo && <div>📍 {noteGeo.lat.toFixed(5)}, {noteGeo.lng.toFixed(5)}</div>}
                </div>
              )}

              <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                <button type="button" style={{ ...styles.addBtn, flex: 1, backgroundColor: themeStyle.accent, color: themeStyle.accentText }} onClick={addNote}>Сохранить</button>
                <button type="button" style={{ ...styles.addBtn, flex: 1, backgroundColor: themeStyle.btnBg, color: themeStyle.text }} onClick={() => { setShowAddNote(false); setNoteTitle(''); setNoteBody(''); setNoteLink(''); setNotePhoto(null); setNoteFile(null); setNoteGeo(null); }}>Отмена</button>
              </div>
            </div>
          </div>
        )}

        {preview && (
          <div style={styles.fullscreenBackdrop}>
            <div style={{ ...styles.fullscreenCard, backgroundColor: themeStyle.cardBg, borderColor: themeStyle.border }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', borderBottom: `1px solid ${themeStyle.border}` }}>
                <strong style={{ color: themeStyle.text, fontSize: 15, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{preview.name}</strong>
                {preview.isLink && (<button type="button" style={{ ...styles.addBtn, backgroundColor: themeStyle.btnBg, color: themeStyle.text, marginLeft: 8, padding: '6px 10px', fontSize: 13 }} onClick={() => nativeOpenExternal(preview.url)}>↗ Внешне</button>)}
                <button type="button" style={{ ...styles.addBtn, backgroundColor: themeStyle.accent, color: themeStyle.accentText, marginLeft: 6, padding: '6px 10px', fontSize: 13 }} onClick={() => setPreview(null)}>Закрыть</button>
              </div>
              {preview.isImage && preview.url ? (
                <div style={{ flex: 1, overflow: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#000' }}>
                  <img src={preview.url} alt={preview.name} style={{ maxWidth: '100%', maxHeight: '100%' }} />
                </div>
              ) : (
                <iframe src={preview.url} title={preview.name || 'Просмотр'} style={{ flex: 1, width: '100%', border: 'none', backgroundColor: '#fff' }} allow="clipboard-write; fullscreen" />
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div style={styles.page}>
      <div style={styles.headerRow}>
        <BackButton onClick={onBack} themeStyle={themeStyle} />
        <h2 style={{ ...styles.h2, color: themeStyle.text }}>Памятка</h2>
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <input style={{ ...styles.input, flex: 1, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }} type="search" placeholder="🔎 Поиск по разделам…" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button type="button" style={{ ...styles.addBtn, backgroundColor: themeStyle.accent, color: themeStyle.accentText, padding: '10px 16px', fontSize: 18, fontWeight: 700 }} onClick={() => setShowAddSection(true)}>+</button>
        <button type="button" style={{ ...themeStyle.toggle }} onClick={() => setEditMode(!editMode)}>{editMode ? '✓' : '✎'}</button>
      </div>

      {sections.length === 0 && (<p style={{ color: themeStyle.muted }}>Пока нет разделов. Нажми «+» — создай первый (например, «Мобильная сеть»).</p>)}
      {sections.length > 0 && filteredSections.length === 0 && (<p style={{ color: themeStyle.muted }}>Ничего не найдено по «{query}».</p>)}

      {filteredSections.map((s) => {
        const count = (notes[s.id] || []).length;
        return (
          <div key={s.id} style={{ ...themeStyle.counterCard, display: 'flex', alignItems: 'center', gap: 8 }}>
            <button type="button" style={{ flex: 1, textAlign: 'left', background: 'transparent', border: 'none', padding: 0, cursor: 'pointer' }} onClick={() => openSectionHandler(s)}>
              <div style={{ color: themeStyle.text, fontSize: 15, fontWeight: 600 }}>📂 {s.locked ? '🔒 ' : ''}{s.title}</div>
              <div style={{ color: themeStyle.muted, fontSize: 12, marginTop: 2 }}>Записей: {count}</div>
            </button>
            {editMode && (<button type="button" style={styles.delBtn} onClick={() => removeSection(s.id)}>✕</button>)}
          </div>
        );
      })}

      {showAddSection && (
        <div style={styles.modalBackdrop}>
          <div style={{ ...styles.modalCard, backgroundColor: themeStyle.cardBg, borderColor: themeStyle.border }}>
            <strong style={{ color: themeStyle.text, fontSize: 16 }}>Новый раздел</strong>
            <input style={{ ...styles.input, marginTop: 10, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }} placeholder="Название раздела" value={newSectionTitle} onChange={(e) => setNewSectionTitle(e.target.value)} />
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, color: themeStyle.text, fontSize: 13 }}>
              <input type="checkbox" checked={newSectionLocked} onChange={(e) => setNewSectionLocked(e.target.checked)} />
              🔒 Защитить биометрией
            </label>
            <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
              <button type="button" style={{ ...styles.addBtn, flex: 1, backgroundColor: themeStyle.accent, color: themeStyle.accentText }} onClick={addSection}>Создать</button>
              <button type="button" style={{ ...styles.addBtn, flex: 1, backgroundColor: themeStyle.btnBg, color: themeStyle.text }} onClick={() => { setShowAddSection(false); setNewSectionTitle(''); setNewSectionLocked(false); }}>Отмена</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================
   ПАРОЛИ
============================================================ */
function PasswordsScreen({ onBack, themeStyle, showToast, biometricEnabled, pin }) {
  const [unlocked, setUnlocked] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [entries, setEntries] = useState([]);
  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState('');
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(false);

  const SECURE_KEY = 'passwords_vault_v1';

  const loadEntries = async () => {
    setLoading(true);
    try {
      const raw = await nativeSecureLoad(SECURE_KEY, { title: 'Открыть пароли' });
      if (raw) {
        try { const parsed = JSON.parse(raw); setEntries(Array.isArray(parsed) ? parsed : []); } catch { setEntries([]); }
      } else setEntries([]);
    } catch { setEntries([]); }
    finally { setLoading(false); }
  };

  const saveEntries = async (list) => {
    setEntries(list);
    const ok = await nativeSecureStore(SECURE_KEY, JSON.stringify(list), { requireBiometric: false, title: 'Сохранить пароли' });
    if (!ok) showToast && showToast('Ошибка сохранения');
  };

  const tryUnlockPin = () => {
    if (!pin) { setUnlocked(true); setPinInput(''); loadEntries(); return; }
    if (pinInput === pin) { setUnlocked(true); setPinInput(''); loadEntries(); }
    else { setPinInput(''); showToast && showToast('Неверный PIN'); }
  };

  const tryUnlockBio = async () => {
    const ok = await nativeBiometricAuthenticate('Открыть пароли');
    if (ok) { setUnlocked(true); loadEntries(); }
    else showToast && showToast('Биометрия не подтверждена');
  };

  const addEntry = async () => {
    if (!title.trim() || !password.trim()) return;
    const newEntry = { id: Date.now(), title: title.trim(), login: login.trim(), password: password.trim(), note: note.trim() };
    await saveEntries([...entries, newEntry]);
    setTitle(''); setLogin(''); setPassword(''); setNote(''); setShowAdd(false);
  };

  const removeEntry = async (id) => { await saveEntries(entries.filter((e) => e.id !== id)); };

  if (!unlocked) {
    return (
      <div style={styles.page}>
        <div style={styles.headerRow}>
          <BackButton onClick={onBack} themeStyle={themeStyle} />
          <h2 style={{ ...styles.h2, color: themeStyle.text }}>🔐 Пароли</h2>
        </div>
        <div style={{ ...themeStyle.counterCard }}>
          <strong style={{ color: themeStyle.text }}>
            {pin ? 'Требуется подтверждение' : 'PIN не установлен'}
          </strong>
          <p style={{ color: themeStyle.muted, fontSize: 12, marginTop: 6 }}>
            {pin ? 'Введите PIN или подтвердите биометрией.' : 'PIN не задан — можно открыть пароли без подтверждения.'}
          </p>
          {pin && (
            <input type="password" inputMode="numeric" maxLength={4} value={pinInput} onChange={(e) => setPinInput(e.target.value)} placeholder="PIN" style={{ ...styles.input, marginTop: 10, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border, textAlign: 'center', fontSize: 22 }} />
          )}
          <button type="button" style={{ ...styles.addBtn, marginTop: 10, width: '100%', backgroundColor: themeStyle.accent, color: themeStyle.accentText }} onClick={tryUnlockPin}>
            {pin ? 'Войти по PIN' : 'Открыть пароли'}
          </button>
          {biometricEnabled && (
            <button type="button" style={{ ...styles.addBtn, marginTop: 8, width: '100%', backgroundColor: themeStyle.cardBg, color: themeStyle.text, border: `1px solid ${themeStyle.border}` }} onClick={tryUnlockBio}>👆 Войти по отпечатку</button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div style={styles.page}>
      <div style={styles.headerRow}>
        <BackButton onClick={onBack} themeStyle={themeStyle} />
        <h2 style={{ ...styles.h2, color: themeStyle.text }}>🔐 Пароли</h2>
        <button type="button" style={{ ...styles.addBtn, marginLeft: 'auto', backgroundColor: themeStyle.accent, color: themeStyle.accentText }} onClick={() => setShowAdd(true)}>+ Добавить</button>
      </div>

      {loading && <p style={{ color: themeStyle.muted }}>Загрузка…</p>}
      {!loading && entries.length === 0 && (<p style={{ color: themeStyle.muted }}>Нет сохранённых паролей. Нажми «+ Добавить».</p>)}

      {entries.map((e) => (
        <div key={e.id} style={{ ...themeStyle.counterCard }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ flex: 1 }}>
              <strong style={{ color: themeStyle.text }}>{e.title}</strong>
              {e.login && <div style={{ color: themeStyle.muted, fontSize: 13 }}>{e.login}</div>}
              <div style={{ display: 'flex', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
                <button type="button" style={{ ...styles.addBtn, padding: '6px 10px', fontSize: 12, backgroundColor: themeStyle.btnBg, color: themeStyle.text }} onClick={() => { nativeCopy(e.password); showToast && showToast('Пароль скопирован'); }}>📋 Пароль</button>
                {e.login && (<button type="button" style={{ ...styles.addBtn, padding: '6px 10px', fontSize: 12, backgroundColor: themeStyle.btnBg, color: themeStyle.text }} onClick={() => { nativeCopy(e.login); showToast && showToast('Логин скопирован'); }}>📋 Логин</button>)}
              </div>
              {e.note && <div style={{ color: themeStyle.muted, fontSize: 12, marginTop: 4 }}>{e.note}</div>}
            </div>
            <button type="button" style={styles.delBtn} onClick={() => removeEntry(e.id)}>✕</button>
          </div>
        </div>
      ))}

      {showAdd && (
        <div style={styles.modalBackdrop}>
          <div style={{ ...styles.modalCard, maxWidth: 420, backgroundColor: themeStyle.cardBg, borderColor: themeStyle.border }}>
            <strong style={{ color: themeStyle.text, fontSize: 16 }}>Новый пароль</strong>
            <input style={{ ...styles.input, marginTop: 10, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }} placeholder="Название (например, NxShift)" value={title} onChange={(e) => setTitle(e.target.value)} />
            <input style={{ ...styles.input, marginTop: 8, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }} placeholder="Логин / email" value={login} onChange={(e) => setLogin(e.target.value)} />
            <input style={{ ...styles.input, marginTop: 8, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }} placeholder="Пароль" value={password} onChange={(e) => setPassword(e.target.value)} />
            <input style={{ ...styles.input, marginTop: 8, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }} placeholder="Заметка (опционально)" value={note} onChange={(e) => setNote(e.target.value)} />
            <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
              <button type="button" style={{ ...styles.addBtn, flex: 1, backgroundColor: themeStyle.accent, color: themeStyle.accentText }} onClick={addEntry}>Сохранить</button>
              <button type="button" style={{ ...styles.addBtn, flex: 1, backgroundColor: themeStyle.btnBg, color: themeStyle.text }} onClick={() => { setShowAdd(false); setTitle(''); setLogin(''); setPassword(''); setNote(''); }}>Отмена</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
/* ============================================================
   РАСПИСАНИЕ
============================================================ */
function ScheduleScreen({ onBack, themeStyle, showToast }) {
  const [now] = useState(new Date());
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth());
  const [schedule, setSchedule] = useState(() => { try { return JSON.parse(localStorage.getItem('shiftSchedule') || '{}'); } catch { return {}; } });
  const [selectedDate, setSelectedDate] = useState(null);
  const [showEdit, setShowEdit] = useState(false);

  const [addType, setAddType] = useState('day');
  const [addNote, setAddNote] = useState('');
  const [addCustomLabel, setAddCustomLabel] = useState('');
  const [addStart, setAddStart] = useState('10:00');
  const [addEnd, setAddEnd] = useState('19:00');
  const [torchOn, setTorchOn] = useState(false);

  useEffect(() => { const t = setTimeout(() => { try { localStorage.setItem('shiftSchedule', JSON.stringify(schedule)); } catch {} }, 150); return () => clearTimeout(t); }, [schedule]);

  const dateStr = (y, m, d) => `y-{String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7;
  const cells = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  const prevMonth = () => { if (month === 0) { setMonth(11); setYear(year - 1); } else setMonth(month - 1); };
  const nextMonth = () => { if (month === 11) { setMonth(0); setYear(year + 1); } else setMonth(month + 1); };

  const openDay = (d) => {
    if (!d) return;
    const key = dateStr(year, month, d);
    setSelectedDate(key);
    const def = getShiftType('day');
    setAddType('day'); setAddNote(''); setAddCustomLabel('');
    setAddStart(def.start); setAddEnd(def.end);
    setShowEdit(true);
  };

  const selectType = (t) => { setAddType(t.id); if (t.start) setAddStart(t.start); if (t.end) setAddEnd(t.end); };

  const addShiftToDay = () => {
    if (!selectedDate) return;
    const dayShifts = Array.isArray(schedule[selectedDate]) ? schedule[selectedDate] : [];
    const newShift = { id: Date.now() + Math.random(), type: addType, note: addNote.trim(), customLabel: addType === 'custom' ? addCustomLabel.trim() : '', start: addType === 'off' ? '' : addStart, end: addType === 'off' ? '' : addEnd };
    setSchedule({ ...schedule, [selectedDate]: [...dayShifts, newShift] });
    setAddNote(''); setAddCustomLabel('');
  };

  const removeShift = (dateKey, id) => {
    const dayShifts = (schedule[dateKey] || []).filter((s) => s.id !== id);
    const next = { ...schedule };
    if (dayShifts.length === 0) delete next[dateKey]; else next[dateKey] = dayShifts;
    setSchedule(next);
  };

  const removeAllDay = (dateKey) => {
    const next = { ...schedule }; delete next[dateKey];
    setSchedule(next); setShowEdit(false); setSelectedDate(null);
  };

  const monthStr = `year-{String(month + 1).padStart(2, '0')}`;
  const monthEntries = Object.entries(schedule).filter(([k]) => k.startsWith(monthStr));
  const counts = {}; let totalHours = 0;
  monthEntries.forEach(([, arr]) => { if (!Array.isArray(arr)) return; arr.forEach((s) => { counts[s.type] = (counts[s.type] || 0) + 1; totalHours += hoursBetween(s.start, s.end); }); });

  const [items, setItems] = useState(() => { try { return JSON.parse(localStorage.getItem('scheduleItems') || '[]'); } catch { return []; } });
  const [showAdd, setShowAdd] = useState(false);
  const [linkTitle, setLinkTitle] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [webUrl, setWebUrl] = useState(null);
  const [webTitle, setWebTitle] = useState('');

  useEffect(() => { const t = setTimeout(() => { try { localStorage.setItem('scheduleItems', JSON.stringify(items)); } catch {} }, 150); return () => clearTimeout(t); }, [items]);

  const addItem = () => { if (!linkTitle.trim()) return; setItems([...items, { id: Date.now(), title: linkTitle.trim(), link: linkUrl.trim() }]); setLinkTitle(''); setLinkUrl(''); setShowAdd(false); };
  const removeItem = (id) => setItems(items.filter((i) => i.id !== id));

  const openExternal = (url) => { const ok = nativeOpenExternal(url); if (!ok) { try { window.open(url, '_blank'); } catch {} } };
  const openUrl = (url, name) => { setWebUrl(url); setWebTitle(name || 'Ссылка'); };
  const normalizeUrl = (u) => { if (!u) return ''; if (/^https?:\/\//i.test(u)) return u; return 'https://' + u; };

  const toggleTorch = () => {
    const next = !torchOn;
    const ok = nativeTorch(next);
    if (!ok) { showToast && showToast('Фонарик недоступен'); return; }
    setTorchOn(next);
  };

  return (
    <div style={styles.page}>
      <div style={styles.headerRow}>
        <BackButton onClick={onBack} themeStyle={themeStyle} />
        <h2 style={{ ...styles.h2, color: themeStyle.text }}>Расписание</h2>
      </div>

      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10 }}>
        <button type="button" style={themeStyle.toggle} onClick={prevMonth}>‹</button>
        <div style={{ flex: 1, textAlign: 'center', color: themeStyle.text, fontWeight: 600 }}>{MONTH_NAMES[month]} {year}</div>
        <button type="button" style={themeStyle.toggle} onClick={nextMonth}>›</button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4, marginBottom: 4 }}>
        {WEEKDAYS.map((w) => (<div key={w} style={{ textAlign: 'center', fontSize: 11, color: themeStyle.muted }}>{w}</div>))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4, marginBottom: 12 }}>
        {cells.map((d, i) => {
          if (!d) return <div key={i} />;
          const key = dateStr(year, month, d);
          const shifts = Array.isArray(schedule[key]) ? schedule[key] : [];
          const isToday = key === todayKey();
          const totalH = shifts.reduce((s, sh) => s + hoursBetween(sh.start, sh.end), 0);
          return (
            <div key={i} onClick={() => openDay(d)} style={{ aspectRatio: '1', borderRadius: 8, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', fontSize: 13, color: shifts.length ? '#fff' : themeStyle.text, backgroundColor: shifts.length ? getShiftType(shifts[0].type).color : themeStyle.inputBg, border: `2px solid ${isToday ? themeStyle.accent : themeStyle.border}`, position: 'relative', overflow: 'hidden' }}>
              <span style={{ fontSize: 12, fontWeight: isToday ? 700 : 400 }}>{d}</span>
              {shifts.length > 0 && (<span style={{ fontSize: 9, marginTop: 2 }}>{shifts.length > 1 ? `×${shifts.length}` : getShiftType(shifts[0].type).short}</span>)}
              {totalH > 0 && (<span style={{ fontSize: 8, opacity: 0.85 }}>{totalH}ч</span>)}
            </div>
          );
        })}
      </div>

      <div style={{ ...themeStyle.counterCard }}>
        <strong style={{ color: themeStyle.text }}>Отчёт за {MONTH_NAMES[month]}</strong>
        {monthEntries.length === 0 ? (
          <p style={{ color: themeStyle.muted, fontSize: 13, marginTop: 8 }}>Смен пока нет. Кликни по дню — добавь смену.</p>
        ) : (
          <div style={{ marginTop: 8 }}>
            {SHIFT_TYPES.filter((t) => counts[t.id]).map((t) => (
              <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0' }}>
                <span style={{ color: themeStyle.text }}>{t.label}</span>
                <strong style={{ color: themeStyle.accent }}>{counts[t.id]}</strong>
              </div>
            ))}
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', borderTop: `1px solid ${themeStyle.border}`, marginTop: 4 }}>
              <span style={{ color: themeStyle.text, fontWeight: 700 }}>Всего часов</span>
              <strong style={{ color: themeStyle.accent }}>{totalHours}</strong>
            </div>
          </div>
        )}
      </div>

      <div style={{ marginTop: 16 }}>
        <h3 style={{ ...styles.h2, color: themeStyle.text, marginBottom: 10 }}>Быстрый доступ</h3>

        <button type="button" style={{ ...themeStyle.bigBtn, marginBottom: 10, textAlign: 'left' }} onClick={() => openExternal('https://play.google.com/store/apps/details?id=app.supershift')}>
          🚀 Supershift (Google Play)
          <div style={{ color: themeStyle.muted, fontSize: 12, fontWeight: 400, marginTop: 4 }}>Открыть страницу приложения в Play Market</div>
        </button>

        <button type="button" style={{ ...themeStyle.bigBtn, marginBottom: 10, textAlign: 'left' }} onClick={() => openExternal('https://t.me/nxshiftbot')}>
          ✈️ Telegram-бот
          <div style={{ color: themeStyle.muted, fontSize: 12, fontWeight: 400, marginTop: 4 }}>Открыть @nxshiftbot в Telegram</div>
        </button>

        <button type="button" style={{ ...themeStyle.bigBtn, marginBottom: 10, textAlign: 'left' }} onClick={() => openUrl('https://nxshift.nxportalnx.store/web/', 'NxShift')}>
          🌐 Сайт NxShift
          <div style={{ color: themeStyle.muted, fontSize: 12, fontWeight: 400, marginTop: 4 }}>nxshift.nxportalnx.store/web</div>
        </button>

        <div style={{ ...themeStyle.counterCard, marginBottom: 0 }}>
          <strong style={{ color: themeStyle.text }}>Свои ссылки</strong>
          <p style={{ color: themeStyle.muted, fontSize: 12, marginTop: 6 }}>Открываются прямо в приложении во весь экран.</p>
          <button type="button" style={{ ...styles.addBtn, marginTop: 10, width: '100%', backgroundColor: themeStyle.accent, color: themeStyle.accentText }} onClick={() => setShowAdd(!showAdd)}>
            {showAdd ? 'Отмена' : '➕ Добавить своё'}
          </button>
          {showAdd && (
            <div style={{ marginTop: 10 }}>
              <input style={{ ...styles.input, marginBottom: 8, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }} placeholder="Название" value={linkTitle} onChange={(e) => setLinkTitle(e.target.value)} />
              <input style={{ ...styles.input, marginBottom: 8, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }} placeholder="Ссылка (https://…)" value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} />
              <button type="button" style={{ ...styles.addBtn, width: '100%', backgroundColor: themeStyle.accent, color: themeStyle.accentText }} onClick={addItem}>Сохранить</button>
            </div>
          )}
          {items.length > 0 && (
            <div style={{ marginTop: 12 }}>
              {items.map((it) => (
                <div key={it.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 0', borderTop: `1px solid ${themeStyle.border}` }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ color: themeStyle.text, fontSize: 14 }}>{it.title}</div>
                    {it.link && <div style={{ color: themeStyle.muted, fontSize: 11, wordBreak: 'break-all' }}>{it.link}</div>}
                  </div>
                  {it.link && (
                    <>
                      <button type="button" style={{ ...styles.addBtn, backgroundColor: themeStyle.accent, color: themeStyle.accentText }} onClick={() => openUrl(normalizeUrl(it.link), it.title)}>Открыть</button>
                      <button type="button" style={{ ...styles.addBtn, backgroundColor: themeStyle.btnBg, color: themeStyle.text }} onClick={() => openExternal(normalizeUrl(it.link))}>↗</button>
                    </>
                  )}
                  <button type="button" style={styles.delBtn} onClick={() => removeItem(it.id)}>✕</button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {showEdit && selectedDate && (
        <div style={styles.modalBackdrop}>
          <div style={{ ...styles.modalCard, maxWidth: 420, backgroundColor: themeStyle.cardBg, borderColor: themeStyle.border }}>
            <strong style={{ color: themeStyle.text, fontSize: 16 }}>{safeLongDate(selectedDate)}</strong>
            {(schedule[selectedDate] || []).length > 0 && (
              <div style={{ marginTop: 10 }}>
                <div style={{ color: themeStyle.muted, fontSize: 12, marginBottom: 4 }}>Смены в этот день:</div>
                {(schedule[selectedDate] || []).map((sh) => {
                  const t = getShiftType(sh.type);
                  return (
                    <div key={sh.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', borderTop: `1px solid ${themeStyle.border}` }}>
                      <span style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: t.color }} />
                      <div style={{ flex: 1 }}>
                        <div style={{ color: themeStyle.text, fontSize: 13 }}>
                          {sh.type === 'custom' ? (sh.customLabel || t.label) : t.label}
                          {(sh.start || sh.end) && (<span style={{ color: themeStyle.muted }}> · {sh.start}–{sh.end}</span>)}
                        </div>
                        {sh.note && <div style={{ color: themeStyle.muted, fontSize: 11 }}>{sh.note}</div>}
                      </div>
                      <button type="button" style={styles.delBtn} onClick={() => removeShift(selectedDate, sh.id)}>✕</button>
                    </div>
                  );
                })}
              </div>
            )}
            <div style={{ marginTop: 14 }}>
              <div style={{ color: themeStyle.muted, fontSize: 12, marginBottom: 6 }}>Добавить смену:</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {SHIFT_TYPES.map((t) => (
                  <button type="button" key={t.id} onClick={() => selectType(t)} style={{ padding: '8px 10px', borderRadius: 10, border: `2px solid ${addType === t.id ? themeStyle.accent : themeStyle.border}`, backgroundColor: t.color, color: '#fff', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                    {t.label}
                  </button>
                ))}
              </div>
              {addType === 'custom' && (
                <input style={{ ...styles.input, marginTop: 8, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }} placeholder="Название смены" value={addCustomLabel} onChange={(e) => setAddCustomLabel(e.target.value)} />
              )}
              {addType !== 'off' && (
                <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                  <div style={{ flex: 1 }}>
                    <label style={{ color: themeStyle.muted, fontSize: 11 }}>Начало</label>
                    <input style={{ ...styles.input, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }} type="time" value={addStart} onChange={(e) => setAddStart(e.target.value)} />
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={{ color: themeStyle.muted, fontSize: 11 }}>Конец</label>
                    <input style={{ ...styles.input, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }} type="time" value={addEnd} onChange={(e) => setAddEnd(e.target.value)} />
                  </div>
                </div>
              )}
              <textarea style={{ ...styles.input, marginTop: 8, minHeight: 50, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }} placeholder="Заметка" value={addNote} onChange={(e) => setAddNote(e.target.value)} />
              <button type="button" style={{ ...styles.addBtn, width: '100%', marginTop: 10, backgroundColor: themeStyle.accent, color: themeStyle.accentText }} onClick={addShiftToDay}>➕ Добавить смену</button>
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
              <button type="button" style={{ ...styles.addBtn, flex: 1, backgroundColor: themeStyle.btnBg, color: themeStyle.text }} onClick={() => { setShowEdit(false); setSelectedDate(null); }}>Готово</button>
              {(schedule[selectedDate] || []).length > 0 && (
                <button type="button" style={{ ...styles.addBtn, flex: 1, backgroundColor: '#b91c1c', color: '#fff' }} onClick={() => removeAllDay(selectedDate)}>Очистить день</button>
              )}
            </div>
          </div>
        </div>
      )}

      {webUrl && (
        <div style={styles.fullscreenBackdrop}>
          <div style={{ ...styles.fullscreenCard, backgroundColor: themeStyle.cardBg, borderColor: themeStyle.border }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', borderBottom: `1px solid ${themeStyle.border}` }}>
              <strong style={{ color: themeStyle.text, fontSize: 15, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{webTitle}</strong>
              <button type="button" style={{ ...styles.addBtn, backgroundColor: themeStyle.btnBg, color: themeStyle.text, marginLeft: 8, padding: '6px 10px', fontSize: 13 }} onClick={() => openExternal(webUrl)}>↗ Внешне</button>
              <button type="button" style={{ ...styles.addBtn, backgroundColor: themeStyle.accent, color: themeStyle.accentText, marginLeft: 6, padding: '6px 10px', fontSize: 13 }} onClick={() => { setWebUrl(null); setWebTitle(''); }}>Закрыть</button>
            </div>
            <iframe src={webUrl} title={webTitle || 'Ссылка'} style={{ flex: 1, width: '100%', border: 'none', backgroundColor: '#fff' }} allow="clipboard-write; fullscreen; geolocation; camera; microphone" referrerPolicy="no-referrer-when-downgrade" />
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================
   ТАЙМЕР СМЕНЫ
============================================================ */
function ShiftTimer({ onBack, themeStyle, shiftStartTime, setShiftStartTime, shiftDurationMin, setShiftDurationMin, shiftStartedAt, setShiftStartedAt, counters, history }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { if (!shiftStartedAt) return; const iv = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(iv); }, [shiftStartedAt]);

  const totalMs = shiftDurationMin * 60 * 1000;
  const elapsedMs = shiftStartedAt ? Math.max(0, now - shiftStartedAt) : 0;
  const remainingMs = Math.max(0, totalMs - elapsedMs);
  const done = shiftStartedAt > 0 && remainingMs === 0;
  const hhmm = (ms) => { const totalMin = Math.floor(ms / 60000); const s = Math.floor((ms % 60000) / 1000); return `String(Math.floor(totalMin/60)).padStart(2,'0'):{String(totalMin % 60).padStart(2,'0')}:${String(s).padStart(2,'0')}`; };
  const startShift = () => { setShiftStartedAt(Date.now()); setNow(Date.now()); };
  const stopShift = () => { setShiftStartedAt(0); };

  const today = todayKey();
  const todayData = history[today] || {};

  return (
    <div style={styles.page}>
      <div style={styles.headerRow}>
        <BackButton onClick={onBack} themeStyle={themeStyle} />
        <h2 style={{ ...styles.h2, color: themeStyle.text }}>Таймер смены</h2>
      </div>

      <div style={{ ...themeStyle.counterCard, marginBottom: 12 }}>
        <strong style={{ color: themeStyle.text }}>Настройка смены</strong>
        <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
          <input style={{ ...styles.input, flex: 1, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }} type="time" value={shiftStartTime} onChange={(e) => setShiftStartTime(e.target.value)} />
          <input style={{ ...styles.input, flex: 1, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }} type="number" min="1" max="1440" value={shiftDurationMin} onChange={(e) => setShiftDurationMin(Number(e.target.value) || 0)} placeholder="Минут" />
        </div>
        <p style={{ color: themeStyle.muted, fontSize: 12, marginTop: 6 }}>Укажи время начала и длительность в минутах (например, 480 = 8 часов).</p>
        <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
          <button type="button" style={{ ...styles.addBtn, flex: 1, backgroundColor: shiftStartedAt ? themeStyle.btnBg : themeStyle.accent, color: shiftStartedAt ? themeStyle.text : themeStyle.accentText }} onClick={shiftStartedAt ? stopShift : startShift}>
            {shiftStartedAt ? '⏹ Завершить' : '▶ Старт'}
          </button>
        </div>
      </div>

      {shiftStartedAt > 0 && (
        <div style={{ ...themeStyle.counterCard, marginBottom: 12 }}>
          <Row k="Всего" v={hhmm(totalMs)} themeStyle={themeStyle} />
          <Row k="Прошло" v={hhmm(elapsedMs)} themeStyle={themeStyle} />
          <Row k="Осталось" v={hhmm(remainingMs)} bold themeStyle={themeStyle} />
          <p style={{ color: done ? '#4ade80' : themeStyle.muted, fontSize: 12, marginTop: 8 }}>{done ? 'Смена завершена ✅' : 'Идёт смена…'}</p>
        </div>
      )}

      <div style={{ ...themeStyle.counterCard }}>
        <strong style={{ color: themeStyle.text }}>Сегодня накликано</strong>
        {counters.length === 0 && <p style={{ color: themeStyle.muted, fontSize: 13, marginTop: 8 }}>Счётчиков пока нет.</p>}
        {counters.map((c) => {
          const val = todayData[c.name] || 0;
          return (<div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6 }}><span style={{ color: themeStyle.text, fontSize: 14 }}>{c.name}</span><strong style={{ color: themeStyle.accent }}>{val}</strong></div>);
        })}
      </div>
    </div>
  );
}

/* ============================================================
   КАЛЬКУЛЯТОР
============================================================ */
function Calculator({ onBack, themeStyle, showToast }) {
  const now = new Date();
  const [salaryStr, setSalaryStr] = useState(() => String(localStorage.getItem('salary') || 1610));
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [normStr, setNormStr] = useState(() => { const y = now.getFullYear(); const m = now.getMonth(); return String(NORMS[String(y)] ? NORMS[String(y)][m] : 174); });
  const [premPrevStr, setPremPrevStr] = useState(() => String(localStorage.getItem('premPrev') || 12));
  const [premCurrStr, setPremCurrStr] = useState(() => String(localStorage.getItem('premCurr') || 12));
  const [hoursStr, setHoursStr] = useState(() => String(localStorage.getItem('hours') || 20));

  useEffect(() => { const y = String(year); if (NORMS[y] && NORMS[y][month - 1]) setNormStr(String(NORMS[y][month - 1])); }, [year, month]);
  useEffect(() => { try { localStorage.setItem('salary', salaryStr); localStorage.setItem('premPrev', premPrevStr); localStorage.setItem('premCurr', premCurrStr); localStorage.setItem('hours', hoursStr); localStorage.setItem('norm', normStr); } catch {} }, [salaryStr, premPrevStr, premCurrStr, hoursStr, normStr]);

  const num = (s) => (s === '' || s === '-' ? 0 : Number(s) || 0);
  const salary = num(salaryStr); const norm = num(normStr); const premPrev = num(premPrevStr); const premCurr = num(premCurrStr); const hours = num(hoursStr);
  const TAX = 0.13, FSZN = 0.01, K = 1 - TAX - FSZN;
  const hourly = norm > 0 ? salary / norm : 0;
  const extra = hours * hourly; const timePay = salary + extra; const otPay = extra; const premSlip = (premPrev / 100) * salary;
  const gross = timePay + otPay + premSlip; const tax = gross * TAX; const fszn = gross * FSZN;
  const netMonth = gross - tax - fszn; const premNext = (premCurr / 100) * timePay; const netNext = premNext * K; const total = netMonth + netNext;

  const buildText = () =>
    `Расчёт зарплаты (${MONTH_NAMES[month - 1]} ${year})\n` +
    `Оклад: ${fmt(salary)}\nНорма часов: ${norm}\nЧасовая ставка: ${fmt(hourly)} руб/ч\nДоп. часы: ${hours}\n` +
    `Повременная оплата: ${fmt(timePay)}\nСверхурочные: ${fmt(otPay)}\nПремия за прошлый месяц: ${fmt(premSlip)}\n` +
    `Начислено: ${fmt(gross)}\nНДФЛ 13%: −${fmt(tax)}\nФСЗН 1%: −${fmt(fszn)}\nНа руки за месяц: ${fmt(netMonth)}\n` +
    `Премия за этот месяц: ${fmt(premNext)}\nПремия на руки: ${fmt(netNext)}\nИтого на руки: ${fmt(total)}`;

  const copyResult = () => { const ok = nativeCopy(buildText()); showToast && showToast(ok ? '📋 Расчёт скопирован' : 'Не удалось скопировать'); };
  const shareResult = () => { const ok = nativeShare(buildText()); if (!ok) { nativeCopy(buildText()); showToast && showToast('Скопировано (share недоступен)'); } };

  return (
    <div style={styles.page}>
      <div style={styles.headerRow}>
        <BackButton onClick={onBack} themeStyle={themeStyle} />
        <h2 style={{ ...styles.h2, color: themeStyle.text }}>Калькулятор</h2>
      </div>

      <div style={styles.field}>
        <label style={{ ...styles.label, color: themeStyle.muted }}>Оклад, руб./мес.</label>
        <input style={{ ...styles.input, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }} type="text" inputMode="decimal" value={salaryStr} onChange={(e) => setSalaryStr(e.target.value)} />
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <select style={{ ...styles.input, flex: 1, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }} value={month} onChange={(e) => setMonth(Number(e.target.value))}>
          {MONTH_NAMES.map((m, i) => <option key={i} value={i + 1}>{m}</option>)}
        </select>
        <select style={{ ...styles.input, width: 100, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }} value={year} onChange={(e) => setYear(Number(e.target.value))}>
          {Object.keys(NORMS).map((y) => <option key={y} value={Number(y)}>{y}</option>)}
        </select>
      </div>

      <div style={styles.field}>
        <label style={{ ...styles.label, color: themeStyle.muted }}>Норма часов месяца</label>
        <input style={{ ...styles.input, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }} type="text" inputMode="decimal" value={normStr} onChange={(e) => setNormStr(e.target.value)} />
      </div>

      <div style={styles.field}>
        <label style={{ ...styles.label, color: themeStyle.muted }}>Премия за прошлый месяц, %</label>
        <input style={{ ...styles.input, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }} type="text" inputMode="decimal" value={premPrevStr} onChange={(e) => setPremPrevStr(e.target.value)} />
      </div>

      <div style={styles.field}>
        <label style={{ ...styles.label, color: themeStyle.muted }}>Премия за текущий месяц, %</label>
        <input style={{ ...styles.input, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }} type="text" inputMode="decimal" value={premCurrStr} onChange={(e) => setPremCurrStr(e.target.value)} />
      </div>

      <div style={styles.field}>
        <label style={{ ...styles.label, color: themeStyle.muted }}>Доп. часы</label>
        <input style={{ ...styles.input, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }} type="text" inputMode="decimal" value={hoursStr} onChange={(e) => setHoursStr(e.target.value)} />
        {hours > 10 && <div style={{ color: '#f59e0b', fontSize: 12, marginTop: 4 }}>Превышен лимит 10 доп. часов в неделю</div>}
        {hours > 40 && <div style={{ color: '#f59e0b', fontSize: 12, marginTop: 4 }}>Превышен лимит 40 доп. часов в месяц</div>}
      </div>

      <div style={themeStyle.counterCard}>
        <Row k="Часовая ставка" v={`${fmt(hourly)} руб/ч`} themeStyle={themeStyle} />
        <Row k="Повременная оплата (оклад + доп)" v={fmt(timePay)} themeStyle={themeStyle} />
        <Row k="Сверхурочные (вторая ставка)" v={fmt(otPay)} themeStyle={themeStyle} />
        <Row k="Премия за прошлый месяц" v={fmt(premSlip)} themeStyle={themeStyle} />
        <Row k="Начислено" v={fmt(gross)} bold themeStyle={themeStyle} />
        <Row k="Подоходный 13%" v={`−${fmt(tax)}`} themeStyle={themeStyle} />
        <Row k="ФСЗН 1%" v={`−${fmt(fszn)}`} themeStyle={themeStyle} />
        <Row k="На руки за месяц" v={fmt(netMonth)} bold themeStyle={themeStyle} />
        <div style={styles.sep} />
        <Row k="Премия за этот месяц" v={fmt(premNext)} themeStyle={themeStyle} />
        <Row k="Премия на руки" v={fmt(netNext)} themeStyle={themeStyle} />
        <Row k="Всего на руки" v={fmt(total)} bold themeStyle={themeStyle} />

        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button type="button" style={{ ...styles.addBtn, flex: 1, backgroundColor: themeStyle.btnBg, color: themeStyle.text }} onClick={copyResult}>📋 Скопировать</button>
          <button type="button" style={{ ...styles.addBtn, flex: 1, backgroundColor: themeStyle.accent, color: themeStyle.accentText }} onClick={shareResult}>📤 Поделиться</button>
        </div>
      </div>
    </div>
  );
}

/* ============================================================
   СЧЁТЧИКИ
============================================================ */
function Counters({ onBack, counters, setCounters, changeCounter, setCounterValue, themeStyle }) {
  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState('');
  const [newGoal, setNewGoal] = useState('');
  const [newColor, setNewColor] = useState('#0e7490');
  const [editingId, setEditingId] = useState(null);
  const [editValue, setEditValue] = useState('');
  const [editGoal, setEditGoal] = useState('');
  const [editColor, setEditColor] = useState('');
  const [sortMode, setSortMode] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [resetTarget, setResetTarget] = useState(null);
  const [query, setQuery] = useState('');
  const holdTimer = useRef(null);
  const longPressFlag = useRef(false);

  const addCounter = () => {
    if (!newName.trim() || !newGoal) return;
    setCounters([...counters, { id: Date.now(), name: newName.trim(), value: 0, goal: Number(newGoal) || 1, color: newColor }]);
    setNewName(''); setNewGoal(''); setNewColor('#0e7490'); setShowAdd(false);
  };

  const confirmDelete = () => { setCounters(counters.filter((c) => c.id !== deleteTarget)); setDeleteTarget(null); };
  const confirmReset = () => { const c = counters.find((x) => x.id === resetTarget); if (c && c.value > 0) changeCounter(resetTarget, -c.value); setResetTarget(null); };

  const move = (idx, dir) => { const arr = [...counters]; const j = idx + dir; if (j < 0 || j >= arr.length) return; [arr[idx], arr[j]] = [arr[j], arr[idx]]; setCounters(arr); };

  const startEdit = (c) => { setEditingId(c.id); setEditValue(String(c.value)); setEditGoal(String(c.goal)); setEditColor(c.color); };
  const saveEdit = (id) => { setCounterValue(id, editValue); setCounters((prev) => prev.map((c) => (c.id === id ? { ...c, goal: Number(editGoal) || c.goal, color: editColor } : c))); setEditingId(null); };

  const startHold = (id, delta) => {
    longPressFlag.current = false;
    holdTimer.current = setTimeout(() => {
      longPressFlag.current = true;
      holdTimer.current = setInterval(() => changeCounter(id, delta), 300);
    }, 400);
  };
  const stopHold = () => {
    if (holdTimer.current) { clearTimeout(holdTimer.current); clearInterval(holdTimer.current); holdTimer.current = null; }
    setTimeout(() => { longPressFlag.current = false; }, 50);
  };

  const handlePlusClick = (id) => { if (!longPressFlag.current) changeCounter(id, 1); };
  const handleMinusClick = (id) => { if (!longPressFlag.current) changeCounter(id, -1); };

  const filtered = query.trim() ? counters.filter((c) => c.name.toLowerCase().includes(query.trim().toLowerCase())) : counters;

  return (
    <div style={styles.page}>
      <div style={styles.headerRow}>
        <BackButton onClick={onBack} themeStyle={themeStyle} />
        <h2 style={{ ...styles.h2, color: themeStyle.text }}>Прогресс</h2>
        <span style={{ marginLeft: 'auto', color: themeStyle.muted, fontSize: 12 }}>До конца: {daysLeftInMonth()} дн.</span>
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <button type="button" style={{ ...styles.addBtn, backgroundColor: themeStyle.accent, color: themeStyle.accentText, flex: 1 }} onClick={() => setShowAdd(true)}>+ Добавить</button>
        <button type="button" style={themeStyle.toggle} onClick={() => setSortMode(!sortMode)}>{sortMode ? '✓ Готово' : '↕ Порядок'}</button>
      </div>

      <input style={{ ...styles.input, marginBottom: 12, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }} type="search" placeholder="🔎 Поиск по счётчикам…" value={query} onChange={(e) => setQuery(e.target.value)} />

      {showAdd && (
        <div style={styles.addBox}>
          <input style={{ ...styles.input, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }} placeholder="Название" value={newName} onChange={(e) => setNewName(e.target.value)} />
          <input style={{ ...styles.input, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }} type="number" placeholder="Цель" value={newGoal} onChange={(e) => setNewGoal(e.target.value)} />
          <div style={styles.paletteRow}>
            {COLOR_PALETTE.map((col) => (<button type="button" key={col} onClick={() => setNewColor(col)} style={{ ...styles.paletteDot, backgroundColor: col, borderColor: newColor === col ? '#fff' : 'transparent' }} />))}
          </div>
          <button type="button" style={{ ...styles.addBtn, backgroundColor: themeStyle.accent, color: themeStyle.accentText }} onClick={addCounter}>Сохранить</button>
          <button type="button" style={{ ...styles.addBtn, backgroundColor: themeStyle.btnBg, color: themeStyle.text }} onClick={() => setShowAdd(false)}>Отмена</button>
        </div>
      )}

      {counters.length === 0 && <p style={{ color: themeStyle.muted }}>Пока нет счётчиков. Нажми «+ Добавить».</p>}
      {counters.length > 0 && filtered.length === 0 && <p style={{ color: themeStyle.muted }}>Ничего не найдено по «{query}».</p>}

      {filtered.map((c) => {
        const goal = Number(c.goal) || 1;
        const pct = Math.min(100, (c.value / goal) * 100);
        const left = Math.max(0, goal - c.value);
        const perDay = Math.ceil(left / Math.max(1, daysLeftInMonth()));
        const done = c.value >= goal;
        const realIdx = counters.findIndex((x) => x.id === c.id);
        return (
          <div key={c.id} style={{ ...themeStyle.counterCard, borderColor: done ? '#2e7d32' : themeStyle.border }}>
            <div style={styles.counterTop}>
              <strong style={{ ...styles.counterName, color: themeStyle.text }}>{c.name}</strong>
              {editingId === c.id ? (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <input style={{ ...styles.input, width: 70, padding: '4px 6px', backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }} type="number" value={editValue} onChange={(e) => setEditValue(e.target.value)} placeholder="Значение" />
                  <input style={{ ...styles.input, width: 70, padding: '4px 6px', backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }} type="number" value={editGoal} onChange={(e) => setEditGoal(e.target.value)} placeholder="Цель" />
                  <div style={styles.paletteRow}>
                    {COLOR_PALETTE.map((col) => (<button type="button" key={col} onClick={() => setEditColor(col)} style={{ ...styles.paletteDot, backgroundColor: col, borderColor: editColor === col ? '#fff' : 'transparent' }} />))}
                  </div>
                  <button type="button" style={styles.addBtn} onClick={() => saveEdit(c.id)}>OK</button>
                </div>
              ) : (
                <>
                  <span style={{ ...styles.counterVal, color: done ? '#4ade80' : themeStyle.muted, cursor: 'pointer' }} onClick={() => startEdit(c)}>{c.value} / {goal}</span>
                  <button type="button" style={{ background: 'transparent', border: 'none', color: themeStyle.accent, fontSize: 14, cursor: 'pointer' }} onClick={() => startEdit(c)}>✎</button>
                </>
              )}
              <button type="button" style={styles.delBtn} onClick={() => setDeleteTarget(c.id)}>✕</button>
            </div>

            <div style={themeStyle.progressOuter}>
              <div style={{ ...styles.progressInner, width: `${pct}%`, backgroundColor: c.color }} />
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: themeStyle.muted, marginBottom: 8 }}>
              <span>Осталось: {left}</span>
              <span>~{perDay} в день</span>
            </div>

            <div style={styles.counterBtns}>
              <button type="button" style={{ ...styles.minusBtn, backgroundColor: themeStyle.btnBg, color: themeStyle.text }} onPointerDown={() => startHold(c.id, -1)} onPointerUp={stopHold} onPointerLeave={stopHold} onPointerCancel={stopHold} onClick={() => handleMinusClick(c.id)}>−</button>
              <button type="button" style={{ ...styles.plusBtn, backgroundColor: c.color, color: '#fff' }} onPointerDown={() => startHold(c.id, 1)} onPointerUp={stopHold} onPointerLeave={stopHold} onPointerCancel={stopHold} onClick={() => handlePlusClick(c.id)}>+</button>
              <button type="button" style={{ ...styles.minusBtn, backgroundColor: themeStyle.btnBg, color: themeStyle.text }} onClick={() => changeCounter(c.id, 5)}>+5</button>
              <button type="button" style={{ ...styles.minusBtn, backgroundColor: themeStyle.btnBg, color: themeStyle.text }} onClick={() => changeCounter(c.id, 10)}>+10</button>
              <button type="button" style={{ ...styles.resetBtn, backgroundColor: themeStyle.btnBg, color: themeStyle.text }} onClick={() => setResetTarget(c.id)}>Сброс</button>
            </div>

            {sortMode && (
              <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                <button type="button" style={{ ...styles.minusBtn, backgroundColor: themeStyle.btnBg, color: themeStyle.text }} onClick={() => move(realIdx, -1)}>↑</button>
                <button type="button" style={{ ...styles.minusBtn, backgroundColor: themeStyle.btnBg, color: themeStyle.text }} onClick={() => move(realIdx, 1)}>↓</button>
              </div>
            )}
          </div>
        );
      })}

      <Modal visible={deleteTarget !== null} title="Удалить счётчик?" text="Это действие нельзя отменить. Значение и прогресс будут потеряны." onConfirm={confirmDelete} onCancel={() => setDeleteTarget(null)} themeStyle={themeStyle} />
      <Modal visible={resetTarget !== null} title="Сбросить значение?" text="Значение счётчика будет обнулено." confirmText="Сбросить" onConfirm={confirmReset} onCancel={() => setResetTarget(null)} themeStyle={themeStyle} />
    </div>
  );
}
/* ============================================================
   ДОПЫ
============================================================ */
function ExtraWork({ onBack, extraShifts, setExtraShifts, themeStyle }) {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth());
  const [selectedDay, setSelectedDay] = useState(null);
  const [hours, setHours] = useState('');

  const key = `year-{String(month + 1).padStart(2, '0')}`;
  const monthData = extraShifts[key] || {};
  const totalHours = Object.values(monthData).reduce((s, h) => s + (Number(h) || 0), 0);

  const salary = Number(localStorage.getItem('salary') || 1610);
  const norm = Number(localStorage.getItem('norm') || 174);
  const hourly = norm > 0 ? salary / norm : 0;
  const gross = totalHours * hourly * 2; const net = gross * 0.86;

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDay = new Date(year, month, 1).getDay();

  const addHours = () => { if (!selectedDay || !hours) return; const dayKey = String(selectedDay); setExtraShifts({ ...extraShifts, [key]: { ...monthData, [dayKey]: Number(hours) || 0 } }); setSelectedDay(null); setHours(''); };
  const removeHours = (day) => { const newMonth = { ...monthData }; delete newMonth[String(day)]; setExtraShifts({ ...extraShifts, [key]: newMonth }); };
  const prevMonth = () => { if (month === 0) { setMonth(11); setYear(year - 1); } else setMonth(month - 1); };
  const nextMonth = () => { if (month === 11) { setMonth(0); setYear(year + 1); } else setMonth(month + 1); };

  const cells = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  return (
    <div style={styles.page}>
      <div style={styles.headerRow}>
        <BackButton onClick={onBack} themeStyle={themeStyle} />
        <h2 style={{ ...styles.h2, color: themeStyle.text }}>Допы</h2>
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 12, alignItems: 'center' }}>
        <button type="button" style={themeStyle.toggle} onClick={prevMonth}>‹</button>
        <select style={{ ...styles.input, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border, flex: 1 }} value={month} onChange={(e) => setMonth(Number(e.target.value))}>
          {MONTH_NAMES.map((m, i) => <option key={i} value={i}>{m}</option>)}
        </select>
        <select style={{ ...styles.input, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border, width: 90 }} value={year} onChange={(e) => setYear(Number(e.target.value))}>
          {[year - 1, year, year + 1].map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <button type="button" style={themeStyle.toggle} onClick={nextMonth}>›</button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4, marginBottom: 12 }}>
        {['Вс','Пн','Вт','Ср','Чт','Пт','Сб'].map((d) => (<div key={d} style={{ textAlign: 'center', fontSize: 11, color: themeStyle.muted }}>{d}</div>))}
        {cells.map((d, i) => {
          if (!d) return <div key={i} />;
          const dayHours = monthData[String(d)];
          const active = dayHours > 0;
          return (
            <div key={i} onClick={() => { setSelectedDay(d); setHours(dayHours ? String(dayHours) : ''); }} style={{ aspectRatio: '1', borderRadius: 8, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', fontSize: 12, cursor: 'pointer', backgroundColor: active ? themeStyle.accent : themeStyle.inputBg, color: active ? themeStyle.accentText : themeStyle.text, border: `1px solid ${themeStyle.border}` }}>
              <span>{d}</span>
              {active && <span style={{ fontSize: 10 }}>{dayHours}ч</span>}
            </div>
          );
        })}
      </div>

      {selectedDay && (
        <div style={{ ...themeStyle.counterCard }}>
          <div style={{ color: themeStyle.text, fontSize: 14, fontWeight: 600, marginBottom: 8 }}>{selectedDay} {MONTH_NAMES[month].slice(0,3)}</div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input style={{ ...styles.input, flex: 1, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }} type="number" placeholder="Часы" value={hours} onChange={(e) => setHours(e.target.value)} />
            <button type="button" style={{ ...styles.addBtn, backgroundColor: themeStyle.accent, color: themeStyle.accentText }} onClick={addHours}>OK</button>
            <button type="button" style={{ ...styles.addBtn, backgroundColor: themeStyle.btnBg, color: themeStyle.text }} onClick={() => setSelectedDay(null)}>Отмена</button>
          </div>
          {monthData[String(selectedDay)] > 0 && (
            <button type="button" style={{ ...styles.addBtn, marginTop: 8, width: '100%', backgroundColor: '#b91c1c', color: '#fff' }} onClick={() => { removeHours(selectedDay); setSelectedDay(null); setHours(''); }}>Удалить часы за день</button>
          )}
        </div>
      )}

      <div style={{ ...themeStyle.counterCard, marginTop: 12 }}>
        <Row k="Часов за период" v={`${totalHours}`} themeStyle={themeStyle} />
        <Row k="Примерный доход (2x)" v={`${fmt(gross)} руб.`} themeStyle={themeStyle} />
        <Row k="На руки (минус 14%)" v={`${fmt(net)} руб.`} bold themeStyle={themeStyle} />
      </div>
    </div>
  );
}

/* ============================================================
   ДЕЛА
============================================================ */
function Reminders({ onBack, reminders, setReminders, checklist, setChecklist, themeStyle, showToast, notificationsEnabled, onlyReminders }) {
  const [tab, setTab] = useState('reminders');
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [dt, setDt] = useState('');
  const [task, setTask] = useState('');

  const addReminder = () => {
    if (!title.trim() || !dt) return;
    const id = Date.now();
    const newR = { id, title: title.trim(), description: desc.trim(), datetime: dt, notified: false };
    setReminders([...reminders, newR]);

    if (notificationsEnabled) {
      const t = new Date(dt).getTime();
      const delay = Math.max(0, t - Date.now());
      if (!isNaN(t)) {
        nativeScheduleNotification(`rem_${id}`, 'Напоминание', newR.title + (newR.description ? '\n' + newR.description : ''), delay);
      }
    }

    setTitle(''); setDesc(''); setDt('');
    showToast && showToast('Напоминание добавлено');
  };

  const removeReminder = (id) => {
    nativeCancelScheduledNotification(`rem_${id}`);
    setReminders(reminders.filter((r) => r.id !== id));
  };

  const addTask = () => { if (!task.trim()) return; setChecklist([...checklist, { id: Date.now(), text: task.trim(), done: false }]); setTask(''); };
  const toggleTask = (id) => setChecklist(checklist.map((t) => (t.id === id ? { ...t, done: !t.done } : t)));
  const removeTask = (id) => setChecklist(checklist.filter((t) => t.id !== id));

  const sorted = [...reminders].sort((a, b) => { const ta = new Date(a.datetime).getTime() || 0; const tb = new Date(b.datetime).getTime() || 0; return ta - tb; });

  return (
    <div style={styles.page}>
      <div style={styles.headerRow}>
        <BackButton onClick={onBack} themeStyle={themeStyle} />
        <h2 style={{ ...styles.h2, color: themeStyle.text }}>Дела</h2>
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        <button type="button" style={{ ...styles.addBtn, flex: 1, backgroundColor: tab === 'reminders' ? themeStyle.accent : themeStyle.inputBg, color: tab === 'reminders' ? themeStyle.accentText : themeStyle.text, border: `1px solid ${themeStyle.border}` }} onClick={() => setTab('reminders')}>⏰ Напоминания</button>
        <button type="button" style={{ ...styles.addBtn, flex: 1, backgroundColor: tab === 'checklist' ? themeStyle.accent : themeStyle.inputBg, color: tab === 'checklist' ? themeStyle.accentText : themeStyle.text, border: `1px solid ${themeStyle.border}` }} onClick={() => setTab('checklist')}>✅ Чек-лист</button>
      </div>

      {tab === 'reminders' && (
        <>
          <div style={styles.addBox}>
            <input style={{ ...styles.input, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }} placeholder="Название" value={title} onChange={(e) => setTitle(e.target.value)} />
            <input style={{ ...styles.input, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }} placeholder="Описание" value={desc} onChange={(e) => setDesc(e.target.value)} />
            <input style={{ ...styles.input, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }} type="datetime-local" value={dt} onChange={(e) => setDt(e.target.value)} />
            <button type="button" style={{ ...styles.addBtn, backgroundColor: themeStyle.accent, color: themeStyle.accentText }} onClick={addReminder}>Добавить</button>
          </div>

          {sorted.length === 0 && <p style={{ color: themeStyle.muted }}>Пока нет напоминаний.</p>}

          {sorted.map((r) => {
            const dtStr = safeDateStr(r.datetime);
            return (
              <div key={r.id} style={{ ...themeStyle.counterCard, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ flex: 1, marginRight: 8 }}>
                  <strong style={{ color: themeStyle.text }}>{r.title || 'Без названия'}</strong>
                  {r.description && <div style={{ color: themeStyle.muted, fontSize: 13 }}>{r.description}</div>}
                  <div style={{ color: themeStyle.accent, fontSize: 12 }}>{dtStr}{r.notified ? ' · ✅' : ''}</div>
                </div>
                <button type="button" style={styles.delBtn} onClick={() => removeReminder(r.id)}>✕</button>
              </div>
            );
          })}
        </>
      )}

      {tab === 'checklist' && (
        <>
          <div style={styles.addBox}>
            <input style={{ ...styles.input, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }} placeholder="Новая задача на смену" value={task} onChange={(e) => setTask(e.target.value)} />
            <button type="button" style={{ ...styles.addBtn, backgroundColor: themeStyle.accent, color: themeStyle.accentText }} onClick={addTask}>Добавить</button>
          </div>

          {checklist.length === 0 && <p style={{ color: themeStyle.muted }}>Чек-лист пуст. Добавь задачи на смену.</p>}

          {checklist.map((t) => (
            <div key={t.id} style={{ ...themeStyle.counterCard, display: 'flex', alignItems: 'center', gap: 10 }}>
              <button type="button" onClick={() => toggleTask(t.id)} style={{ width: 28, height: 28, borderRadius: 8, border: `2px solid ${t.done ? '#4ade80' : themeStyle.border}`, backgroundColor: t.done ? '#4ade80' : 'transparent', color: '#0b1a1f', cursor: 'pointer', fontWeight: 700 }}>{t.done ? '✓' : ''}</button>
              <span style={{ flex: 1, color: t.done ? themeStyle.muted : themeStyle.text, textDecoration: t.done ? 'line-through' : 'none' }}>{t.text}</span>
              <button type="button" style={styles.delBtn} onClick={() => removeTask(t.id)}>✕</button>
            </div>
          ))}
        </>
      )}
    </div>
  );
}

/* ============================================================
   ДОСТИЖЕНИЯ
============================================================ */
function AchievementsScreen({ counters, monthArchive, history, extraShifts, reminders, themeStyle }) {
  const ach = getAchievements(counters, monthArchive, history, extraShifts, reminders);
  const grouped = {};
  ach.forEach((a) => { if (!grouped[a.group]) grouped[a.group] = []; grouped[a.group].push(a); });

  return (
    <div style={styles.page}>
      <h1 style={{ ...styles.title, color: themeStyle.text }}>Достижения</h1>
      <p style={{ color: themeStyle.muted, fontSize: 13, marginBottom: 16 }}>Собирай ачивки по мере работы</p>
      {Object.entries(grouped).map(([group, items]) => (
        <div key={group} style={{ marginBottom: 18 }}>
          <h3 style={{ color: themeStyle.accent, fontSize: 15, marginBottom: 8 }}>{group}</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {items.map((a) => {
              const pct = a.max && a.max > 0 ? Math.min(100, Math.round((a.value / a.max) * 100)) : 0;
              return (
                <div key={a.id} style={{ ...themeStyle.counterCard, marginBottom: 0, opacity: a.done ? 1 : 0.75, borderColor: a.done ? '#2e7d32' : themeStyle.border }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ color: themeStyle.text, fontSize: 14 }}>{a.done ? '✅ ' : '⭕ '}{a.title}</strong>
                    {!a.done && a.max > 0 && (<span style={{ color: themeStyle.muted, fontSize: 12 }}>{a.value} / {a.max}</span>)}
                  </div>
                  <div style={{ color: themeStyle.muted, fontSize: 12, marginTop: 2 }}>{a.desc}</div>
                  {!a.done && a.max > 0 && (<div style={{ ...themeStyle.progressOuter, marginTop: 8, marginBottom: 0 }}><div style={{ ...styles.progressInner, width: `${pct}%`, backgroundColor: themeStyle.accent }} /></div>)}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function getAchievements(counters, monthArchive, history, extraShifts, reminders) {
  const list = [];
  counters.forEach((c) => {
    const name = (c && c.name) ? String(c.name) : 'Без названия';
    const goal = (c && Number(c.goal)) ? Number(c.goal) : 1;
    const val = (c && Number(c.value)) ? Number(c.value) : 0;
    const vals = Object.entries(history).reduce((acc, [, dayObj]) => { if (!dayObj || dayObj.__manual) return acc; return acc + (Number(dayObj[name]) || 0); }, 0);
    const totalForCounter = val + vals;
    list.push({ id: `cnt-c.id-100`,group:`Счётчик«{name}»`, title: `name:100`,desc:`Выполнено100по«{name}» за всё время`, done: totalForCounter >= 100, value: totalForCounter, max: 100 });
    list.push({ id: `cnt-c.id-500`,group:`Счётчик«{name}»`, title: `name:500`,desc:`Выполнено500по«{name}» за всё время`, done: totalForCounter >= 500, value: totalForCounter, max: 500 });
    list.push({ id: `cnt-c.id-goal`,group:`Счётчик«{name}»`, title: `${name}: цель выполнена`, desc: `Достиг цели goalпо«{name}»`, done: val >= goal, value: val, max: goal });
  });

  const daysActive = Object.keys(history).filter((k) => { const day = history[k]; if (!day || day.__manual) return false; return Object.entries(day).some(([n, v]) => n !== '__manual' && v > 0); }).length;

  let maxDay = 0;
  Object.values(history).forEach((day) => { if (!day || day.__manual) return; const sum = Object.entries(day).reduce((s, [k, v]) => (k === '__manual' ? s : s + (Number(v) || 0)), 0); if (sum > maxDay) maxDay = sum; });

  const extraHoursTotal = Object.values(extraShifts).reduce((sum, m) => { if (!m || typeof m !== 'object') return sum; return sum + Object.values(m).reduce((s, h) => s + (Number(h) || 0), 0); }, 0);
  const hasReminders = reminders.length > 0;

  const dates = Object.keys(history).filter((k) => { const day = history[k]; if (!day || day.__manual) return false; return Object.entries(day).some(([n, v]) => n !== '__manual' && v > 0); }).sort();
  let bestStreak = 0, curStreak = 0, prevDate = null;
  dates.forEach((d) => { const cur = new Date(d); if (isNaN(cur.getTime())) return; if (prevDate) { const diff = (cur - prevDate) / (1000 * 60 * 60 * 24); if (diff === 1) curStreak++; else curStreak = 1; } else curStreak = 1; if (curStreak > bestStreak) bestStreak = curStreak; prevDate = cur; });

  list.push(
    { id: 'days7', group: 'Серии и активность', title: '7 активных дней', desc: 'Активность в 7 разных днях', done: daysActive >= 7, value: daysActive, max: 7 },
    { id: 'days30', group: 'Серии и активность', title: '30 активных дней', desc: 'Активность в 30 разных днях', done: daysActive >= 30, value: daysActive, max: 30 },
    { id: 'streak7', group: 'Серии и активность', title: 'Серия 7 дней', desc: '7 дней подряд с активностью', done: bestStreak >= 7, value: bestStreak, max: 7 },
    { id: 'streak30', group: 'Серии и активность', title: 'Серия 30 дней', desc: '30 дней подряд с активностью', done: bestStreak >= 30, value: bestStreak, max: 30 },
    { id: 'record100', group: 'Рекорды', title: 'Рекорд дня: 100', desc: 'Выполнено 100 за один день', done: maxDay >= 100, value: maxDay, max: 100 },
    { id: 'record200', group: 'Рекорды', title: 'Рекорд дня: 200', desc: 'Выполнено 200 за один день', done: maxDay >= 200, value: maxDay, max: 200 },
    { id: 'record500', group: 'Рекорды', title: 'Рекорд дня: 500', desc: 'Выполнено 500 за один день', done: maxDay >= 500, value: maxDay, max: 500 },
    { id: 'extra1', group: 'Допы', title: 'Первый доп', desc: 'Есть хотя бы одна подработка', done: extraHoursTotal > 0 },
    { id: 'extra20', group: 'Допы', title: '20 часов допов', desc: 'Суммарно 20 часов подработок', done: extraHoursTotal >= 20, value: extraHoursTotal, max: 20 },
    { id: 'extra40', group: 'Допы', title: '40 часов допов', desc: 'Суммарно 40 часов подработок', done: extraHoursTotal >= 40, value: extraHoursTotal, max: 40 },
    { id: 'extra100', group: 'Допы', title: '100 часов допов', desc: 'Суммарно 100 часов подработок', done: extraHoursTotal >= 100, value: extraHoursTotal, max: 100 },
    { id: 'reminder1', group: 'Разное', title: 'Первое напоминание', desc: 'Создано хотя бы одно напоминание', done: hasReminders },
    { id: 'reminder10', group: 'Разное', title: '10 напоминаний', desc: 'Создано 10 напоминаний', done: reminders.length >= 10, value: reminders.length, max: 10 },
  );
  return list;
}
/* ============================================================
   СТАТИСТИКА
============================================================ */
function StatsScreen({ history, monthArchive, counters, extraShifts, themeStyle, onOpenSub }) {
  const [period, setPeriod] = useState('all');
  const [archiveDate, setArchiveDate] = useState(todayKey());
  const [expandedDay, setExpandedDay] = useState(null);

  const today = todayKey();
  const weekKeys = [];
  for (let i = 0; i < 7; i++) { const d = new Date(); d.setDate(d.getDate() - i); weekKeys.push(d.toISOString().slice(0, 10)); }
  const day = history[today] || {};
  const week = {};
  weekKeys.forEach((k) => {
    const h = history[k] || {};
    Object.entries(h).forEach(([name, val]) => { if (name === '__manual') return; week[name] = (week[name] || 0) + val; });
  });

  const weekdayNames = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
  const weekdayTotals = [0,0,0,0,0,0,0];
  Object.entries(history).forEach(([dateKey, dayObj]) => {
    if (!dayObj || dayObj.__manual) return;
    const d = new Date(dateKey);
    if (isNaN(d.getTime())) return;
    const idx = (d.getDay() + 6) % 7;
    const sum = Object.entries(dayObj).reduce((s, [k, v]) => (k === '__manual' ? s : s + (Number(v) || 0)), 0);
    weekdayTotals[idx] += sum;
  });

  const weekdayTotalsWork = weekdayTotals.map((v, i) => (i >= 5 ? -1 : v));
  const maxDay = Math.max(0, ...weekdayTotalsWork);
  const bestIdx = maxDay > 0 ? weekdayTotalsWork.indexOf(maxDay) : -1;

  const archiveDayObj = history[archiveDate] || {};
  const archiveItems = Object.entries(archiveDayObj).filter(([k]) => k !== '__manual');

  return (
    <div style={styles.page}>
      <h1 style={{ ...styles.title, color: themeStyle.text }}>Статистика</h1>

      <div style={{ display: 'flex', gap: 6, marginBottom: 12, flexWrap: 'wrap' }}>
        {[{ id: 'all', label: 'Всего' }, { id: 'day', label: 'Сегодня' }, { id: 'week', label: '7 дней' }, { id: 'archive', label: 'Архив' }].map((b) => (
          <button type="button" key={b.id} style={{ ...styles.addBtn, backgroundColor: period === b.id ? themeStyle.accent : themeStyle.inputBg, color: period === b.id ? themeStyle.accentText : themeStyle.text, border: `1px solid ${themeStyle.border}` }} onClick={() => setPeriod(b.id)}>{b.label}</button>
        ))}
      </div>

      {period === 'all' && (<>
        {counters.length === 0 && <p style={{ color: themeStyle.muted }}>Счётчиков пока нет.</p>}
        {counters.map((c) => { const goal = Number(c.goal) || 1; const pct = Math.min(100, (c.value / goal) * 100); return (
          <div key={c.id} style={{ ...themeStyle.counterCard }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: themeStyle.text, fontSize: 14 }}>{c.name}</span><strong style={{ color: themeStyle.accent }}>{c.value} / {goal}</strong></div>
            <div style={{ ...themeStyle.progressOuter, marginTop: 6, marginBottom: 0 }}><div style={{ ...styles.progressInner, width: `${pct}%`, backgroundColor: c.color }} /></div>
          </div>
        ); })}
      </>)}

      {period === 'day' && (<>
        {Object.keys(day).filter((k) => k !== '__manual').length === 0 && <p style={{ color: themeStyle.muted }}>Сегодня пока пусто.</p>}
        {Object.entries(day).filter(([k]) => k !== '__manual').map(([name, val]) => { const c = counters.find((x) => x.name === name); return (<div key={name} style={{ ...themeStyle.counterCard, display: 'flex', justifyContent: 'space-between' }}><span style={{ color: themeStyle.text }}>{name}</span><strong style={{ color: themeStyle.accent }}>{val} {c ? `/ ${c.goal}` : ''}</strong></div>); })}
      </>)}

      {period === 'week' && (<>
        {Object.keys(week).length === 0 && <p style={{ color: themeStyle.muted }}>За 7 дней пока пусто.</p>}
        {Object.entries(week).map(([name, val]) => { const c = counters.find((x) => x.name === name); return (<div key={name} style={{ ...themeStyle.counterCard, display: 'flex', justifyContent: 'space-between' }}><span style={{ color: themeStyle.text }}>{name}</span><strong style={{ color: themeStyle.accent }}>{val} {c ? `/ ${c.goal}` : ''}</strong></div>); })}
      </>)}

      {period === 'archive' && (<>
        <div style={{ ...themeStyle.counterCard, marginBottom: 12 }}>
          <strong style={{ color: themeStyle.text }}>Выбери дату</strong>
          <input style={{ ...styles.input, marginTop: 10, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }} type="date" value={archiveDate} onChange={(e) => setArchiveDate(e.target.value)} />
        </div>
        {archiveItems.length === 0 && <p style={{ color: themeStyle.muted }}>За {archiveDate} нет данных.</p>}
        {archiveItems.map(([name, val]) => { const c = counters.find((x) => x.name === name); return (<div key={name} style={{ ...themeStyle.counterCard, display: 'flex', justifyContent: 'space-between' }}><span style={{ color: themeStyle.text }}>{name}</span><strong style={{ color: themeStyle.accent }}>{val} {c ? `/ ${c.goal}` : ''}</strong></div>); })}
      </>)}

      <h2 style={{ ...styles.h2, color: themeStyle.text, marginTop: 20, marginBottom: 8 }}>По дням недели</h2>
      <p style={{ color: themeStyle.muted, fontSize: 12, marginBottom: 10 }}>
        {maxDay > 0
          ? <>Лучший день: <strong style={{ color: '#4ade80' }}>{weekdayNames[bestIdx]} ({maxDay})</strong>.</>
          : 'Пока нет данных. Кликни по дню — покажу детали.'}
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 6 }}>
        {weekdayNames.map((w, i) => (
          <div key={w} onClick={() => setExpandedDay(expandedDay === i ? null : i)} style={{ ...themeStyle.counterCard, textAlign: 'center', padding: 8, marginBottom: 0, borderColor: i === bestIdx && maxDay > 0 ? '#2e7d32' : themeStyle.border, cursor: 'pointer' }}>
            <div style={{ color: themeStyle.muted, fontSize: 11 }}>{w}</div>
            <strong style={{ color: i === bestIdx && maxDay > 0 ? '#4ade80' : themeStyle.accent }}>{weekdayTotals[i]}</strong>
          </div>
        ))}
      </div>
      {expandedDay !== null && (
        <div style={{ marginTop: 10 }}>
          <strong style={{ color: themeStyle.text }}>Детали за {weekdayNames[expandedDay]}:</strong>
          {(() => {
            const detail = {};
            Object.entries(history).forEach(([dateKey, dayObj]) => {
              if (!dayObj || dayObj.__manual) return;
              const d = new Date(dateKey);
              if (isNaN(d.getTime())) return;
              const idx = (d.getDay() + 6) % 7;
              if (idx !== expandedDay) return;
              Object.entries(dayObj).forEach(([name, val]) => { if (name === '__manual') return; detail[name] = (detail[name] || 0) + val; });
            });
            const entries = Object.entries(detail);
            if (entries.length === 0) return <p style={{ color: themeStyle.muted, fontSize: 13, marginTop: 6 }}>За этот день недели пока нет активности.</p>;
            return entries.map(([name, val]) => (<div key={name} style={{ ...themeStyle.counterCard, display: 'flex', justifyContent: 'space-between', marginTop: 6 }}><span style={{ color: themeStyle.text }}>{name}</span><strong style={{ color: themeStyle.accent }}>{val}</strong></div>));
          })()}
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, marginTop: 20, flexWrap: 'wrap' }}>
        <button type="button" style={{ ...styles.addBtn, flex: '1 1 45%', backgroundColor: themeStyle.inputBg, color: themeStyle.text, border: `1px solid ${themeStyle.border}` }} onClick={() => onOpenSub('extra')}>Подработки</button>
        <button type="button" style={{ ...styles.addBtn, flex: '1 1 45%', backgroundColor: themeStyle.inputBg, color: themeStyle.text, border: `1px solid ${themeStyle.border}` }} onClick={() => onOpenSub('compare')}>Сравнение</button>
        <button type="button" style={{ ...styles.addBtn, flex: '1 1 45%', backgroundColor: themeStyle.inputBg, color: themeStyle.text, border: `1px solid ${themeStyle.border}` }} onClick={() => onOpenSub('plan')}>Прогноз</button>
        <button type="button" style={{ ...styles.addBtn, flex: '1 1 45%', backgroundColor: themeStyle.inputBg, color: themeStyle.text, border: `1px solid ${themeStyle.border}` }} onClick={() => onOpenSub('export')}>Экспорт</button>
      </div>
    </div>
  );
}

function StatsExtraPage({ extraShifts, history, counters, themeStyle, onBack }) {
  const totalExtraHours = Object.values(extraShifts).reduce((sum, m) => { if (!m || typeof m !== 'object') return sum; return sum + Object.values(m).reduce((s, h) => s + (Number(h) || 0), 0); }, 0);
  const salary = Number(localStorage.getItem('salary') || 1610); const norm = Number(localStorage.getItem('norm') || 174); const hourly = norm > 0 ? salary / norm : 0;
  const extraGross = totalExtraHours * hourly * 2; const extraNet = extraGross * 0.86;

  const [year, setYear] = useState(new Date().getFullYear()); const [month, setMonth] = useState(new Date().getMonth());
  const key = `year-{String(month + 1).padStart(2, '0')}`; const monthData = extraShifts[key] || {};
  const monthHours = Object.values(monthData).reduce((s, h) => s + (Number(h) || 0), 0);
  const daysInMonth = new Date(year, month + 1, 0).getDate(); const firstDay = new Date(year, month, 1).getDay();
  const cells = []; for (let i = 0; i < firstDay; i++) cells.push(null); for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  return (
    <div style={styles.page}>
      <div style={styles.headerRow}><BackButton onClick={onBack} themeStyle={themeStyle} /><h2 style={{ ...styles.h2, color: themeStyle.text }}>Подработки</h2></div>
      <div style={{ ...themeStyle.counterCard, marginBottom: 12 }}>
        <Row k="Всего часов" v={`${totalExtraHours}`} themeStyle={themeStyle} />
        <Row k="Грязными (2x)" v={`${fmt(extraGross)} руб.`} themeStyle={themeStyle} />
        <Row k="На руки (минус 14%)" v={`${fmt(extraNet)} руб.`} bold themeStyle={themeStyle} />
      </div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12, alignItems: 'center' }}>
        <button type="button" style={themeStyle.toggle} onClick={() => { if (month === 0) { setMonth(11); setYear(year - 1); } else setMonth(month - 1); }}>‹</button>
        <select style={{ ...styles.input, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border, flex: 1 }} value={month} onChange={(e) => setMonth(Number(e.target.value))}>{MONTH_NAMES.map((m, i) => <option key={i} value={i}>{m}</option>)}</select>
        <select style={{ ...styles.input, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border, width: 90 }} value={year} onChange={(e) => setYear(Number(e.target.value))}>{[year - 1, year, year + 1].map((y) => <option key={y} value={y}>{y}</option>)}</select>
        <button type="button" style={themeStyle.toggle} onClick={() => { if (month === 11) { setMonth(0); setYear(year + 1); } else setMonth(month + 1); }}>›</button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4, marginBottom: 12 }}>
        {['Вс','Пн','Вт','Ср','Чт','Пт','Сб'].map((d) => (<div key={d} style={{ textAlign: 'center', fontSize: 11, color: themeStyle.muted }}>{d}</div>))}
        {cells.map((d, i) => { if (!d) return <div key={i} />; const dayHours = monthData[String(d)]; const active = dayHours > 0; return (
          <div key={i} style={{ aspectRatio: '1', borderRadius: 8, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', fontSize: 12, backgroundColor: active ? themeStyle.accent : themeStyle.inputBg, color: active ? themeStyle.accentText : themeStyle.text, border: `1px solid ${themeStyle.border}` }}>
            <span>{d}</span>{active && <span style={{ fontSize: 10 }}>{dayHours}ч</span>}
          </div>
        ); })}
      </div>
      <div style={{ ...themeStyle.counterCard }}><Row k="Часов за месяц" v={`${monthHours}`} themeStyle={themeStyle} /></div>
    </div>
  );
}

function StatsComparePage({ history, monthArchive, counters, themeStyle, onBack }) {
  const [compareRange, setCompareRange] = useState('week');
  const today = todayKey();
  const weekKeys = []; for (let i = 0; i < 7; i++) { const d = new Date(); d.setDate(d.getDate() - i); weekKeys.push(d.toISOString().slice(0, 10)); }
  const week = {}; weekKeys.forEach((k) => { const h = history[k] || {}; Object.entries(h).forEach(([name, val]) => { if (name === '__manual') return; week[name] = (week[name] || 0) + val; }); });

  const prevWeekKeys = []; for (let i = 7; i < 14; i++) { const d = new Date(); d.setDate(d.getDate() - i); prevWeekKeys.push(d.toISOString().slice(0, 10)); }
  const prevWeekTotal = prevWeekKeys.reduce((s, k) => { const dayObj = history[k] || {}; if (dayObj.__manual) return s; return s + Object.entries(dayObj).reduce((s2, [n, v]) => (n === '__manual' ? s2 : s2 + (Number(v) || 0)), 0); }, 0);
  const prevMonthKey = monthKey(new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1));
  const prevMonthTotal = Object.values(monthArchive[prevMonthKey] || {}).reduce((s, v) => s + (Number(v) || 0), 0);
  const prevYearTotal = Object.entries(monthArchive).filter(([k]) => k.startsWith(String(new Date().getFullYear() - 1))).reduce((s, [, m]) => s + Object.values(m || {}).reduce((s2, v) => s2 + (Number(v) || 0), 0), 0);

  const curTotal = counters.reduce((s, c) => s + (Number(c.value) || 0), 0);
  const curWeekTotal = Object.values(week).reduce((s, v) => s + v, 0);
  const compareData = { week: { label: 'Прошлая неделя', prev: prevWeekTotal, cur: curWeekTotal }, month: { label: 'Прошлый месяц', prev: prevMonthTotal, cur: curTotal }, year: { label: 'Прошлый год', prev: prevYearTotal, cur: curTotal } };
  const d = compareData[compareRange];

  return (
    <div style={styles.page}>
      <div style={styles.headerRow}><BackButton onClick={onBack} themeStyle={themeStyle} /><h2 style={{ ...styles.h2, color: themeStyle.text }}>Сравнение</h2></div>
      <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
        {['week', 'month', 'year'].map((r) => (
          <button type="button" key={r} style={{ ...styles.addBtn, backgroundColor: compareRange === r ? themeStyle.accent : themeStyle.inputBg, color: compareRange === r ? themeStyle.accentText : themeStyle.text, border: `1px solid ${themeStyle.border}` }} onClick={() => setCompareRange(r)}>
            {r === 'week' ? 'Неделя' : r === 'month' ? 'Месяц' : 'Год'}
          </button>
        ))}
      </div>
      <div style={{ ...themeStyle.counterCard }}>
        <Row k={d.label} v={`${d.prev}`} themeStyle={themeStyle} />
        <Row k="Сейчас" v={`${d.cur}`} themeStyle={themeStyle} />
        <Row k={d.cur >= d.prev ? 'Опережаешь на' : 'Отстаёшь на'} v={`${Math.abs(d.cur - d.prev)}`} bold themeStyle={themeStyle} />
        <p style={{ color: themeStyle.muted, fontSize: 12, marginTop: 8 }}>{d.cur >= d.prev ? 'Так держать! 💪' : 'Поднажми — ещё есть время догнать!'}</p>
      </div>
    </div>
  );
}

function StatsPlanPage({ counters, themeStyle, onBack }) {
  const daysPassed = new Date().getDate();
  const daysInMonth = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate();
  return (
    <div style={styles.page}>
      <div style={styles.headerRow}><BackButton onClick={onBack} themeStyle={themeStyle} /><h2 style={{ ...styles.h2, color: themeStyle.text }}>Прогноз</h2></div>
      <p style={{ color: themeStyle.muted, fontSize: 12, marginBottom: 10 }}>Прошло {daysPassed} из {daysInMonth} дней. Прогноз считается отдельно по каждому счётчику.</p>
      {counters.length === 0 && <p style={{ color: themeStyle.muted }}>Счётчиков пока нет.</p>}
      {counters.map((c) => { const goal = Number(c.goal) || 1; const forecast = daysPassed > 0 ? Math.round(((Number(c.value) || 0) / daysPassed) * daysInMonth) : 0; const pct = Math.min(100, Math.round((forecast / goal) * 100)); return (
        <div key={c.id} style={{ ...themeStyle.counterCard }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}><strong style={{ color: themeStyle.text }}>{c.name}</strong><span style={{ color: themeStyle.muted }}>{forecast} / {goal}</span></div>
          <div style={themeStyle.progressOuter}><div style={{ ...styles.progressInner, width: `${pct}%`, backgroundColor: c.color }} /></div>
          <p style={{ color: themeStyle.muted, fontSize: 12 }}>Сейчас {c.value} / {goal}. Прогноз: {forecast}. {pct >= 100 ? 'Успеваешь ✅' : 'Пока не успеваешь.'}</p>
        </div>
      ); })}
    </div>
  );
}

function StatsExportPage({ counters, extraShifts, history, themeStyle, onBack, showToast }) {
  const today = todayKey();
  const totalExtraHours = Object.values(extraShifts).reduce((sum, m) => { if (!m || typeof m !== 'object') return sum; return sum + Object.values(m).reduce((s, h) => s + (Number(h) || 0), 0); }, 0);
  const salary = Number(localStorage.getItem('salary') || 1610); const norm = Number(localStorage.getItem('norm') || 174); const hourly = norm > 0 ? salary / norm : 0;
  const extraGross = totalExtraHours * hourly * 2; const extraNet = extraGross * 0.86;

  const buildCountersText = () => { const rows = [['Заявка', 'Значение']]; counters.forEach((c) => rows.push([c.name, `c.value/{c.goal}`])); rows.push(['Дата', today]); return rows.map((r) => r.join(';')).join('\n'); };
  const buildExtraText = () => { const rows = [['Месяц', 'День', 'Часы']]; Object.entries(extraShifts).forEach(([mKey, days]) => { if (!days || typeof days !== 'object') return; Object.entries(days).forEach(([d, h]) => rows.push([mKey, d, h])); }); rows.push(['Всего часов', '', totalExtraHours]); rows.push(['На руки (оценка)', '', fmt(extraNet)]); return rows.map((r) => r.join(';')).join('\n'); };

  const downloadCSV = (type) => {
    const csv = type === 'counters' ? buildCountersText() : buildExtraText();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `${type}_${today}.csv`; a.click(); URL.revokeObjectURL(url);
  };

  const shareText = (type) => {
    const text = type === 'counters' ? buildCountersText() : buildExtraText();
    const ok = nativeShare(text);
    if (!ok) { nativeCopy(text); showToast && showToast('Скопировано (share недоступен)'); }
  };

  const printPDF = (type) => {
    const title = type === 'counters' ? 'Статистика счётчиков' : 'Статистика подработок';
    const content = type === 'counters' ? buildCountersText() : buildExtraText();
    const w = window.open('', '_blank');
    if (w) { w.document.write(`<html><head><title>title</title></head><body><prestyle="font-family:monospace;font-size:12px">{content}</pre></body></html>`); w.document.close(); w.print(); }
  };

  return (
    <div style={styles.page}>
      <div style={styles.headerRow}><BackButton onClick={onBack} themeStyle={themeStyle} /><h2 style={{ ...styles.h2, color: themeStyle.text }}>Экспорт</h2></div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <button type="button" style={{ ...styles.addBtn, backgroundColor: themeStyle.accent, color: themeStyle.accentText }} onClick={() => downloadCSV('counters')}>CSV: Заявки</button>
        <button type="button" style={{ ...styles.addBtn, backgroundColor: themeStyle.accent, color: themeStyle.accentText }} onClick={() => downloadCSV('extra')}>CSV: Допы</button>
        <button type="button" style={{ ...styles.addBtn, backgroundColor: themeStyle.btnBg, color: themeStyle.text }} onClick={() => printPDF('counters')}>PDF: Заявки</button>
        <button type="button" style={{ ...styles.addBtn, backgroundColor: themeStyle.btnBg, color: themeStyle.text }} onClick={() => printPDF('extra')}>PDF: Допы</button>
        <button type="button" style={{ ...styles.addBtn, backgroundColor: themeStyle.accent, color: themeStyle.accentText }} onClick={() => shareText('counters')}>📤 Поделиться: Заявки</button>
        <button type="button" style={{ ...styles.addBtn, backgroundColor: themeStyle.accent, color: themeStyle.accentText }} onClick={() => shareText('extra')}>📤 Поделиться: Допы</button>
      </div>
    </div>
  );
}

/* ============================================================
   БЕЗОПАСНОСТЬ
============================================================ */
function SecurityPage({ onBack, onOpenPin, themeStyle, biometricEnabled, setBiometricEnabled, biometricAvailable, showToast }) {
  return (
    <div style={styles.page}>
      <BackButton onClick={onBack} themeStyle={themeStyle} />
      <h2 style={{ ...styles.h2, color: themeStyle.text, marginTop: 12 }}>🔒 Безопасность</h2>
      <p style={{ color: themeStyle.muted, fontSize: 13, marginTop: 8, marginBottom: 12 }}>Настройки защиты приложения.</p>

      <button type="button" style={{ ...themeStyle.bigBtn, marginTop: 12, textAlign: 'left' }} onClick={onOpenPin}>
        🔢 PIN-код
        <div style={{ color: themeStyle.muted, fontSize: 12, fontWeight: 400, marginTop: 4 }}>Изменить или удалить 4-значный PIN</div>
      </button>

      <div style={{ ...themeStyle.counterCard, marginTop: 12 }}>
        <strong style={{ color: themeStyle.text }}>👆 Вход по отпечатку</strong>
        <p style={{ color: themeStyle.muted, fontSize: 12, marginTop: 6 }}>
          {biometricAvailable ? 'Отпечаток пальца / лицо доступно на этом устройстве.' : 'Биометрия недоступна на этом устройстве.'}
        </p>

        <button
          type="button"
          style={{ ...styles.addBtn, marginTop: 10, width: '100%', backgroundColor: biometricEnabled ? themeStyle.accent : themeStyle.btnBg, color: biometricEnabled ? themeStyle.accentText : themeStyle.text }}
          onClick={async () => {
            try {
              if (!biometricEnabled) {
                const ok = await nativeBiometricAuthenticate('Включить отпечаток');
                if (ok) { setBiometricEnabled(true); showToast && showToast('✅ Биометрия включена'); }
                else showToast && showToast('Не подтверждено');
              } else {
                setBiometricEnabled(false); showToast && showToast('Биометрия выключена');
              }
            } catch (e) { showToast && showToast('Ошибка: ' + String(e)); }
          }}
        >
          {biometricEnabled ? '✅ Включена' : '🚫 Выключена'}
        </button>
      </div>
    </div>
  );
}

function ChangePinPage({ onBack, themeStyle }) {
  const [oldPin, setOldPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [msg, setMsg] = useState('');
  const hasPin = !!localStorage.getItem('pin');

  const save = () => {
    const current = localStorage.getItem('pin') || '';
    if (hasPin && oldPin !== current) return setMsg('Неверный текущий PIN');
    if (!/^\d{4}$/.test(newPin)) return setMsg('PIN должен состоять из 4 цифр');
    if (newPin !== confirmPin) return setMsg('PIN-коды не совпадают');
    localStorage.setItem('pin', newPin);
    setMsg('✅ PIN сохранён. Перезапустите приложение.');
  };

  const clearPin = () => { localStorage.removeItem('pin'); setMsg('PIN удалён. Перезапустите приложение.'); };
  const inp = { ...styles.input, marginTop: 10, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border, textAlign: 'center', fontSize: 22 };

  return (
    <div style={styles.page}>
      <BackButton onClick={onBack} themeStyle={themeStyle} />
      <h2 style={{ ...styles.h2, color: themeStyle.text, marginTop: 12 }}>🔢 PIN-код</h2>

      {hasPin && (<input style={inp} type="password" inputMode="numeric" maxLength={4} placeholder="Текущий PIN" value={oldPin} onChange={(e) => setOldPin(e.target.value.replace(/\D/g, ''))} />)}
      <input style={inp} type="password" inputMode="numeric" maxLength={4} placeholder="Новый PIN" value={newPin} onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))} />
      <input style={inp} type="password" inputMode="numeric" maxLength={4} placeholder="Подтвердите PIN" value={confirmPin} onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))} />

      <button type="button" style={{ ...styles.addBtn, marginTop: 16, width: '100%', backgroundColor: themeStyle.accent, color: themeStyle.accentText }} onClick={save}>Сохранить PIN</button>
      {hasPin && (<button type="button" style={{ ...styles.addBtn, marginTop: 8, width: '100%', backgroundColor: themeStyle.btnBg, color: themeStyle.text }} onClick={clearPin}>Удалить PIN</button>)}

      {msg && (<p style={{ color: themeStyle.accent, fontSize: 13, marginTop: 12 }}>{msg}</p>)}
      <p style={{ color: themeStyle.muted, fontSize: 12, marginTop: 12 }}>Если PIN задан — при запуске приложение будет его спрашивать.</p>
    </div>
  );
}

/* ============================================================
   НАСТРОЙКИ
============================================================ */
function Settings({
  theme, setTheme, themeStyle,
  counters, history, monthArchive, extraShifts, menuOrder, reminders, checklist,
  showToast,
  notificationsEnabled, setNotificationsEnabled,
  onlyReminders, setOnlyReminders,
  vibrationEnabled, setVibrationEnabled,
  nativeNotificationsEnabled, setNativeNotificationsEnabled,
  persistentNotification, setPersistentNotification,
  biometricEnabled, setBiometricEnabled, biometricAvailable,
  shakeEnabled, setShakeEnabled,
  shakeTarget, setShakeTarget,
  syncId, setSyncId, syncStatus, onSyncPush, onSyncPull,
}) {
  const [sub, setSub] = useState(null);

  /* ----- проверка обновлений ----- */
  const [updateChecking, setUpdateChecking] = useState(false);
  const [updateInfo, setUpdateInfo] = useState(null);
  const [updateError, setUpdateError] = useState('');
  const [updateOpen, setUpdateOpen] = useState(false);
  const [updateStage, setUpdateStage] = useState('choice');

  const checkUpdate = async () => {
    setUpdateChecking(true);
    setUpdateError('');
    setUpdateInfo(null);
    try {
      const res = await fetch(VERSION_URL + '?t=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      if (typeof data.version !== 'number') throw new Error('Нет поля version');
      if (!data.url) throw new Error('Нет поля url');
      setUpdateInfo(data);
    } catch (e) {
      setUpdateError(String(e && e.message ? e.message : e));
    } finally {
      setUpdateChecking(false);
    }
  };

  const openUpdateDialog = () => { setUpdateStage('choice'); setUpdateOpen(true); };
  const closeUpdateDialog = () => { setUpdateOpen(false); setUpdateStage('choice'); };

  const startDownload = () => {
    if (!updateInfo) return;
    const url = updateInfo.url;
    setUpdateStage('downloading');
    if (hasAndroidAPI()) {
      try { window.location.href = url; } catch {}
    } else {
      try { window.open(url, '_blank'); } catch {}
    }
    if (showToast) showToast('Загрузка пошла — проверьте шторку уведомлений');
  };

  const openDownloads = () => {
    if (showToast) showToast('Откройте «Файлы» → «Загрузки» и нажмите A1 WORK.apk');
  };

  /* ----- бэкап ----- */
  const [backups, setBackups] = useState([]);

  const refreshBackups = () => {
    const list = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('backup_')) {
          let createdAt = null;
          try {
            const raw = localStorage.getItem(k);
            const obj = raw ? JSON.parse(raw) : null;
            if (obj && obj.createdAt) createdAt = obj.createdAt;
          } catch {}
          list.push({ key: k, date: k.replace('backup_', ''), createdAt });
        }
      }
    } catch {}
    list.sort((a, b) => {
      const ta = a.createdAt ? a.createdAt : (new Date(a.date).getTime() ? new Date(a.date).getTime() : 0);
      const tb = b.createdAt ? b.createdAt : (new Date(b.date).getTime() ? new Date(b.date).getTime() : 0);
      return tb - ta;
    });
    setBackups(list);
  };

  useEffect(() => { refreshBackups(); }, []);

  const applyRestoredData = (data) => {
    try {
      if (data.counters) localStorage.setItem('counters', JSON.stringify(data.counters));
      if (data.history) localStorage.setItem('history', JSON.stringify(data.history));
      if (data.monthArchive) localStorage.setItem('monthArchive', JSON.stringify(data.monthArchive));
      if (data.extraShifts) localStorage.setItem('extraShifts', JSON.stringify(data.extraShifts));
      if (data.menuOrder) localStorage.setItem('menuOrder', JSON.stringify(data.menuOrder));
      if (data.reminders) localStorage.setItem('reminders', JSON.stringify(data.reminders));
      if (data.checklist) localStorage.setItem('checklist', JSON.stringify(data.checklist));
      if (data.lastMonth) localStorage.setItem('lastMonth', data.lastMonth);
      if (data.salary) localStorage.setItem('salary', String(data.salary));
      if (data.theme) localStorage.setItem('theme', data.theme);
      if (showToast) showToast('Данные восстановлены — перезагрузка…');
      setTimeout(() => { try { window.location.reload(); } catch {} }, 800);
    } catch {
      if (showToast) showToast('Ошибка восстановления');
    }
  };

  const createBackupNow = () => {
    const data = {
      counters, history, monthArchive, extraShifts, menuOrder, reminders, checklist,
      lastMonth: localStorage.getItem('lastMonth'),
      salary: localStorage.getItem('salary'),
      theme,
      createdAt: Date.now(),
    };
    const json = JSON.stringify(data);
    const dateKey = todayKey();
    try { localStorage.setItem('backup_' + dateKey, json); } catch {}
    try { nativeWriteAppFile('backup_' + dateKey + '.json', json, 'application/json'); } catch {}
    refreshBackups();
    if (showToast) showToast('💾 Бэкап создан');
  };

  const restoreBackup = (key) => {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return;
      const data = JSON.parse(raw);
      applyRestoredData(data);
    } catch {
      if (showToast) showToast('Ошибка восстановления');
    }
  };

  const deleteBackup = (key) => {
    try { localStorage.removeItem(key); } catch {}
    refreshBackups();
    if (showToast) showToast('Бэкап удалён');
  };

  const restoreFromFile = async () => {
    try {
      const res = await nativePickFile('application/json');
      if (!res) { if (showToast) showToast('Файл не выбран'); return; }
      const b64 = res.base64 ? res.base64 : (res.data ? res.data : res.value);
      if (!b64) { if (showToast) showToast('Файл не прочитан'); return; }
      let text;
      if (typeof b64 === 'string' && b64.indexOf(',') >= 0) {
        text = decodeURIComponent(escape(atob(b64.split(',').pop())));
      } else {
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        text = new TextDecoder('utf-8').decode(bytes);
      }
      const data = JSON.parse(text);
      applyRestoredData(data);
    } catch {
      if (showToast) showToast('Ошибка чтения файла');
    }
  };

  const fmtBackupTime = (b) => {
    if (b.createdAt) {
      try {
        return new Date(b.createdAt).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
      } catch {}
    }
    return b.date ? b.date : '—';
  };

  if (sub === 'security') {
    return (
      <SecurityPage
        onBack={() => setSub(null)}
        onOpenPin={() => setSub('pin')}
        themeStyle={themeStyle}
        biometricEnabled={biometricEnabled}
        setBiometricEnabled={setBiometricEnabled}
        biometricAvailable={biometricAvailable}
        showToast={showToast}
      />
    );
  }

  if (sub === 'pin') {
    return <ChangePinPage onBack={() => setSub('security')} themeStyle={themeStyle} />;
  }

  return (
    <div style={styles.page}>
      <h1 style={{ ...styles.title, color: themeStyle.text }}>Настройки</h1>

      {/* --- ОБНОВЛЕНИЕ --- */}
      <div style={{ ...themeStyle.counterCard, marginBottom: 12 }}>
        <strong style={{ color: themeStyle.text }}>🔄 Обновление</strong>
        <p style={{ color: themeStyle.muted, fontSize: 12, marginTop: 6 }}>
          Текущая версия: <strong style={{ color: themeStyle.text }}>{CURRENT_VERSION}</strong>
        </p>

        <button
          type="button"
          style={{ ...styles.addBtn, marginTop: 10, width: '100%', backgroundColor: themeStyle.accent, color: themeStyle.accentText }}
          onClick={checkUpdate}
          disabled={updateChecking}
        >
          {updateChecking ? '⏳ Проверка…' : '📥 Проверить обновление'}
        </button>

        {updateError && (
          <p style={{ color: '#ff5555', fontSize: 12, marginTop: 8, wordBreak: 'break-word' }}>Ошибка: {updateError}</p>
        )}

        {updateInfo && (
          <div style={{ marginTop: 10 }}>
            {Number(updateInfo.version) > CURRENT_VERSION ? (
              <>
                <p style={{ color: '#4ade80', fontSize: 13, fontWeight: 600, margin: 0 }}>
                  🎉 Доступна версия {updateInfo.version}
                </p>
                <button
                  type="button"
                  style={{ ...styles.addBtn, marginTop: 8, width: '100%', backgroundColor: '#2e7d32', color: '#fff' }}
                  onClick={openUpdateDialog}
                >
                  ⬇ Обновить
                </button>
              </>
            ) : (
              <p style={{ color: themeStyle.muted, fontSize: 13, margin: 0 }}>✅ У вас последняя версия</p>
            )}
          </div>
        )}
      </div>

      {/* --- СИНХРОНИЗАЦИЯ --- */}
      <div style={{ ...themeStyle.counterCard, marginBottom: 12 }}>
        <strong style={{ color: themeStyle.text }}>☁️ Синхронизация</strong>
        <p style={{ color: themeStyle.muted, fontSize: 12, marginTop: 6, marginBottom: 0 }}>
          Введи одинаковый код на телефоне и компьютере — данные будут общими.
        </p>
        <input
          style={{ ...styles.input, marginTop: 10, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }}
          placeholder="Например: a1work-ivan-2026"
          value={syncId || ''}
          onChange={(e) => {
            const v = e.target.value.trim();
            setSyncId(v);
            try { localStorage.setItem('syncId', v); } catch {}
          }}
        />
        <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
          <button type="button" style={{ ...styles.addBtn, flex: 1, backgroundColor: themeStyle.accent, color: themeStyle.accentText }} onClick={onSyncPush}>⬆ Отправить в облако</button>
          <button type="button" style={{ ...styles.addBtn, flex: 1, backgroundColor: themeStyle.btnBg, color: themeStyle.text }} onClick={onSyncPull}>⬇ Загрузить из облака</button>
        </div>
        {syncStatus ? (
          <p style={{ color: themeStyle.muted, fontSize: 12, marginTop: 8 }}>{syncStatus}</p>
        ) : null}
      </div>

      {/* --- БЭКАП --- */}
      <div style={{ ...themeStyle.counterCard, marginBottom: 12 }}>
        <strong style={{ color: themeStyle.text }}>💾 Бэкап</strong>
        <p style={{ color: themeStyle.muted, fontSize: 12, marginTop: 6, marginBottom: 0 }}>
          {backups.length > 0
            ? <>Последний: <strong style={{ color: themeStyle.text }}>{fmtBackupTime(backups[0])}</strong></>
            : 'Бэкапов пока нет'}
        </p>

        <button type="button" style={{ ...styles.addBtn, marginTop: 10, width: '100%', backgroundColor: themeStyle.accent, color: themeStyle.accentText }} onClick={createBackupNow}>
          💾 Создать бэкап сейчас
        </button>

        <button type="button" style={{ ...styles.addBtn, marginTop: 8, width: '100%', backgroundColor: themeStyle.btnBg, color: themeStyle.text }} onClick={restoreFromFile}>
          📂 Восстановить из файла
        </button>

        {backups.length > 0 && (
          <div style={{ marginTop: 12 }}>
            <div style={{ color: themeStyle.muted, fontSize: 12, marginBottom: 6 }}>
              Локальные бэкапы (хранятся 7 последних):
            </div>
            {backups.map((b) => (
              <div key={b.key} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 0', borderTop: `1px solid ${themeStyle.border}` }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ color: themeStyle.text, fontSize: 13 }}>{fmtBackupTime(b)}</div>
                  <div style={{ color: themeStyle.muted, fontSize: 11 }}>{b.key}</div>
                </div>
                <button type="button" style={{ ...styles.addBtn, padding: '6px 10px', fontSize: 12, backgroundColor: themeStyle.accent, color: themeStyle.accentText }} onClick={() => restoreBackup(b.key)}>
                  Восстановить
                </button>
                <button type="button" style={{ ...styles.addBtn, padding: '6px 10px', fontSize: 12, backgroundColor: themeStyle.btnBg, color: themeStyle.text }} onClick={() => deleteBackup(b.key)}>
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div style={{ ...themeStyle.counterCard, marginBottom: 12 }}>
        <strong style={{ color: themeStyle.text }}>🎨 Тема</strong>
        <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
          <button type="button" style={{ ...styles.addBtn, flex: 1, backgroundColor: theme === 'dark' ? themeStyle.accent : themeStyle.btnBg, color: theme === 'dark' ? themeStyle.accentText : themeStyle.text }} onClick={() => setTheme('dark')}>Тёмная</button>
          <button type="button" style={{ ...styles.addBtn, flex: 1, backgroundColor: theme === 'light' ? themeStyle.accent : themeStyle.btnBg, color: theme === 'light' ? themeStyle.accentText : themeStyle.text }} onClick={() => setTheme('light')}>Светлая</button>
        </div>
      </div>

      <div style={{ ...themeStyle.counterCard, marginBottom: 12 }}>
        <strong style={{ color: themeStyle.text }}>🔔 Уведомления</strong>

        <button type="button" style={{ ...styles.addBtn, marginTop: 10, width: '100%', backgroundColor: notificationsEnabled ? themeStyle.accent : themeStyle.btnBg, color: notificationsEnabled ? themeStyle.accentText : themeStyle.text }} onClick={() => setNotificationsEnabled(!notificationsEnabled)}>
          {notificationsEnabled ? '✅ Уведомления включены' : '🚫 Уведомления выключены'}
        </button>

        <button type="button" style={{ ...styles.addBtn, marginTop: 8, width: '100%', backgroundColor: onlyReminders ? themeStyle.accent : themeStyle.btnBg, color: onlyReminders ? themeStyle.accentText : themeStyle.text }} onClick={() => setOnlyReminders(!onlyReminders)}>
          {onlyReminders ? '✅ Только напоминания' : '🔔 Все уведомления'}
        </button>

        <button type="button" style={{ ...styles.addBtn, marginTop: 8, width: '100%', backgroundColor: nativeNotificationsEnabled ? themeStyle.accent : themeStyle.btnBg, color: nativeNotificationsEnabled ? themeStyle.accentText : themeStyle.text }} onClick={() => setNativeNotificationsEnabled(!nativeNotificationsEnabled)}>
          {nativeNotificationsEnabled ? '✅ Нативные уведомления' : '🚫 Нативные выключены'}
        </button>

        <button type="button" style={{ ...styles.addBtn, marginTop: 8, width: '100%', backgroundColor: persistentNotification ? themeStyle.accent : themeStyle.btnBg, color: persistentNotification ? themeStyle.accentText : themeStyle.text }} onClick={() => setPersistentNotification(!persistentNotification)}>
          {persistentNotification ? '✅ Постоянное уведомление' : '🚫 Постоянное выключено'}
        </button>
      </div>

      <div style={{ ...themeStyle.counterCard, marginBottom: 12 }}>
        <strong style={{ color: themeStyle.text }}>📳 Вибрация и тряска</strong>

        <button type="button" style={{ ...styles.addBtn, marginTop: 10, width: '100%', backgroundColor: vibrationEnabled ? themeStyle.accent : themeStyle.btnBg, color: vibrationEnabled ? themeStyle.accentText : themeStyle.text }} onClick={() => setVibrationEnabled(!vibrationEnabled)}>
          {vibrationEnabled ? '✅ Вибрация включена' : '🚫 Вибрация выключена'}
        </button>

        <button type="button" style={{ ...styles.addBtn, marginTop: 8, width: '100%', backgroundColor: shakeEnabled ? themeStyle.accent : themeStyle.btnBg, color: shakeEnabled ? themeStyle.accentText : themeStyle.text }} onClick={() => setShakeEnabled(!shakeEnabled)}>
          {shakeEnabled ? '✅ Тряска включена' : '🚫 Тряска выключена'}
        </button>

        <select style={{ ...styles.input, marginTop: 8, backgroundColor: themeStyle.inputBg, color: themeStyle.text, borderColor: themeStyle.border }} value={shakeTarget} onChange={(e) => setShakeTarget(e.target.value)}>
          <option value="home">Тряска → Главная</option>
          <option value="stats">Тряска → Статистика</option>
          <option value="achievements">Тряска → Ачивки</option>
          <option value="settings">Тряска → Настройки</option>
          <option value="calc">Тряска → Калькулятор</option>
        </select>
      </div>

      <button type="button" style={{ ...themeStyle.bigBtn, marginBottom: 10, textAlign: 'left' }} onClick={() => setSub('security')}>
        🔒 Безопасность
        <div style={{ color: themeStyle.muted, fontSize: 12, fontWeight: 400, marginTop: 4 }}>PIN-код и вход по отпечатку</div>
      </button>

      {updateOpen && updateInfo && (
        <div style={styles.fullscreenBackdrop}>
          <div style={{ ...styles.fullscreenCard, backgroundColor: themeStyle.cardBg, borderColor: themeStyle.border }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', borderBottom: `1px solid ${themeStyle.border}` }}>
              <strong style={{ color: themeStyle.text, fontSize: 15, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                Обновление до версии {updateInfo.version}
              </strong>
              <button type="button" style={{ ...styles.addBtn, backgroundColor: themeStyle.accent, color: themeStyle.accentText, marginLeft: 6, padding: '6px 10px', fontSize: 13 }} onClick={closeUpdateDialog}>
                Закрыть
              </button>
            </div>

            {updateStage === 'choice' && (
              <div style={{ flex: 1, padding: 20, overflowY: 'auto' }}>
                <p style={{ color: themeStyle.text, fontSize: 14, marginTop: 0 }}>
                  Скачать обновление APK:
                </p>

                <button type="button" style={{ ...styles.addBtn, marginTop: 12, width: '100%', backgroundColor: themeStyle.accent, color: themeStyle.accentText, fontSize: 15, padding: '14px 16px' }} onClick={startDownload}>
                  📥 Скачать APK
                </button>
                <p style={{ color: themeStyle.muted, fontSize: 12, marginTop: 6, marginBottom: 0 }}>
                  Файл сохранится как A1 WORK.apk. После старта проверьте шторку уведомлений.
                </p>

                <button type="button" style={{ ...styles.addBtn, marginTop: 14, width: '100%', backgroundColor: themeStyle.btnBg, color: themeStyle.text, fontSize: 14, padding: '12px 16px' }} onClick={() => nativeOpenExternal(updateInfo.url)}>
                  ↗ Открыть ссылку в браузере
                </button>
              </div>
            )}

            {updateStage === 'downloading' && (
              <div style={{ flex: 1, padding: 20, overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
                <div style={{ fontSize: 42, textAlign: 'center', marginTop: 10 }}>📥</div>
                <h2 style={{ color: themeStyle.text, fontSize: 18, textAlign: 'center', marginTop: 10, marginBottom: 6 }}>
                  Загрузка запущена
                </h2>
                <p style={{ color: themeStyle.text, fontSize: 14, textAlign: 'center', marginTop: 0 }}>
                  Опустите <strong>шторку уведомлений</strong> и нажмите на уведомление о загрузке — откроется установщик APK.
                </p>
                <p style={{ color: themeStyle.muted, fontSize: 12, textAlign: 'center' }}>
                  Если уведомление пропало — откройте «Файлы» → «Загрузки» и нажмите на файл <strong>A1 WORK.apk</strong>.
                </p>

                <button type="button" style={{ ...styles.addBtn, marginTop: 16, width: '100%', backgroundColor: themeStyle.accent, color: themeStyle.accentText, fontSize: 15, padding: '14px 16px' }} onClick={startDownload}>
                  ⬇ Скачать ещё раз
                </button>

                <button type="button" style={{ ...styles.addBtn, marginTop: 10, width: '100%', backgroundColor: themeStyle.btnBg, color: themeStyle.text, fontSize: 14, padding: '12px 16px' }} onClick={openDownloads}>
                  📂 Открыть загрузки
                </button>

                <button type="button" style={{ ...styles.addBtn, marginTop: 10, width: '100%', backgroundColor: themeStyle.btnBg, color: themeStyle.text, fontSize: 14, padding: '12px 16px' }} onClick={closeUpdateDialog}>
                  Готово
                </button>

                <p style={{ color: themeStyle.muted, fontSize: 11, textAlign: 'center', marginTop: 16, wordBreak: 'break-all' }}>
                  Ссылка: {updateInfo.url}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================
   СТИЛИ И ТЕМЫ
============================================================ */
const styles = {
  root: {
    position: 'fixed',
    inset: 0,
    display: 'flex',
    flexDirection: 'column',
    width: '100%',
    height: '100%',
    fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
    boxSizing: 'border-box',
    overflow: 'hidden',
  },
  appHeader: {
    flexShrink: 0,
    padding: 'calc(env(safe-area-inset-top, 0px) + 14px) 16px 12px 16px',
    borderBottomWidth: 1,
    borderBottomStyle: 'solid',
    display: 'flex',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    width: '100%',
    boxSizing: 'border-box',
    zIndex: 100,
  },
  appHeaderTitle: { fontSize: 24, fontWeight: 700 },
  appHeaderSub: { fontSize: 13 },
  middle: {
    flex: 1,
    minHeight: 0,
    overflowY: 'auto',
    WebkitOverflowScrolling: 'touch',
    padding: '16px 16px 24px 16px',
    width: '100%',
    boxSizing: 'border-box',
  },
  page: { width: '100%', boxSizing: 'border-box' },
  title: { fontSize: 24, marginBottom: 4 },
  subtitle: { marginBottom: 20, fontSize: 14 },
  h2: { fontSize: 18, margin: 0 },
  headerRow: { display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 },
  backPill: { padding: '10px 18px', borderRadius: 24, borderWidth: 1, borderStyle: 'solid', fontSize: 15, fontWeight: 600, cursor: 'pointer' },
  field: { marginBottom: 12 },
  label: { display: 'block', fontSize: 12, marginBottom: 4 },
  input: { width: '100%', padding: '10px 12px', fontSize: 15, borderRadius: 10, boxSizing: 'border-box', borderWidth: 1, borderStyle: 'solid' },
  sep: { height: 8 },
  addBox: { display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  addBtn: { padding: '10px 14px', border: 'none', borderRadius: 10, fontWeight: 600, cursor: 'pointer' },
  counterTop: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, gap: 6 },
  counterName: { fontSize: 16 },
  counterVal: { fontSize: 14 },
  delBtn: { background: 'transparent', border: 'none', color: '#ff5555', fontSize: 16, cursor: 'pointer' },
  progressInner: { height: '100%', borderRadius: 6 },
  counterBtns: { display: 'flex', gap: 8, flexWrap: 'wrap' },
  minusBtn: { width: 44, height: 40, borderRadius: 10, border: 'none', fontSize: 16, cursor: 'pointer' },
  plusBtn: { width: 56, height: 40, borderRadius: 10, border: 'none', fontSize: 18, fontWeight: 700, cursor: 'pointer' },
  resetBtn: { marginLeft: 'auto', padding: '10px 14px', borderRadius: 10, border: 'none', cursor: 'pointer' },
  row: { display: 'flex', justifyContent: 'space-between', padding: '6px 0', fontSize: 14, borderBottomWidth: 1, borderBottomStyle: 'solid' },
  fixedMenu: {
    flexShrink: 0,
    padding: '8px 12px calc(env(safe-area-inset-bottom) + 8px) 12px',
    borderTopWidth: 1,
    borderTopStyle: 'solid',
    display: 'flex',
    justifyContent: 'center',
    width: '100%',
    boxSizing: 'border-box',
    zIndex: 100,
  },
  glassBar: { display: 'flex', justifyContent: 'space-around', alignItems: 'center', padding: '6px', borderRadius: 30, borderWidth: 1, borderStyle: 'solid', width: '100%', maxWidth: 400 },
  tabBtn: { background: 'transparent', border: 'none', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, cursor: 'pointer', flex: 1, padding: '6px 0', borderRadius: 24 },
  grid2: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 },
  paletteRow: { display: 'flex', flexWrap: 'wrap', gap: 6, width: '100%' },
  paletteDot: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderStyle: 'solid', cursor: 'pointer', padding: 0 },
  modalBackdrop: { position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 999, padding: 20 },
  modalCard: { width: '100%', maxWidth: 360, borderRadius: 16, borderWidth: 1, borderStyle: 'solid', padding: 20, maxHeight: '85vh', overflowY: 'auto' },
  fullscreenBackdrop: { position: 'fixed', inset: 0, zIndex: 2000, backgroundColor: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'stretch', justifyContent: 'stretch', padding: 0 },
  fullscreenCard: { flex: 1, display: 'flex', flexDirection: 'column', width: '100%', height: '100%', borderRadius: 0, borderWidth: 0, overflow: 'hidden' },
};

const darkTheme = {
  bg: '#131519', text: '#e8eaee', muted: '#9aa1ad', border: '#2c313a', accent: '#22d3ee', accentText: '#0b1a1f',
  inputBg: '#1c1f25', btnBg: '#333333', activeBg: 'rgba(34,211,238,0.12)', glassBg: '#1c1f25', cardBg: '#1c1f25',
  bigBtn: { display: 'block', width: '100%', padding: '16px 18px', marginBottom: 0, backgroundColor: '#1c1f25', border: '1px solid #2c313a', borderRadius: 18, color: '#e8eaee', fontSize: 16, fontWeight: 600, textAlign: 'center', cursor: 'pointer' },
  counterCard: { backgroundColor: '#1c1f25', border: '1px solid #2c313a', borderRadius: 16, padding: 16, marginBottom: 12 },
  progressOuter: { height: 10, backgroundColor: '#2c313a', borderRadius: 6, overflow: 'hidden', marginBottom: 10 },
  toggle: { background: '#1c1f25', border: '1px solid #2c313a', borderRadius: 12, padding: '8px 12px', cursor: 'pointer', fontSize: 14, color: '#e8eaee' },
};

const lightTheme = {
  bg: '#f5f6f8', text: '#16181d', muted: '#6a707c', border: '#e3e6ea', accent: '#0e7490', accentText: '#ffffff',
  inputBg: '#ffffff', btnBg: '#e5e7eb', activeBg: 'rgba(14,116,144,0.12)', glassBg: '#ffffff', cardBg: '#ffffff',
  bigBtn: { display: 'block', width: '100%', padding: '16px 18px', marginBottom: 0, backgroundColor: '#ffffff', border: '1px solid #e3e6ea', borderRadius: 18, color: '#16181d', fontSize: 16, fontWeight: 600, textAlign: 'center', cursor: 'pointer' },
  counterCard: { backgroundColor: '#ffffff', border: '1px solid #e3e6ea', borderRadius: 16, padding: 16, marginBottom: 12 },
  progressOuter: { height: 10, backgroundColor: '#e3e6ea', borderRadius: 6, overflow: 'hidden', marginBottom: 10 },
  toggle: { background: '#ffffff', border: '1px solid #e3e6ea', borderRadius: 12, padding: '8px 12px', cursor: 'pointer', fontSize: 14, color: '#16181d' },
};

