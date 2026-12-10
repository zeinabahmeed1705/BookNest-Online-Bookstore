const Wishlist = require("../models/WishlistModel");
const Book = require("../models/BookModel");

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

module.exports = {
  getWishlist,
  addToWishlist,
  removeFromWishlist,
};