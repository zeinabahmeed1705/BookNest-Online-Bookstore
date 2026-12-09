const mongoose = require('mongoose');
const Review = require('../models/ReviewModel');
const Book = require('../models/BookModel');
const User = require('../models/UserModel');

const validId = id => mongoose.isObjectIdOrHexString(id);
const validateReview = (rating, comment) => {
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return 'Rating must be a whole number between 1 and 5.';
  }
  if (typeof comment !== 'string' || !comment.trim() || comment.trim().length > 2000) {
    return 'Please enter a comment of 1 to 2000 characters.';
  }
  return null;
};
const handleError = (res, error) => {
  if (error.code === 11000) return res.status(409).json({ message: 'You already reviewed this book.' });
  if (['ValidationError', 'CastError'].includes(error.name)) {
    return res.status(400).json({ message: 'Invalid review data.' });
  }
  console.error('Review error:', error);
  return res.status(500).json({ message: 'Could not complete the review request.' });
};

const createReview = async (req, res) => {
  try {
    const { bookId, rating, comment } = req.body || {};
    if (!validId(bookId)) return res.status(400).json({ message: 'Invalid book ID.' });
    const error = validateReview(rating, comment);
    if (error) return res.status(400).json({ message: error });
    const user = await User.findById(req.user.id).select('role');
    if (!user || user.role !== 'customer') return res.status(403).json({ message: 'Only customers can write reviews.' });
    if (!await Book.exists({ _id: bookId })) return res.status(404).json({ message: 'Book not found.' });
    if (await Review.exists({ bookId, userId: req.user.id })) {
      return res.status(409).json({ message: 'You already reviewed this book.' });
    }
    const review = await Review.create({ bookId, userId: req.user.id, rating, comment: comment.trim() });
    await review.populate('userId', 'name');
    return res.status(201).json({ message: 'Review submitted.', review });
  } catch (error) { return handleError(res, error); }
};

const getReviews = async (req, res) => {
  try {
    const { bookId } = req.params;
    if (!validId(bookId)) return res.status(400).json({ message: 'Invalid book ID.' });
    if (!await Book.exists({ _id: bookId })) return res.status(404).json({ message: 'Book not found.' });
    const reviews = await Review.find({ bookId }).populate('userId', 'name').sort({ createdAt: -1 });
    const averageRating = reviews.length ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length : 0;
    return res.json({ reviews, count: reviews.length, averageRating });
  } catch (error) { return handleError(res, error); }
};

const getReviewById = async (req, res) => {
  try {
    if (!validId(req.params.id)) return res.status(400).json({ message: 'Invalid review ID.' });
    const review = await Review.findById(req.params.id).populate('userId', 'name');
    if (!review) return res.status(404).json({ message: 'Review not found.' });
    return res.json({ review });
  } catch (error) { return handleError(res, error); }
};

const updateReview = async (req, res) => {
  try {
    if (!validId(req.params.id)) return res.status(400).json({ message: 'Invalid review ID.' });
    const review = await Review.findById(req.params.id);
    if (!review) return res.status(404).json({ message: 'Review not found.' });
    if (String(review.userId) !== String(req.user.id)) {
      return res.status(403).json({ message: 'You can only edit your own review.' });
    }
    const { rating = review.rating, comment = review.comment } = req.body || {};
    const error = validateReview(rating, comment);
    if (error) return res.status(400).json({ message: error });
    review.rating = rating;
    review.comment = comment.trim();
    await review.save();
    await review.populate('userId', 'name');
    return res.json({ message: 'Review updated.', review });
  } catch (error) { return handleError(res, error); }
};

const deleteReview = async (req, res) => {
  try {
    if (!validId(req.params.id)) return res.status(400).json({ message: 'Invalid review ID.' });
    const review = await Review.findById(req.params.id);
    if (!review) return res.status(404).json({ message: 'Review not found.' });
    if (String(review.userId) !== String(req.user.id)) {
      return res.status(403).json({ message: 'You can only delete your own review.' });
    }
    await review.deleteOne();
    return res.json({ message: 'Review deleted.' });
  } catch (error) { return handleError(res, error); }
};

module.exports = { createReview, getReviews, getReviewById, updateReview, deleteReview };
