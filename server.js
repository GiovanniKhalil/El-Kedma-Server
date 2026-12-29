// server.ts
import "dotenv/config";
import crypto from "node:crypto";
import path2 from "node:path";
import express from "express";

// server/dbStore.js
import fs from "node:fs/promises";
import path from "node:path";
var DEFAULT_STATE = {
  users: [],
  students: [],
  servants: [],
  supervisors: [],
  books: [],
  attendance: [],
  notifications: [],
  stagesList: [],
  updatedAt: (/* @__PURE__ */ new Date(0)).toISOString()
};
function getStoreFilePath() {
  if (process.env.VERCEL) {
    return "/tmp/el-kedma-store.json";
  }
  return path.resolve(process.cwd(), ".data", "el-kedma-store.json");
}
var memoryCache = null;
var warnedEphemeralVercelStore = false;
async function readStore() {
  const filePath = getStoreFilePath();
  try {
    const raw = await fs.readFile(filePath, "utf-8");
    const parsed = JSON.parse(raw);
    const state = {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      students: Array.isArray(parsed.students) ? parsed.students : [],
      servants: Array.isArray(parsed.servants) ? parsed.servants : [],
      supervisors: Array.isArray(parsed.supervisors) ? parsed.supervisors : [],
      books: Array.isArray(parsed.books) ? parsed.books : [],
      attendance: Array.isArray(parsed.attendance) ? parsed.attendance : [],
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
      stagesList: Array.isArray(parsed.stagesList) ? parsed.stagesList : [],
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : (/* @__PURE__ */ new Date()).toISOString()
    };
    memoryCache = state;
    return state;
  } catch {
    if (memoryCache) return memoryCache;
    return { ...DEFAULT_STATE };
  }
}
async function writeStore(nextState) {
  const filePath = getStoreFilePath();
  const payload = {
    ...nextState,
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  memoryCache = payload;
  if (process.env.VERCEL && !warnedEphemeralVercelStore) {
    warnedEphemeralVercelStore = true;
    console.warn(
      "dbStore notice: Vercel /tmp storage is ephemeral across serverless invocations. Use Firebase Firestore as the primary persistent database."
    );
  }
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  try {
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(tmpPath, JSON.stringify(payload, null, 2), "utf-8");
    await fs.rename(tmpPath, filePath);
  } catch (err) {
    await fs.unlink(tmpPath).catch(() => void 0);
    console.warn("dbStore write warning:", err instanceof Error ? err.message : String(err));
  }
  return payload;
}
async function hasAdminUser() {
  const state = await readStore();
  return state.users.some((u) => u.role === "amin_khedma_am");
}
async function findUserByIdentifier(identifier) {
  const clean = identifier.trim().toLowerCase();
  if (!clean) return void 0;
  const state = await readStore();
  return state.users.find(
    (u) => u.username.toLowerCase() === clean || u.id.toLowerCase() === clean || u.phone && u.phone.trim() === identifier.trim()
  );
}
async function getStudents() {
  const state = await readStore();
  return state.students;
}
async function saveStudents(students) {
  const state = await readStore();
  const updated = await writeStore({
    ...state,
    students
  });
  return updated.students;
}

// server.ts
var RUNTIME_FALLBACK_SECRET = crypto.randomBytes(32).toString("hex");
var warnedMissingSessionSecret = false;
function getSessionSecret() {
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) return envSecret;
  if (process.env.NODE_ENV === "production" && !warnedMissingSessionSecret) {
    warnedMissingSessionSecret = true;
    console.warn(
      "SECURITY WARNING: SESSION_SECRET is unset or shorter than 16 characters in production. Using an ephemeral secret; sessions will reset across cold starts."
    );
  }
  return RUNTIME_FALLBACK_SECRET;
}
function getTodayLocalIsoDate() {
  const now = /* @__PURE__ */ new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
var RATE_LIMIT_WINDOW_MS = 15 * 60 * 1e3;
var RATE_LIMIT_MAX_ATTEMPTS = 20;
var authRateBuckets = /* @__PURE__ */ new Map();
var lastRateLimitSweep = Date.now();
function getClientIp(req) {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) {
    return forwarded.split(",")[0].trim();
  }
  return req.ip || req.socket.remoteAddress || "unknown";
}
function checkAuthRateLimit(req, scope) {
  const now = Date.now();
  if (now - lastRateLimitSweep > 5 * 60 * 1e3) {
    lastRateLimitSweep = now;
    for (const [key2, bucket] of authRateBuckets.entries()) {
      bucket.timestamps = bucket.timestamps.filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
      if (bucket.timestamps.length === 0) {
        authRateBuckets.delete(key2);
      }
    }
  }
  const key = `${scope}:${getClientIp(req)}`;
  const existing = authRateBuckets.get(key) || { timestamps: [] };
  existing.timestamps = existing.timestamps.filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
  if (existing.timestamps.length >= RATE_LIMIT_MAX_ATTEMPTS) {
    authRateBuckets.set(key, existing);
    return false;
  }
  existing.timestamps.push(now);
  authRateBuckets.set(key, existing);
  return true;
}
function isValidStoredStudent(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const candidate = value;
  return typeof candidate.name === "string" && candidate.name.trim().length > 0 && candidate.name.length <= 150 && (candidate.id === void 0 || typeof candidate.id === "string" && candidate.id.length <= 128) && (candidate.stage === void 0 || typeof candidate.stage === "string" && candidate.stage.length <= 100) && (candidate.phone === void 0 || typeof candidate.phone === "string" && candidate.phone.length <= 32);
}
function hashServerPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${derived}`;
}
function verifyServerPassword(password, storedHash) {
  if (!password || !storedHash) return false;
  if (storedHash.startsWith("scrypt:")) {
    const parts = storedHash.split(":");
    if (parts.length !== 3) return false;
    const [, salt, hex] = parts;
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(hex, "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  }
  if (storedHash.startsWith("sha256$")) {
    const parts = storedHash.split("$");
    if (parts.length !== 3) return false;
    const [, salt, expectedHex] = parts;
    if (!salt || !/^[0-9a-f]{64}$/i.test(expectedHex)) return false;
    const digest = crypto.createHash("sha256").update(`${password}:${salt}`).digest("hex");
    const actual = Buffer.from(digest, "hex");
    const expected = Buffer.from(expectedHex, "hex");
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  }
  if (storedHash.startsWith("sha256:")) {
    const salt = "st_john_church_el_mearag_2026";
    const digest = crypto.createHash("sha256").update(`${password}:${salt}`).digest("hex");
    const actual = Buffer.from(digest, "hex");
    const expectedHex = storedHash.slice("sha256:".length);
    if (!/^[0-9a-f]{64}$/i.test(expectedHex)) return false;
    const expected = Buffer.from(expectedHex, "hex");
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  }
  return false;
}
function signSessionToken(payload) {
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf-8").toString("base64url");
  const sig = crypto.createHmac("sha256", getSessionSecret()).update(encodedPayload).digest("base64url");
  return `${encodedPayload}.${sig}`;
}
function verifySessionToken(token) {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encodedPayload, signature] = parts;
  if (!encodedPayload || !signature) return null;
  const expectedSig = crypto.createHmac("sha256", getSessionSecret()).update(encodedPayload).digest("base64url");
  const sigBuf = Buffer.from(signature);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf-8")
    );
    if (!parsed || typeof parsed.userId !== "string" || typeof parsed.username !== "string" || typeof parsed.role !== "string" || typeof parsed.exp !== "number") {
      return null;
    }
    if (Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
function extractBearerToken(req) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  return authHeader.slice(7).trim() || null;
}
function requireAuth(req, res, next) {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ ok: false, error: "Unauthorized: missing session token" });
    return;
  }
  const session = verifySessionToken(token);
  if (!session) {
    res.status(401).json({ ok: false, error: "Unauthorized: invalid or expired session token" });
    return;
  }
  req.session = session;
  next();
}
function sanitizeUser(user) {
  const { passwordHash: _ignored, ...safe } = user;
  return safe;
}
function createApp() {
  const app = express();
  app.use(express.json({ limit: "4mb" }));
  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      status: "healthy",
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  });
  app.get("/api/auth/bootstrap-status", async (_req, res) => {
    try {
      const initialized = await hasAdminUser();
      res.json({
        ok: true,
        initialized,
        needsBootstrap: !initialized
      });
    } catch {
      res.status(500).json({ ok: false, error: "Failed to inspect bootstrap status" });
    }
  });
  app.post("/api/auth/bootstrap", async (req, res) => {
    if (!checkAuthRateLimit(req, "bootstrap")) {
      res.status(429).json({ ok: false, error: "Too many bootstrap attempts. Please try again later." });
      return;
    }
    try {
      const alreadyInitialized = await hasAdminUser();
      if (alreadyInitialized) {
        res.status(409).json({ ok: false, error: "System already initialized" });
        return;
      }
      const body = req.body;
      const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
      const name = typeof body.name === "string" ? body.name.trim() : "";
      const password = typeof body.password === "string" ? body.password.trim() : "";
      const phone = typeof body.phone === "string" ? body.phone.trim() : "";
      if (!username || !/^[a-zA-Z._]{3,30}$/.test(username)) {
        res.status(400).json({ ok: false, error: "Invalid username format" });
        return;
      }
      if (!name) {
        res.status(400).json({ ok: false, error: "Name is required" });
        return;
      }
      if (password.length < 6) {
        res.status(400).json({ ok: false, error: "Password must be at least 6 characters" });
        return;
      }
      const store = await readStore();
      const adminUser = {
        id: `u_${crypto.randomUUID()}`,
        username,
        name,
        role: "amin_khedma_am",
        assignedStage: "\u0639\u0627\u0645\u0629",
        phone,
        passwordHash: hashServerPassword(password),
        isTempPassword: false,
        createdAt: getTodayLocalIsoDate()
      };
      await writeStore({
        ...store,
        users: [...store.users, adminUser]
      });
      const exp = Date.now() + 7 * 24 * 60 * 60 * 1e3;
      const token = signSessionToken({
        userId: adminUser.id,
        username: adminUser.username,
        role: adminUser.role,
        exp
      });
      res.status(201).json({
        ok: true,
        token,
        user: sanitizeUser(adminUser)
      });
    } catch {
      res.status(500).json({ ok: false, error: "Bootstrap failed" });
    }
  });
  app.post("/api/auth/login", async (req, res) => {
    if (!checkAuthRateLimit(req, "login")) {
      res.status(429).json({ ok: false, error: "Too many login attempts. Please try again later." });
      return;
    }
    try {
      const body = req.body;
      const identifier = typeof body.identifier === "string" ? body.identifier.trim() : typeof body.username === "string" ? body.username.trim() : "";
      const password = typeof body.password === "string" ? body.password.trim() : "";
      if (!identifier || !password) {
        res.status(400).json({ ok: false, error: "Username and password are required" });
        return;
      }
      const user = await findUserByIdentifier(identifier);
      if (!user || !verifyServerPassword(password, user.passwordHash)) {
        res.status(401).json({ ok: false, error: "Invalid credentials" });
        return;
      }
      const exp = Date.now() + 7 * 24 * 60 * 60 * 1e3;
      const token = signSessionToken({
        userId: user.id,
        username: user.username,
        role: user.role,
        exp
      });
      res.json({
        ok: true,
        token,
        user: sanitizeUser(user)
      });
    } catch {
      res.status(500).json({ ok: false, error: "Login failed" });
    }
  });
  app.get("/api/auth/me", requireAuth, async (req, res) => {
    const user = await findUserByIdentifier(req.session.userId);
    if (!user) {
      res.json({
        ok: true,
        session: req.session
      });
      return;
    }
    res.json({
      ok: true,
      user: sanitizeUser(user)
    });
  });
  app.get("/api/students", requireAuth, async (req, res) => {
    const role = req.session?.role;
    if (!role || !["amin_khedma_am", "amin_fasl", "khadem"].includes(role)) {
      res.status(403).json({ ok: false, error: "Forbidden" });
      return;
    }
    try {
      const students = await getStudents();
      res.json({ ok: true, students });
    } catch {
      res.status(500).json({ ok: false, error: "Failed to load students" });
    }
  });
  app.post("/api/students", requireAuth, async (req, res) => {
    const role = req.session?.role;
    if (!role || !["amin_khedma_am", "amin_fasl", "khadem"].includes(role)) {
      res.status(403).json({ ok: false, error: "Forbidden" });
      return;
    }
    try {
      const body = req.body;
      if (Array.isArray(body.students)) {
        if (role !== "amin_khedma_am") {
          res.status(403).json({ ok: false, error: "Forbidden: only amin_khedma_am can overwrite all students" });
          return;
        }
        if (!body.students.every(isValidStoredStudent)) {
          res.status(400).json({ ok: false, error: "Invalid student record in array" });
          return;
        }
        const normalized = body.students.map((s) => ({
          ...s,
          id: s.id || `c_${crypto.randomUUID()}`,
          stage: typeof s.stage === "string" && s.stage ? s.stage : "\u0639\u0627\u0645\u0629"
        }));
        const saved = await saveStudents(normalized);
        res.json({ ok: true, students: saved });
        return;
      }
      if (body.student && typeof body.student === "object") {
        if (!isValidStoredStudent(body.student)) {
          res.status(400).json({ ok: false, error: "Invalid student payload (name is required)" });
          return;
        }
        const candidate = body.student;
        const current = await getStudents();
        const studentRecord = {
          ...candidate,
          id: candidate.id || `c_${crypto.randomUUID()}`,
          stage: typeof candidate.stage === "string" && candidate.stage ? candidate.stage : "\u0639\u0627\u0645\u0629"
        };
        const existingIdx = current.findIndex((s) => s.id === studentRecord.id);
        const nextList = existingIdx >= 0 ? current.map((s, idx) => idx === existingIdx ? studentRecord : s) : [...current, studentRecord];
        const saved = await saveStudents(nextList);
        res.status(201).json({ ok: true, student: studentRecord, students: saved });
        return;
      }
      res.status(400).json({ ok: false, error: "Expected students array or student object" });
    } catch {
      res.status(500).json({ ok: false, error: "Failed to save students" });
    }
  });
  app.get("/api/state", requireAuth, async (req, res) => {
    const role = req.session?.role;
    if (!role || !["amin_khedma_am", "amin_fasl", "khadem"].includes(role)) {
      res.status(403).json({ ok: false, error: "Forbidden" });
      return;
    }
    try {
      const state = await readStore();
      res.json({
        ok: true,
        state: {
          students: state.students,
          servants: state.servants,
          supervisors: state.supervisors,
          books: state.books,
          attendance: state.attendance,
          notifications: state.notifications,
          stagesList: state.stagesList,
          users: state.users.map(sanitizeUser),
          updatedAt: state.updatedAt
        }
      });
    } catch {
      res.status(500).json({ ok: false, error: "Failed to load state" });
    }
  });
  app.post("/api/state", requireAuth, async (req, res) => {
    if (req.session?.role !== "amin_khedma_am") {
      res.status(403).json({ ok: false, error: "Forbidden: only amin_khedma_am can overwrite application state" });
      return;
    }
    try {
      const incoming = req.body;
      if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) {
        res.status(400).json({ ok: false, error: "Invalid state payload" });
        return;
      }
      if (incoming.students !== void 0) {
        if (!Array.isArray(incoming.students) || !incoming.students.every(isValidStoredStudent)) {
          res.status(400).json({ ok: false, error: "Invalid students list in state payload" });
          return;
        }
      }
      const isObjectArray = (val) => Array.isArray(val) && val.every((item) => item && typeof item === "object" && !Array.isArray(item));
      const current = await readStore();
      const updated = await writeStore({
        ...current,
        students: Array.isArray(incoming.students) ? incoming.students : current.students,
        servants: isObjectArray(incoming.servants) ? incoming.servants : current.servants,
        supervisors: isObjectArray(incoming.supervisors) ? incoming.supervisors : current.supervisors,
        books: isObjectArray(incoming.books) ? incoming.books : current.books,
        attendance: isObjectArray(incoming.attendance) ? incoming.attendance : current.attendance,
        notifications: isObjectArray(incoming.notifications) ? incoming.notifications : current.notifications,
        stagesList: isObjectArray(incoming.stagesList) ? incoming.stagesList : current.stagesList
      });
      res.json({
        ok: true,
        updatedAt: updated.updatedAt
      });
    } catch {
      res.status(500).json({ ok: false, error: "Failed to persist state" });
    }
  });
  return app;
}
async function startLocalServer() {
  const app = createApp();
  const port = Number(process.env.PORT) || 3e3;
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path2.resolve(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path2.join(distPath, "index.html"));
    });
  }
  app.listen(port, "0.0.0.0", () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}
if (!process.env.VERCEL) {
  void startLocalServer();
}
export {
  createApp
};
