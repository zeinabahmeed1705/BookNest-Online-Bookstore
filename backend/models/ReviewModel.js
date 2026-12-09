const mongoose = require('mongoose');

const reviewSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  bookId: { type: mongoose.Schema.Types.ObjectId, ref: 'Book', required: true },
  rating: { type: Number, required: true, min: 1, max: 5,
    validate: { validator: Number.isInteger, message: 'Rating must be a whole number.' } },
  comment: { type: String, required: true, trim: true, maxlength: 2000 }
}, { timestamps: true });

reviewSchema.index({ bookId: 1, userId: 1 }, { unique: true });
module.exports = mongoose.model('Review', reviewSchema);
