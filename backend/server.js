const wishlistRoutes = require("./routes/wishlistRoutes");
const express = require("express");
const cors = require("cors");
require("dotenv").config();

const connectDB = require("./db");

const authRoutes = require("./routes/authRoutes");
const bookRoutes = require("./routes/bookRoutes");
const cartRoutes = require("./routes/cartRoutes");
const reviewRoutes = require("./routes/reviewRoutes");
const orderRoutes = require("./routes/orderRoutes");

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());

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

// Connect to database and start server
connectDB().then(() => {
  app.listen(PORT, () => {
    console.log(`BookNest backend running on port ${PORT}`);
  });
});
