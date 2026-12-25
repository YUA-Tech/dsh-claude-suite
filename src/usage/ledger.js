export default function initLedger(commonModule) {
  const { asMs } = commonModule,
    LEGACY_KEY = "claudeSuiteSessionTokens",
    LEDGER_KEY = "claudeSuiteTokenLedger",
    FORGET = "claudeSuiteTokenLedger:forgotten:v1",
    RETENTION_DAYS = 400;
  function daySerial(timestamp) {
    const date = new Date(timestamp);
    return Math.floor(
      Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 864e5,
    );
  }
  function serialToMs(serial) {
    const date = new Date(serial * 864e5);
    return new Date(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      date.getUTCDate(),
    ).getTime();
  }
  function dictionary(source) {
    return Object.assign(
      Object.create(null),
      source && typeof source == "object" && !Array.isArray(source) ? source : {},
    );
  }
  const JOURNAL_PREFIX = LEDGER_KEY + ":journal:v2:";
  function createTokenLedger(storage, lookupSession, locks = null, onIssue = null) {
    // Deleted sessions leave the ledger. Tombstones (id -> deleted-at) make this
    // survive journals from other tabs that still carry the old counts.
    const issues = new Set();
    function setIssue(kind, active) {
      if (issues.has(kind) === active) return;
      if (active) issues.add(kind);
      else issues.delete(kind);
      try { onIssue?.(["write","forget","read","corrupt","cleared"].find(key => issues.has(key)) ?? null); } catch {}
    }
    let forgotten = new Set(),
      cache = null,
      pending = new Map(),
      warned = !1,
      compacting = !1,
      sequence = 0,
      journalCount = 0;
    const writerId =
        globalThis.crypto?.randomUUID?.() ||
        `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`,
      reportFailure = (b, kind = "read") => {
        setIssue(kind, true);
        warned ||
          ((warned = !0),
          console.warn("[claude-suite] token ledger could not be saved:", b));
      };
    function validateSnapshot(snapshot) {
      const isObject = (x) => x && typeof x == "object" && !Array.isArray(x),
        isCount = (x) => Number.isSafeInteger(x) && x >= 0,
        isTimestamp = (x) => Number.isFinite(x) && x > 0 && x <= 864e13;
      for (const x of ["days", "sessions"])
        if (Object.prototype.hasOwnProperty.call(snapshot, x) && !isObject(snapshot[x]))
          throw new Error("Invalid token ledger " + x);
      const validated = {
        days: dictionary(snapshot?.days),
        sessions: dictionary(snapshot?.sessions),
        clearedAt: isTimestamp(snapshot?.clearedAt) ? snapshot.clearedAt : 0,
      };
      for (const [x, L] of Object.entries(validated.days)) {
        if (
          !isObject(L) ||
          !Number.isSafeInteger(Number(x)) ||
          !isCount(L.tok) ||
          !isObject(L.s) ||
          !Object.values(L.s).every(isCount)
        )
          throw new Error("Invalid token ledger day");
        validated.days[x] = {
          tok: L.tok,
          s: dictionary(L.s),
        };
      }
      for (const [x, L] of Object.entries(validated.sessions)) {
        if (!isObject(L) || !x || !isCount(L.tok) || !isTimestamp(L.at))
          throw new Error("Invalid token ledger session");
        validated.sessions[x] = {
          tok: L.tok,
          at: L.at,
          ...(L.retained ? { retained: !0 } : null),
        };
      }
      return validated;
    }
    function applyDelta(ledger, u) {
      const { id, tok: total, at: timestamp, day } = u;
      if (
        typeof id != "string" ||
        !id ||
        !Number.isSafeInteger(total) ||
        total < 0 ||
        !Number.isFinite(timestamp) ||
        timestamp <= 0 ||
        timestamp > 864e13 ||
        !Number.isSafeInteger(day)
      )
        return !1;
      if (forgotten.has(id)) return !1;
      const session = ledger.sessions[id],
        previousTotal = session?.tok || 0;
      if (total <= previousTotal) return false;
      const delta = total - previousTotal;
      const previous = ledger.days[String(day)];
      if (!Number.isSafeInteger((previous?.tok ?? 0) + delta) ||
          !Number.isSafeInteger((previous?.s[id] ?? 0) + delta)) return false;
      ledger.sessions[id] = {
        tok: total,
        at: Math.max(timestamp, session?.at || 0),
        ...(session?.retained ? { retained: !0 } : null),
      };
      const dayKey = String(day),
        bucket =
          ledger.days[dayKey] ||
          (ledger.days[dayKey] = {
            tok: 0,
            s: Object.create(null),
          });
      return ((bucket.tok += delta), (bucket.s[id] = (bucket.s[id] ?? 0) + delta), !0);
    }
    function pruneExpired(ledger) {
      const firstDay = daySerial(Date.now()) - RETENTION_DAYS + 1,
        firstTime = serialToMs(firstDay);
      for (const o of Object.keys(ledger.days)) Number(o) < firstDay && delete ledger.days[o];
      for (const o of Object.keys(ledger.sessions))
        ledger.sessions[o].at < firstTime && delete ledger.sessions[o];
      return ledger;
    }
    function parseJson(raw, fallback) {
      try {
        return JSON.parse(raw) || fallback;
      } catch {
        return fallback;
      }
    }
    function readForgotten() {
      const raw = parseJson(storage?.getItem?.(FORGET) ?? null, {}),
        limit = Date.now() - RETENTION_DAYS * 864e5,
        out = Object.create(null);
      if (raw && typeof raw == "object" && !Array.isArray(raw))
        for (const [id, at] of Object.entries(raw))
          Number.isFinite(at) && at >= limit && (out[id] = at);
      return out;
    }
    function dropForgotten(ledger) {
      if (!forgotten.size) return ledger;
      for (const id of forgotten) delete ledger.sessions[id];
      for (const [day, entry] of Object.entries(ledger.days)) {
        for (const id of Object.keys(entry.s)) {
          if (!forgotten.has(id)) continue;
          entry.tok = Math.max(0, entry.tok - entry.s[id]);
          delete entry.s[id];
        }
        if (!Object.keys(entry.s).length) delete ledger.days[day];
      }
      return ledger;
    }
    function readSnapshot() {
      let corrupt = false;
      if (!storage?.getItem || typeof storage.key != "function")
        throw new Error("Token storage unavailable");

      for (let index = 0; index < 3; index++) {
        const item = storage.getItem(LEDGER_KEY),
          t = item === null ? {} : parseJson(item, null);
        if (!t || typeof t != "object" || Array.isArray(t))
          throw new Error("Invalid token ledger snapshot");
        const marks = readForgotten();
        for (const [id, at] of Object.entries(t.importedMarks || {}))
          if (Number.isSafeInteger(at) && at >= Date.now() - RETENTION_DAYS * 864e5)
            marks[id] = Math.max(marks[id] || 0, at);
        forgotten = new Set(Object.keys(marks));
        const o = validateSnapshot(t),
          clearedAt = o.clearedAt || 0,
          y = clearedAt > 0 ? {} : parseJson(storage.getItem(LEGACY_KEY), {});
        for (const [d, A] of Object.entries(y)) {
          if (o.sessions[d] || !A || typeof A != "object") continue;
          const R = Number(A.tok),
            Z = Number(A.at),
            fe = Number.isFinite(Z) && Z > 0 && Z <= 864e13 ? Z : Date.now();
          Number.isSafeInteger(R) &&
            R > 0 &&
            daySerial(fe) >= daySerial(Date.now()) - RETENTION_DAYS + 1 &&
            applyDelta(o, {
              id: d,
              tok: R,
              at: fe,
              day: daySerial(fe),
            });
        }
        const x = [],
          L = [],
          l = [];
        for (let d = 0, length = storage.length; d < length; d++) {
          const R = storage.key(d);
          typeof R == "string" && R.startsWith(JOURNAL_PREFIX) && x.push(R);
        }
        for (const d of new Set(x)) {
          const A = parseJson(storage.getItem(d), null);
          if (
            !Array.isArray(A) ||
            !A.every(
              (R) =>
                R &&
                typeof R == "object" &&
                typeof R.id == "string" &&
                R.id &&
                Number.isSafeInteger(R.tok) &&
                R.tok >= 0 &&
                Number.isFinite(R.at) &&
                R.at > 0 &&
                R.at <= 864e13 &&
                Number.isSafeInteger(R.day),
            )
          ) {
            if (storage.getItem(d) !== null) {
              corrupt = true;
              reportFailure(
                new Error(
                  "Invalid token ledger journal; preserved for recovery",
                ), "corrupt",
              );
            }
            continue;
          }
          l.push(d);
          for (const R of A) L.push(R);
        }
        if (storage.getItem(LEDGER_KEY) !== item) continue;
        L.sort(
          (d, A) =>
            (Number(d.at) || 0) - (Number(A.at) || 0) ||
            (Number(d.tok) || 0) - (Number(A.tok) || 0),
        );
        const c = Math.max(serialToMs(daySerial(Date.now()) - RETENTION_DAYS + 1), clearedAt + 1);
        for (const d of L) d.at >= c && applyDelta(o, d);
        setIssue("corrupt", corrupt);
        return {
          store: pruneExpired(dropForgotten(o)),
          keys: l, marks,
        };
      }
      throw new Error("Token ledger changed during read");
    }
    function mergePending(store) {
      // Pending writes must respect the same clear boundary as saved journals.
      for (const [key, delta] of pending) {
        if (delta.at <= store.clearedAt) pending.delete(key);
        else applyDelta(store, delta);
      }
    }
    function refresh() {
      try {
        const { store, keys } = readSnapshot();
        mergePending(store);
        setIssue("read", false);
        return ((cache = store), (journalCount = keys.length), journalCount);
      } catch (error) {
        return (reportFailure(error), cache || (cache = validateSnapshot({})), -1);
      }
    }
    function load() {
      return (cache || refresh(), cache);
    }
    function record(sessionId, total) {
      if (typeof sessionId != "string" || !sessionId || !Number.isSafeInteger(total) || total < 0)
        return !1;
      const ledger = load(),
        previous = ledger.sessions[sessionId],
        now = Date.now();
      let x = 0;
      try {
        if (!previous) {
          const l = lookupSession?.(sessionId);
          x = l ? asMs(l.updatedAt) : 0;
        }
      } catch (error) {
        reportFailure(error);
      }
      const delta = {
        id: sessionId,
        tok: total,
        at: Math.max(now, ledger.clearedAt + 1),
        day: daySerial(x > 0 && x <= 864e13 ? x : now),
      };
      return applyDelta(ledger, delta) ? (pending.set(JSON.stringify([sessionId, delta.day]), delta), !0) : !1;
    }
    function compact(journalSize, urgent = !1) {
      if (!((!urgent && journalSize < 24) || compacting || typeof locks?.request != "function")) {
        compacting = !0;
        try {
          Promise.resolve(
            locks.request(
              LEDGER_KEY + ":compact",
              {
                ifAvailable: !0,
              },
              (t) => {
                if (!t) return;
                const { store, keys, marks } = readSnapshot();
                if (!(keys.length < (urgent ? 2 : 24))) {
                  storage.setItem(LEDGER_KEY, JSON.stringify({...store, importedMarks: marks}));
                  for (const x of keys) storage.removeItem(x);
                  journalCount = 0;
                  mergePending(store);
                  cache = store;
                }
              },
            ),
          )
            .catch(reportFailure)
            .finally(() => {
              compacting = !1;
            });
        } catch (error) {
          ((compacting = !1), reportFailure(error));
        }
      }
    }
    function save() {
      if (!pending.size) return !0;
      try {
        if (!storage?.setItem || typeof storage.key != "function")
          throw new Error("Token storage unavailable");
        const b = JOURNAL_PREFIX + writerId + ":" + ++sequence;
        return (
          storage.setItem(b, JSON.stringify([...pending.values()])),
          pending.clear(),
          setIssue("write", false),
          (warned = !1),
          journalCount++,
          compact(journalCount),
          !0
        );
      } catch (error) {
        return (reportFailure(error, "write"), error?.name === "QuotaExceededError" && compact(journalCount, !0), !1);
      }
    }
    function forget(id) {
      if (typeof id != "string" || !id) return !1;
      try {
        if (!storage?.setItem) throw new Error("Token storage unavailable");
        const marks = readForgotten();
        marks[id] = Date.now();
        storage.setItem(FORGET, JSON.stringify(marks));
        forgotten = new Set(Object.keys(marks));
        for (const [key, entry] of pending) entry.id === id && pending.delete(key);
        setIssue("forget", false);
        return refresh() >= 0;
      } catch (error) {
        return (reportFailure(error, "forget"), !1);
      }
    }
    function shouldRetainDeleted() {
      try {
        const raw = storage?.getItem?.("claude-suite-persona");
        return raw ? JSON.parse(raw)?.retainDeletedUsage === !0 : !1;
      } catch {
        return !1;
      }
    }
    function retain(id) {
      if (typeof id != "string" || !id) return !1;
      try {
        const { store, marks, keys } = readSnapshot();
        mergePending(store);
        cache = store;
        journalCount = keys.length;
        setIssue("read", false);
        let entry = store.sessions[id];
        if (!entry && typeof lookupSession == "function") {
          const live = lookupSession(id);
          const updatedAt = live ? asMs(live.updatedAt) : 0;
          if (live && updatedAt > (store.clearedAt || 0) && updatedAt <= 864e13) {
            const serial = daySerial(updatedAt);
            const tok = Number.isSafeInteger(live.tokens) && live.tokens > 0 ? live.tokens : 0;
            const dayKey = String(serial);
            const bucket = store.days[dayKey] || (store.days[dayKey] = { tok: 0, s: Object.create(null) });
            if (tok > 0) {
              bucket.tok += tok;
              bucket.s[id] = (bucket.s[id] ?? 0) + tok;
            }
            entry = { tok, at: updatedAt };
          }
        }
        if (!entry) return false;
        const sessions = { ...store.sessions, [id]: { ...entry, retained: true } };
        storage.setItem(LEDGER_KEY, JSON.stringify({ ...store, sessions, importedMarks: marks }));
        store.sessions[id] = { ...entry, retained: true };
        for (const [key, delta] of pending) if (delta.id === id) pending.delete(key);
        if (typeof storage.removeItem === "function" && keys.length) {
          for (const key of keys) storage.removeItem(key);
          journalCount = 0;
        }
        setIssue("write", false);
        return true;
      } catch (error) {
        reportFailure(error, "write");
        return false;
      }
    }
    function clear() {
      try {
        if (!storage?.setItem || typeof storage.key != "function")
          throw new Error("Token storage unavailable");
        const clearedAt = Date.now();
        const journalKeys = [];
        for (let idx = 0, len = storage.length; idx < len; idx++) {
          const keyName = storage.key(idx);
          if (typeof keyName == "string" && keyName.startsWith(JOURNAL_PREFIX))
            journalKeys.push(keyName);
        }
        storage.setItem(
          LEDGER_KEY,
          JSON.stringify({ days: {}, sessions: {}, importedMarks: {}, clearedAt }),
        );
        storage.removeItem?.(FORGET);
        storage.removeItem?.(LEGACY_KEY);
        for (const keyName of journalKeys) storage.removeItem?.(keyName);
        forgotten = new Set();
        pending.clear();
        journalCount = 0;
        cache = validateSnapshot({ days: {}, sessions: {}, clearedAt });
        setIssue("cleared", false);
        setIssue("write", false);
        setIssue("forget", false);
        setIssue("corrupt", false);
        return !0;
      } catch (error) {
        return (reportFailure(error, "write"), !1);
      }
    }
    return {
      storageCleared: () => setIssue("cleared", true),
      load,
      save,
      record,
      refresh,
      forget,
      retain,
      shouldRetainDeleted,
      clear,
      isStorageKey: (b) =>
        b === null ||
        b === LEDGER_KEY ||
        b === FORGET ||
        b === LEGACY_KEY ||
        (typeof b == "string" && b.startsWith(JOURNAL_PREFIX)),
    };
  }
  return {
    retentionDays: RETENTION_DAYS,
    daySerial,
    serialToMs,
    createTokenLedger,
  };
}
