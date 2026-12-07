
const Order = require("../models/OrderModel");
const Book = require("../models/BookModel");
const User = require("../models/UserModel");
const mongoose = require("mongoose");

// Create a new order
const createOrder = async (req, res) => {
  try {
    const { items } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        message: "Order must contain at least one book",
      });
    }

    let totalPrice = 0;
    const orderItems = [];
    const quantities = new Map();

    for (const item of items) {
      if (
        !item ||
        !mongoose.isValidObjectId(item.book) ||
        !Number.isInteger(item.quantity) ||
        item.quantity < 1
      ) {
        return res.status(400).json({
          message: "Invalid book or quantity",
        });
      }

      const bookId = String(item.book);
      quantities.set(
        bookId,
        (quantities.get(bookId) || 0) + item.quantity
      );
    }

    for (const [bookId, quantity] of quantities) {
      const book = await Book.findById(bookId);

      if (!book) {
        return res.status(404).json({
          message: "Book not found",
        });
      }

      if (book.stock < quantity) {
        return res.status(400).json({
          message: `Not enough stock for ${book.title}`,
        });
      }

      orderItems.push({
        book: book._id,
        quantity: quantity,
        price: book.price,
      });

      totalPrice += book.price * quantity;
    }

    const order = await Order.create({
      user: req.user.id,
      items: orderItems,
      totalPrice: totalPrice,
    });

    res.status(201).json(order);
  } catch (error) {
    res.status(500).json({
      message: "Failed to create order",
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

    const order = await Order.findByIdAndUpdate(
      req.params.id,
      { status },
      { new: true, runValidators: true }
    );

    if (!order) {
      return res.status(404).json({
        message: "Order not found",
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
  getOrders,
  getOrderById,
  updateOrderStatus,
};
