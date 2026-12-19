
const express = require("express");
const router = express.Router();
const protect = require("../middleware/authMiddleware");

const {
  createOrder,
  cancelOrder,
  getOrders,
  getOrderById,
  updateOrderStatus,
} = require("../controllers/orderController");

router.use(protect);

router.post("/", createOrder);
router.get("/", getOrders);
router.get("/:id", getOrderById);
router.put("/:id", updateOrderStatus);
router.post("/:id/cancel", cancelOrder);

module.exports = router;
