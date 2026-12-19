// Auth endpoint and rate-limiter tests.
// Runs the real Express app with the User model swapped for an in-memory
// store, so no database is needed. Run with: npm test
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcryptjs");

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret";

// Capture emails instead of sending them (must be set before the app loads)
const sentEmails = [];
const sendEmailPath = require.resolve("../utils/sendEmail");
require.cache[sendEmailPath] = {
  id: sendEmailPath,
  filename: sendEmailPath,
  loaded: true,
  exports: async (mail) => {
    sentEmails.push(mail);
  },
};

const crypto = require("node:crypto");
const User = require("../models/UserModel");
const app = require("../server");
const { limits } = require("../routes/authRoutes");

// In-memory users
const users = [];
User.findOne = async ({ email }) =>
  users.find((user) => user.email === email) || null;
User.create = async (data) => {
  if (users.some((user) => user.email === data.email)) {
    throw Object.assign(new Error("duplicate key"), { code: 11000 });
  }
  const user = {
    _id: String(users.length + 1),
    role: "customer",
    ...data,
    async save() {},
  };
  users.push(user);
  return user;
};
User.findById = (id) => ({
  select: async () => users.find((user) => user._id === id) || null,
});
User.findOneAndUpdate = async (filter, update) => {
  const user = users.find(
    (item) =>
      item.resetPasswordTokenHash === filter.resetPasswordTokenHash &&
      item.resetPasswordExpires > filter.resetPasswordExpires.$gt
  );
  if (!user) return null;
  Object.assign(user, update.$set);
  for (const key of Object.keys(update.$unset || {})) delete user[key];
  return user;
};

const PASSWORD = "correct123";
const addUser = (email) =>
  users.push({
    _id: String(users.length + 1),
    name: "Reader",
    email,
    password: bcrypt.hashSync(PASSWORD, 4),
    role: "customer",
    async save() {},
  });

// Each test uses its own fake client IP so limiter counts don't mix
app.set("trust proxy", true);
let ipCounter = 0;
const newIp = () => `10.0.${Math.floor(++ipCounter / 250)}.${ipCounter % 250}`;

let server;
let baseUrl;

before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

const post = async (path, body, ip, headers = {}) => {
  const response = await fetch(`${baseUrl}/api/auth/${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Forwarded-For": ip,
      ...headers,
    },
    body: JSON.stringify(body),
  });
  return { response, status: response.status, body: await response.json() };
};

// The Set-Cookie header for the session cookie, if any
const sessionCookie = (response) =>
  response.headers.getSetCookie().find((cookie) => cookie.startsWith("token="));

// "token=..." part, to send back like a browser would
const cookiePair = (response) => sessionCookie(response).split(";")[0];

const login = (email, password, ip) => post("login", { email, password }, ip);

const failLogins = async (count, email, ip) => {
  for (let i = 0; i < count; i++) {
    const result = await login(email, "wrong-password1", ip);
    assert.equal(result.status, 401);
  }
};

// --- Login rate limiting ---

test("locks email + IP after 5 failures, with Retry-After", async () => {
  const email = "lock@example.com";
  const ip = newIp();
  addUser(email);

  await failLogins(limits.LOGIN_FAILURES_PER_ACCOUNT, email, ip);

  const blocked = await login(email, PASSWORD, ip);
  assert.equal(blocked.status, 429);

  const retryAfter = Number(blocked.response.headers.get("retry-after"));
  assert.ok(retryAfter > 0 && retryAfter <= 15 * 60, `Retry-After ${retryAfter}`);
  assert.ok(blocked.body.retryAfter > 0);
  assert.equal(sessionCookie(blocked.response), undefined);
});

test("failures from another IP don't lock out the real user", async () => {
  const email = "victim@example.com";
  addUser(email);

  await failLogins(limits.LOGIN_FAILURES_PER_ACCOUNT, email, newIp());

  const real = await login(email, PASSWORD, newIp());
  assert.equal(real.status, 200);
  assert.ok(sessionCookie(real.response));
});

test("one locked email doesn't block other users on the same IP", async () => {
  const ip = newIp();
  addUser("shared-a@example.com");
  addUser("shared-b@example.com");

  await failLogins(limits.LOGIN_FAILURES_PER_ACCOUNT, "shared-a@example.com", ip);

  const other = await login("shared-b@example.com", PASSWORD, ip);
  assert.equal(other.status, 200);
});

test("email case doesn't dodge the lock", async () => {
  const ip = newIp();
  addUser("case@example.com");

  await failLogins(limits.LOGIN_FAILURES_PER_ACCOUNT, "Case@Example.com", ip);

  const blocked = await login("CASE@example.com", PASSWORD, ip);
  assert.equal(blocked.status, 429);
});

test("a successful login resets the failure count", async () => {
  const email = "reset@example.com";
  const ip = newIp();
  addUser(email);

  await failLogins(limits.LOGIN_FAILURES_PER_ACCOUNT - 1, email, ip);
  assert.equal((await login(email, PASSWORD, ip)).status, 200);

  // A full set of failures is allowed again before the lock
  await failLogins(limits.LOGIN_FAILURES_PER_ACCOUNT, email, ip);
  assert.equal((await login(email, PASSWORD, ip)).status, 429);
});

test("form errors (400) don't count as failed logins", async () => {
  const email = "typo@example.com";
  const ip = newIp();
  addUser(email);

  for (let i = 0; i < limits.LOGIN_FAILURES_PER_ACCOUNT + 2; i++) {
    const result = await login(email, "", ip);
    assert.equal(result.status, 400);
    assert.equal(result.body.field, "password");
  }

  assert.equal((await login(email, PASSWORD, ip)).status, 200);
});

test("per-IP backstop blocks spraying across many emails", async () => {
  const ip = newIp();

  for (let i = 0; i < limits.LOGIN_FAILURES_PER_IP; i++) {
    const result = await login(`spray${i}@example.com`, "wrong-password1", ip);
    assert.equal(result.status, 401);
  }

  const blocked = await login("spray-next@example.com", "wrong-password1", ip);
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.response.headers.get("retry-after")) > 0);
});

test("login gives the same error for unknown email and wrong password", async () => {
  addUser("known@example.com");

  const unknown = await login("nobody@example.com", PASSWORD, newIp());
  const wrong = await login("known@example.com", "wrong-password1", newIp());

  assert.equal(unknown.status, 401);
  assert.equal(unknown.body.message, "Invalid email or password");
  assert.deepEqual(unknown.body, wrong.body);
});

// --- Registration ---

const register = (email, ip, extra = {}) =>
  post("register", { name: "New Reader", email, password: "newpass123", ...extra }, ip);

test("flag off: register auto-logs in, and a taken email gets 409", async () => {
  delete process.env.REGISTER_HIDE_EXISTING_EMAILS;

  const created = await register("fresh@example.com", newIp());
  assert.equal(created.status, 201);
  assert.ok(sessionCookie(created.response), "logged in with a cookie");

  const taken = await register("FRESH@example.com", newIp());
  assert.equal(taken.status, 409);
  assert.equal(taken.body.message, "Email already in use");
  assert.equal(taken.body.field, "email");
});

test("register and login never return the password hash", async () => {
  delete process.env.REGISTER_HIDE_EXISTING_EMAILS;

  const created = await register("nohash@example.com", newIp());
  const loggedIn = await login("nohash@example.com", "newpass123", newIp());

  for (const result of [created, loggedIn]) {
    const text = JSON.stringify(result.body);
    assert.equal(result.body.user.password, undefined);
    assert.doesNotMatch(text, /\$2[aby]\$/, "no bcrypt hash in the body");
  }

  // Stored as a bcrypt hash, not the plain password
  const stored = users.find((user) => user.email === "nohash@example.com");
  assert.ok(await bcrypt.compare("newpass123", stored.password));
});

test("the User model never serializes the password or reset token", () => {
  const user = new User({
    name: "Reader",
    email: "json@example.com",
    password: "$2b$10$abcdefghijklmnopqrstuv",
    resetPasswordTokenHash: "abc",
  });
  const json = user.toJSON();
  assert.equal(json.password, undefined);
  assert.equal(json.resetPasswordTokenHash, undefined);
  assert.equal(json.email, "json@example.com");
});

test("flag on: register gives identical responses for new and taken emails", async () => {
  process.env.REGISTER_HIDE_EXISTING_EMAILS = "true";
  try {
    addUser("existing@example.com");

    const fresh = await register("brand-new@example.com", newIp());
    const taken = await register("Existing@example.com", newIp());

    assert.equal(fresh.status, 202);
    assert.equal(taken.status, fresh.status);
    assert.deepEqual(taken.body, fresh.body);
    assert.equal(sessionCookie(fresh.response), undefined);
    assert.equal(sessionCookie(taken.response), undefined);

    // The new account really was created
    assert.ok(users.some((user) => user.email === "brand-new@example.com"));
  } finally {
    delete process.env.REGISTER_HIDE_EXISTING_EMAILS;
  }
});

test("register validation still applies, with the field at fault", async () => {
  const ip = newIp();
  const weak = await register("weak@example.com", ip, { password: "abcdefgh" });
  assert.equal(weak.status, 400);
  assert.equal(weak.body.field, "password");

  const noName = await register("noname@example.com", ip, { name: " " });
  assert.equal(noName.status, 400);
  assert.equal(noName.body.field, "name");
});

test("register reports every invalid field at once", async () => {
  const result = await post(
    "register",
    { name: "", email: "not-an-email", password: "short" },
    newIp()
  );

  assert.equal(result.status, 400);
  assert.deepEqual(
    result.body.errors.map((error) => error.field),
    ["name", "email", "password"]
  );
});

test("register is rate limited per IP, with Retry-After", async () => {
  const ip = newIp();

  for (let i = 0; i < limits.REGISTRATIONS_PER_IP; i++) {
    const result = await register(`bulk${i}@example.com`, ip);
    assert.equal(result.status, 201);
  }

  const blocked = await register("bulk-next@example.com", ip);
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.response.headers.get("retry-after")) > 0);
});

// --- Error handling ---

test("unexpected errors return a generic 500 without details", async () => {
  const realFindOne = User.findOne;
  const realConsoleError = console.error;
  User.findOne = async () => {
    throw new Error("secret database details");
  };
  console.error = () => {};

  try {
    const result = await login("any@example.com", PASSWORD, newIp());
    assert.equal(result.status, 500);
    assert.deepEqual(result.body, {
      message: "Something went wrong. Please try again.",
    });
  } finally {
    User.findOne = realFindOne;
    console.error = realConsoleError;
  }
});

// --- Password reset ---

const tokenFromEmail = (mail) => mail.text.match(/reset-token=([a-f0-9]+)/)[1];

test("forgot-password gives the same response for known and unknown emails", async () => {
  addUser("forgetful@example.com");
  const before = sentEmails.length;

  const known = await post("forgot-password", { email: "Forgetful@example.com" }, newIp());
  const unknown = await post("forgot-password", { email: "ghost@example.com" }, newIp());

  assert.equal(known.status, 200);
  assert.equal(unknown.status, known.status);
  assert.deepEqual(unknown.body, known.body);

  // Only the registered email got a message
  assert.equal(sentEmails.length, before + 1);
  assert.equal(sentEmails.at(-1).to, "forgetful@example.com");
});

test("reset token is stored hashed and expires in 30 minutes", async () => {
  addUser("hashed@example.com");
  await post("forgot-password", { email: "hashed@example.com" }, newIp());

  const token = tokenFromEmail(sentEmails.at(-1));
  const user = users.find((item) => item.email === "hashed@example.com");

  assert.notEqual(user.resetPasswordTokenHash, token);
  assert.equal(
    user.resetPasswordTokenHash,
    crypto.createHash("sha256").update(token).digest("hex")
  );

  const minutesLeft = (user.resetPasswordExpires - Date.now()) / 60000;
  assert.ok(minutesLeft > 29 && minutesLeft <= 30, `${minutesLeft} minutes`);
});

test("a reset link sets the new password and works only once", async () => {
  addUser("resetme@example.com");
  await post("forgot-password", { email: "resetme@example.com" }, newIp());
  const token = tokenFromEmail(sentEmails.at(-1));

  const reset = await post("reset-password", { token, password: "brandnew99" }, newIp());
  assert.equal(reset.status, 200);

  assert.equal((await login("resetme@example.com", "brandnew99", newIp())).status, 200);
  assert.equal((await login("resetme@example.com", PASSWORD, newIp())).status, 401);

  const reused = await post("reset-password", { token, password: "another99" }, newIp());
  assert.equal(reused.status, 400);
});

test("an expired reset link is refused", async () => {
  addUser("late@example.com");
  await post("forgot-password", { email: "late@example.com" }, newIp());
  const token = tokenFromEmail(sentEmails.at(-1));

  const user = users.find((item) => item.email === "late@example.com");
  user.resetPasswordExpires = new Date(Date.now() - 1000);

  const result = await post("reset-password", { token, password: "brandnew99" }, newIp());
  assert.equal(result.status, 400);
  assert.equal((await login("late@example.com", PASSWORD, newIp())).status, 200);
});

test("a weak new password is refused and the link stays usable", async () => {
  addUser("weaknew@example.com");
  await post("forgot-password", { email: "weaknew@example.com" }, newIp());
  const token = tokenFromEmail(sentEmails.at(-1));

  const weak = await post("reset-password", { token, password: "abcdefgh" }, newIp());
  assert.equal(weak.status, 400);
  assert.equal(weak.body.field, "password");

  const ok = await post("reset-password", { token, password: "strong123" }, newIp());
  assert.equal(ok.status, 200);
});

test("forgot-password is rate limited per IP", async () => {
  const ip = newIp();

  for (let i = 0; i < limits.RESET_REQUESTS_PER_IP; i++) {
    const result = await post("forgot-password", { email: `limit${i}@example.com` }, ip);
    assert.equal(result.status, 200);
  }

  const blocked = await post("forgot-password", { email: "limit-next@example.com" }, ip);
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.response.headers.get("retry-after")) > 0);
});

// --- Session cookie ---

test("login sets an httpOnly, SameSite=Lax cookie and no token in the body", async () => {
  addUser("cookie@example.com");
  const result = await login("cookie@example.com", PASSWORD, newIp());

  assert.equal(result.status, 200);
  assert.equal(result.body.token, undefined);

  const cookie = sessionCookie(result.response);
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /SameSite=Lax/i);
  assert.match(cookie, /Path=\//i);
  assert.match(cookie, /Max-Age=86400/i);
});

test("/me returns the user for a valid cookie and 401 without one", async () => {
  addUser("me@example.com");
  const loggedIn = await login("me@example.com", PASSWORD, newIp());

  const me = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Cookie: cookiePair(loggedIn.response) },
  });
  assert.equal(me.status, 200);
  const body = await me.json();
  assert.equal(body.user.email, "me@example.com");
  assert.equal(body.user.password, undefined);

  const anonymous = await fetch(`${baseUrl}/api/auth/me`);
  assert.equal(anonymous.status, 401);

  const forged = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Cookie: "token=not-a-real-token" },
  });
  assert.equal(forged.status, 401);
});

test("logout clears the session cookie", async () => {
  const result = await post("logout", {}, newIp());

  assert.equal(result.status, 200);
  const cookie = sessionCookie(result.response);
  assert.match(cookie, /^token=;/);
  assert.match(cookie, /Expires=Thu, 01 Jan 1970/);
  assert.match(cookie, /HttpOnly/i);
});

test("CSRF: requests that change data from another website are refused", async () => {
  addUser("csrf@example.com");

  const evil = await post("login", { email: "csrf@example.com", password: PASSWORD }, newIp(), {
    Origin: "https://evil.example",
  });
  assert.equal(evil.status, 403);
  assert.equal(sessionCookie(evil.response), undefined);

  const nullOrigin = await post("logout", {}, newIp(), { Origin: "null" });
  assert.equal(nullOrigin.status, 403);

  const frontend = await post("login", { email: "csrf@example.com", password: PASSWORD }, newIp(), {
    Origin: "http://localhost:5173",
  });
  assert.equal(frontend.status, 200);
});

test("CORS allows credentials only for the frontend origin", async () => {
  const preflight = (origin, path = "login") =>
    fetch(`${baseUrl}/api/auth/${path}`, {
      method: "OPTIONS",
      headers: {
        Origin: origin,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type",
      },
    });

  const allowed = await preflight("http://localhost:5173");
  assert.equal(allowed.headers.get("access-control-allow-origin"), "http://localhost:5173");
  assert.equal(allowed.headers.get("access-control-allow-credentials"), "true");

  // The forgot-password preflight names the origin, never "*"
  const forgot = await preflight("http://localhost:5173", "forgot-password");
  assert.equal(forgot.headers.get("access-control-allow-origin"), "http://localhost:5173");
  assert.equal(forgot.headers.get("access-control-allow-credentials"), "true");

  const other = await preflight("https://evil.example");
  assert.equal(other.headers.get("access-control-allow-origin"), null);
});
