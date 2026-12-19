
const Order = require("../models/OrderModel");
const Book = require("../models/BookModel");
const User = require("../models/UserModel");
const mongoose = require("mongoose");

const Cart = require("../models/CartModel");
const Counter = require("../models/CounterModel");
const {
  inTransaction,
  RequestError: OrderError,
} = require("../utils/transaction");

// Order numbers start after this, so the first order is 1001
const ORDER_NUMBER_START = 1000;

// Place an order from the customer's cart. In one transaction:
// check and reduce each book's stock, create the order, empty the cart.
// The cart on the server is the source of truth, not the request body.
const createOrder = async (req, res) => {
  try {
    const order = await inTransaction(async (session) => {
      const cart = await Cart.findOne({ user: req.user.id }).session(session);

      if (!cart || cart.items.length === 0) {
        throw new OrderError(400, "Your cart is empty");
      }

      // Combine repeated books, just in case
      const quantities = new Map();
      for (const item of cart.items) {
        const bookId = String(item.book);
        quantities.set(bookId, (quantities.get(bookId) || 0) + item.quantity);
      }

      let totalPrice = 0;
      const orderItems = [];

      for (const [bookId, quantity] of quantities) {
        // Reduce stock only if there is enough (checked and changed in one step)
        const book = await Book.findOneAndUpdate(
          { _id: bookId, stock: { $gte: quantity } },
          { $inc: { stock: -quantity } },
          { returnDocument: "after", session }
        );

        if (!book) {
          const existing = await Book.findById(bookId)
            .select("title")
            .session(session);

          throw new OrderError(
            400,
            existing
              ? `Not enough stock for ${existing.title}`
              : "A book in your cart is no longer available. Please remove it and try again."
          );
        }

        orderItems.push({
          book: book._id,
          quantity,
          price: book.price,
        });

        totalPrice += book.price * quantity;
      }

      const counter = await Counter.findOneAndUpdate(
        { _id: "orderNumber" },
        { $inc: { seq: 1 } },
        { upsert: true, returnDocument: "after", session }
      );

      const [created] = await Order.create(
        [
          {
            user: req.user.id,
            orderNumber: ORDER_NUMBER_START + counter.seq,
            items: orderItems,
            totalPrice,
          },
        ],
        { session }
      );

      cart.items = [];
      await cart.save({ session });

      return created;
    });

    res.status(201).json(order);
  } catch (error) {
    if (error instanceof OrderError) {
      return res.status(error.status).json({ message: error.message });
    }

    console.error("Create order error:", error);
    res.status(500).json({
      message: "Failed to create order",
    });
  }
};

// Cancel one of the customer's pending orders and put the stock back,
// in one transaction
const cancelOrder = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        message: "Invalid order ID",
      });
    }

    const order = await inTransaction(async (session) => {
      // Only a pending order can change to cancelled (checked and changed
      // in one step, so it can't be cancelled twice)
      const cancelled = await Order.findOneAndUpdate(
        { _id: req.params.id, user: req.user.id, status: "pending" },
        { status: "cancelled" },
        { returnDocument: "after", session }
      );

      if (!cancelled) {
        const exists = await Order.exists({
          _id: req.params.id,
          user: req.user.id,
        }).session(session);

        throw exists
          ? new OrderError(400, "Only pending orders can be cancelled")
          : new OrderError(404, "Order not found");
      }

      for (const item of cancelled.items) {
        // A book deleted since the order simply isn't restocked
        await Book.updateOne(
          { _id: item.book },
          { $inc: { stock: item.quantity } },
          { session }
        );
      }

      return cancelled;
    });

    await order.populate("items.book", "title author image");
    res.status(200).json(order);
  } catch (error) {
    if (error instanceof OrderError) {
      return res.status(error.status).json({ message: error.message });
    }

    console.error("Cancel order error:", error);
    res.status(500).json({
      message: "Failed to cancel order",
    });
  }
};

// Get customer's orders
const getOrders = async (req, res) => {
  try {
    const orders = await Order.find({
      user: req.user.id,
    })
      .populate("items.book", "title author image")
      .sort({ createdAt: -1 });

    res.status(200).json(orders);
  } catch (error) {
    res.status(500).json({
      message: "Failed to retrieve orders",
    });
  }
};

// Get details of a single order
const getOrderById = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        message: "Invalid order ID",
      });
    }

    const order = await Order.findOne({
      _id: req.params.id,
      user: req.user.id,
    }).populate("items.book", "title author image");

    if (!order) {
      return res.status(404).json({
        message: "Order not found",
      });
    }

    res.status(200).json(order);
  } catch (error) {
    res.status(500).json({
      message: "Failed to retrieve order",
    });
  }
};

// Update order status (admin only)
const updateOrderStatus = async (req, res) => {
  try {
    const user = await User.findById(req.user.id);

    if (!user || user.role !== "admin") {
      return res.status(403).json({
        message: "Admin access required",
      });
    }

    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        message: "Invalid order ID",
      });
    }

    const { status } = req.body;

    const validStatuses = [
      "pending",
      "processing",
      "shipped",
      "delivered",
    ];

    if (!validStatuses.includes(status)) {
      return res.status(400).json({
        message: "Invalid order status",
      });
    }

    // A cancelled order's stock has been put back, so it stays cancelled
    const order = await Order.findOneAndUpdate(
      { _id: req.params.id, status: { $ne: "cancelled" } },
      { status },
      { new: true, runValidators: true }
    );

    if (!order) {
      const exists = await Order.exists({ _id: req.params.id });
      return res.status(exists ? 400 : 404).json({
        message: exists
          ? "Cancelled orders can't be changed"
          : "Order not found",
      });
    }

    res.status(200).json(order);
  } catch (error) {
    res.status(500).json({
      message: "Failed to update order status",
    });
  }
};

module.exports = {
  createOrder,
  cancelOrder,
  getOrders,
  getOrderById,
  updateOrderStatus,
};
