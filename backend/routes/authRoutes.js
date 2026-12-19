
const express = require("express");
const router = express.Router();
const { rateLimit } = require("express-rate-limit");

const {
  register,
  login,
} = require("../controllers/authController");

// Registration route
router.post("/register", register);

// Limit repeated login attempts
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // Maximum 5 attempts
  message: {
    message: "Too many login attempts. Please try again after 15 minutes.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Login route with rate limiting
router.post("/login", loginLimiter, login);

module.exports = router;
