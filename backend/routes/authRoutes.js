
const express = require("express");
const router = express.Router();
const { rateLimit, ipKeyGenerator } = require("express-rate-limit");

const protect = require("../middleware/authMiddleware");

const {
  register,
  login,
  logout,
  getCurrentUser,
  forgotPassword,
  resetPassword,
} = require("../controllers/authController");

const FIFTEEN_MINUTES = 15 * 60 * 1000;
const ONE_HOUR = 60 * 60 * 1000;

// Limits (exported so tests can check them).
// With NODE_ENV=development the login limits are 10x looser, so testing
// doesn't keep locking you out.
const LOGIN_LIMIT_FACTOR = process.env.NODE_ENV === "development" ? 10 : 1;
const LOGIN_FAILURES_PER_ACCOUNT = 5 * LOGIN_LIMIT_FACTOR; // per email + IP, per 15 minutes
const LOGIN_FAILURES_PER_IP = 50 * LOGIN_LIMIT_FACTOR; // per IP across all emails, per 15 minutes
const REGISTRATIONS_PER_IP = 10; // per IP, per hour
const RESET_REQUESTS_PER_IP = 5; // forgot-password emails, per IP, per hour
const RESET_ATTEMPTS_PER_IP = 10; // reset-password tries, per IP, per 15 minutes

// Client IP, grouping IPv6 addresses by subnet so they can't dodge limits
const ipKey = (req) => ipKeyGenerator(req.ip || "");

// Same email normalisation as the auth controller
const emailKey = (req) => {
  const email = req.body?.email;
  return typeof email === "string" ? email.trim().toLowerCase() : "";
};

const loginAccountKey = (req) => `${ipKey(req)}|${emailKey(req)}`;

// Only wrong-password responses (401) count towards login limits,
// so typos in the form (400) and server errors (500) don't lock anyone out.
const isNotWrongPassword = (req, res) => res.statusCode !== 401;

// 429 response that also tells the client how long to wait.
// The rate limiter sets the Retry-After header itself.
const tooManyRequests = (message) => (req, res, next, options) => {
  const resetTime = req.rateLimit?.resetTime;
  const retryAfter = resetTime
    ? Math.max(1, Math.ceil((resetTime.getTime() - Date.now()) / 1000))
    : Math.ceil(options.windowMs / 1000);

  res.status(options.statusCode).json({ message, retryAfter });
};

// Backstop against password spraying: many failures from one IP,
// whichever emails they target. Loose enough for a shared network.
const loginIpLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: LOGIN_FAILURES_PER_IP,
  keyGenerator: ipKey,
  skipSuccessfulRequests: true,
  requestWasSuccessful: isNotWrongPassword,
  handler: tooManyRequests(
    "Too many login attempts from this network. Please try again later."
  ),
  standardHeaders: true,
  legacyHeaders: false,
});

// Failed logins for one email from one IP. Keying on both means an
// attacker elsewhere can't lock out the real user, and people on a
// shared network don't block each other.
const loginAccountLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: LOGIN_FAILURES_PER_ACCOUNT,
  keyGenerator: loginAccountKey,
  skipSuccessfulRequests: true,
  requestWasSuccessful: isNotWrongPassword,
  handler: tooManyRequests(
    "Too many failed login attempts. Please try again later."
  ),
  standardHeaders: true,
  legacyHeaders: false,
});

// A successful login clears the failure count for that email + IP
const resetLoginFailuresOnSuccess = (req, res, next) => {
  res.on("finish", () => {
    if (res.statusCode === 200) {
      Promise.resolve(
        loginAccountLimiter.resetKey(loginAccountKey(req))
      ).catch((error) => {
        console.error("Could not reset login limit:", error);
      });
    }
  });

  next();
};

// Limit account creation per IP (counts every attempt)
const registerLimiter = rateLimit({
  windowMs: ONE_HOUR,
  limit: REGISTRATIONS_PER_IP,
  keyGenerator: ipKey,
  handler: tooManyRequests(
    "Too many sign-up attempts. Please try again later."
  ),
  standardHeaders: true,
  legacyHeaders: false,
});

// Registration route with rate limiting
router.post("/register", registerLimiter, register);

// Login route with rate limiting
router.post(
  "/login",
  loginIpLimiter,
  loginAccountLimiter,
  resetLoginFailuresOnSuccess,
  login
);

// Limit reset emails per IP, so the endpoint can't be used to flood
// someone's inbox
const forgotPasswordLimiter = rateLimit({
  windowMs: ONE_HOUR,
  limit: RESET_REQUESTS_PER_IP,
  keyGenerator: ipKey,
  handler: tooManyRequests(
    "Too many password reset requests. Please try again later."
  ),
  standardHeaders: true,
  legacyHeaders: false,
});

// Limit attempts to use reset links per IP
const resetPasswordLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: RESET_ATTEMPTS_PER_IP,
  keyGenerator: ipKey,
  handler: tooManyRequests(
    "Too many attempts. Please try again later."
  ),
  standardHeaders: true,
  legacyHeaders: false,
});

// Session routes
router.get("/me", protect, getCurrentUser);
router.post("/logout", logout);

// Password reset routes
router.post("/forgot-password", forgotPasswordLimiter, forgotPassword);
router.post("/reset-password", resetPasswordLimiter, resetPassword);

module.exports = router;
module.exports.limits = {
  LOGIN_FAILURES_PER_ACCOUNT,
  LOGIN_FAILURES_PER_IP,
  REGISTRATIONS_PER_IP,
  RESET_REQUESTS_PER_IP,
  RESET_ATTEMPTS_PER_IP,
};
