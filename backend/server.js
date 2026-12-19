const wishlistRoutes = require("./routes/wishlistRoutes");
const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
require("dotenv").config();

const connectDB = require("./db");
const { getAllowedOrigins } = require("./utils/authCookie");

const authRoutes = require("./routes/authRoutes");
const bookRoutes = require("./routes/bookRoutes");
const cartRoutes = require("./routes/cartRoutes");
const reviewRoutes = require("./routes/reviewRoutes");
const orderRoutes = require("./routes/orderRoutes");

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
const allowedOrigins = getAllowedOrigins();

// Only the frontend may call the API with the session cookie.
// It can also read the rate-limit headers.
app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
    exposedHeaders: ["Retry-After", "RateLimit", "RateLimit-Policy"],
  })
);

// CSRF protection: browsers send the session cookie automatically, so
// refuse any request that changes data and comes from another website.
// Browsers always send Origin on these requests; tools like curl don't.
app.use((req, res, next) => {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    return next();
  }

  const origin = req.get("Origin");
  if (origin && !allowedOrigins.includes(origin)) {
    return res.status(403).json({
      message: "This request was blocked for security reasons.",
    });
  }

  return next();
});

app.use(express.json());
app.use(cookieParser());

// Routes
app.use("/api/auth", authRoutes);
app.use("/api/books", bookRoutes);
app.use("/api/cart", cartRoutes);
app.use("/api/reviews", reviewRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/wishlist", wishlistRoutes);
// Health check
app.get("/api/health", (req, res) => {
  res.status(200).json({ status: "ok" });
});

// Global error handler (must stay after all routes).
// Logs the real error on the server; never sends raw error text to the client.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  // Bad requests caught by Express itself (e.g. malformed JSON, body too large)
  const status = Number(err.status || err.statusCode);
  if (status >= 400 && status < 500) {
    return res.status(status).json({
      message: "Invalid request. Please check your input and try again.",
    });
  }

  console.error("Unhandled error:", err);

  return res.status(500).json({
    message: "Something went wrong. Please try again.",
  });
});

// Connect to database and start server (skipped when tests import the app)
if (require.main === module) {
  if (!process.env.JWT_SECRET) {
    console.error("JWT_SECRET is not set. Add it to backend/.env (see .env.example).");
    process.exit(1);
  }

  connectDB().then(() => {
    app.listen(PORT, () => {
      console.log(`BookNest backend running on port ${PORT}`);
    });
  });
}

module.exports = app;
