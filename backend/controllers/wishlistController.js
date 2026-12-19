const Wishlist = require("../models/WishlistModel");
const Book = require("../models/BookModel");
const Cart = require("../models/CartModel");
const mongoose = require("mongoose");
const { inTransaction, RequestError } = require("../utils/transaction");

// Get the logged-in customer's wishlist
const getWishlist = async (req, res) => {
  try {
    const wishlist = await Wishlist.findOne({
      userId: req.user.id,
    }).populate("books");

    res.status(200).json(wishlist || { books: [] });
  } catch (error) {
    res.status(500).json({ message: "Failed to get wishlist." });
  }
};

// Add a book to the wishlist
const addToWishlist = async (req, res) => {
  try {
    const { bookId } = req.body;

    const book = await Book.findById(bookId);

    if (!book) {
      return res.status(404).json({ message: "Book not found." });
    }

    let wishlist = await Wishlist.findOne({
      userId: req.user.id,
    });

    if (!wishlist) {
      wishlist = new Wishlist({
        userId: req.user.id,
        books: [],
      });
    }

    if (wishlist.books.some((id) => id.toString() === bookId)) {
      return res.status(400).json({
        message: "Book is already in your wishlist.",
      });
    }

    wishlist.books.push(bookId);
    await wishlist.save();

    const updatedWishlist = await Wishlist.findById(wishlist._id)
      .populate("books");

    res.status(200).json({
      message: "Book added to wishlist successfully.",
      wishlist: updatedWishlist,
    });
  } catch (error) {
    res.status(500).json({ message: "Failed to add book to wishlist." });
  }
};

// Remove a book from the wishlist
const removeFromWishlist = async (req, res) => {
  try {
    const { bookId } = req.params;

    const wishlist = await Wishlist.findOne({
      userId: req.user.id,
    });

    if (!wishlist) {
      return res.status(404).json({ message: "Wishlist not found." });
    }

    wishlist.books = wishlist.books.filter(
      (id) => id.toString() !== bookId
    );

    await wishlist.save();

    const updatedWishlist = await Wishlist.findById(wishlist._id)
      .populate("books");

    res.status(200).json({
      message: "Book removed from wishlist.",
      wishlist: updatedWishlist,
    });
  } catch (error) {
    res.status(500).json({ message: "Failed to remove book from wishlist." });
  }
};

// Move a book from the wishlist to the cart (one copy), in one
// transaction, only if there is stock for it
const moveToCart = async (req, res) => {
  try {
    const { bookId } = req.params;

    if (!mongoose.isValidObjectId(bookId)) {
      return res.status(400).json({ message: "Invalid book ID." });
    }

    const result = await inTransaction(async (session) => {
      const wishlist = await Wishlist.findOne({ userId: req.user.id })
        .session(session);

      if (!wishlist || !wishlist.books.some((id) => id.toString() === bookId)) {
        throw new RequestError(404, "Book is not in your wishlist.");
      }

      const book = await Book.findById(bookId).session(session);
      if (!book) {
        throw new RequestError(404, "Book not found.");
      }

      let cart = await Cart.findOne({ user: req.user.id }).session(session);
      if (!cart) cart = new Cart({ user: req.user.id, items: [] });

      const existingItem = cart.items.find(
        (item) => item.book.toString() === bookId
      );
      const newQuantity = (existingItem ? existingItem.quantity : 0) + 1;

      if (newQuantity > book.stock) {
        throw new RequestError(
          400,
          book.stock < 1
            ? `${book.title} is out of stock.`
            : "Not enough stock available."
        );
      }

      if (existingItem) {
        existingItem.quantity = newQuantity;
      } else {
        cart.items.push({ book: bookId, quantity: 1 });
      }
      await cart.save({ session });

      wishlist.books = wishlist.books.filter((id) => id.toString() !== bookId);
      await wishlist.save({ session });

      return { cart, wishlist };
    });

    await result.cart.populate("items.book");
    await result.wishlist.populate("books");

    res.status(200).json({
      message: "Book moved to your cart.",
      cart: result.cart,
      wishlist: result.wishlist,
    });
  } catch (error) {
    if (error instanceof RequestError) {
      return res.status(error.status).json({ message: error.message });
    }

    console.error("Move to cart error:", error);
    res.status(500).json({ message: "Failed to move book to cart." });
  }
};

module.exports = {
  getWishlist,
  moveToCart,
  addToWishlist,
  removeFromWishlist,
};