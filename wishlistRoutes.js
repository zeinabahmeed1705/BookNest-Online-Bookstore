const express = require('express');
const Wishlist = require('../models/Wishlist');
const auth = require('../middleware/auth'); // your JWT middleware, sets req.user.id

const router = express.Router();

// GET /api/wishlist - the user's saved books
router.get('/', auth, async (req, res) => {
  try {
    const wishlist = await Wishlist.findOne({ user: req.user.id }).populate('books');
    res.json(wishlist ? wishlist.books : []);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

// POST /api/wishlist/:bookId - add a book (no duplicates)
router.post('/:bookId', auth, async (req, res) => {
  try {
    const wishlist = await Wishlist.findOneAndUpdate(
      { user: req.user.id },
      { $addToSet: { books: req.params.bookId } },
      { new: true, upsert: true }
    ).populate('books');
    res.status(201).json(wishlist.books);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

// DELETE /api/wishlist/:bookId - remove a book
router.delete('/:bookId', auth, async (req, res) => {
  try {
    const wishlist = await Wishlist.findOneAndUpdate(
      { user: req.user.id },
      { $pull: { books: req.params.bookId } },
      { new: true }
    ).populate('books');
    res.json(wishlist ? wishlist.books : []);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;
