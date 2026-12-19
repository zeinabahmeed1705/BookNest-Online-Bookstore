
const User = require("../models/UserModel");

const adminOnly = async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id).select("role");

    if (!user || user.role !== "admin") {
      return res.status(403).json({
        message: "Access denied. Admins only.",
      });
    }

    next();
  } catch (error) {
    console.error("Admin authorization error:", error);

    return res.status(500).json({
      message: "Server error while checking admin access.",
    });
  }
};

module.exports = adminOnly;
