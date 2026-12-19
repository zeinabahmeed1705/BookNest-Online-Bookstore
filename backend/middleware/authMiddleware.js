const jwt = require("jsonwebtoken");
const User = require("../models/UserModel");// ← change this path if your User model is elsewhere
const { AUTH_COOKIE_NAME } = require("../utils/authCookie");

// The browser sends the session in an httpOnly cookie. A Bearer header
// is still accepted for API tools such as curl (it can't be forged by
// another website, so it needs no CSRF protection).
const getToken = (req) => {
  const cookieToken = req.cookies?.[AUTH_COOKIE_NAME];
  if (cookieToken) return cookieToken;

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    return authHeader.split(" ")[1];
  }

  return null;
};

const protect = (req, res, next) => {
  const token = getToken(req);

  if (!token) {
    return res.status(401).json({ message: "Not authorized. Please log in." });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = { id: decoded.userId };
    next();
  } catch (error) {
    return res.status(401).json({ message: "Invalid or expired token." });
  }
};

// NEW: only lets admins through. Use it AFTER protect.
const adminOnly = async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id).select("role");
    if (!user) {
      return res.status(401).json({ message: "Not authorized. Please log in." });
    }
    if (user.role !== "admin") {
      return res.status(403).json({ message: "Admins only." });
    }
    next();
  } catch (error) {
    return res.status(500).json({ message: "Something went wrong. Please try again." });
  }
};

module.exports = protect;               // your existing imports keep working
module.exports.protect = protect;
module.exports.adminOnly = adminOnly;