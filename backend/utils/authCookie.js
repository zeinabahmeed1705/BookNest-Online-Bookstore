// The login session lives in an httpOnly cookie, so page scripts
// (including any injected ones) can't read the token.

const AUTH_COOKIE_NAME = "token";
const ONE_DAY_MS = 24 * 60 * 60 * 1000; // matches the JWT's expiresIn

// Frontend origins allowed to call the API with the cookie.
// FRONTEND_URL can list several, separated by commas.
const getAllowedOrigins = () =>
  (process.env.FRONTEND_URL || "http://localhost:5173")
    .split(",")
    .map((origin) => origin.trim().replace(/\/$/, ""))
    .filter(Boolean);

const cookieOptions = () => ({
  httpOnly: true, // not readable from JavaScript
  // HTTPS only in production; plain http://localhost needs false
  secure: process.env.NODE_ENV === "production",
  // Not sent on cross-site requests, except top-level link navigation
  sameSite: "lax",
  path: "/",
});

const setAuthCookie = (res, token) => {
  res.cookie(AUTH_COOKIE_NAME, token, {
    ...cookieOptions(),
    maxAge: ONE_DAY_MS,
  });
};

const clearAuthCookie = (res) => {
  res.clearCookie(AUTH_COOKIE_NAME, cookieOptions());
};

module.exports = {
  AUTH_COOKIE_NAME,
  getAllowedOrigins,
  setAuthCookie,
  clearAuthCookie,
};
