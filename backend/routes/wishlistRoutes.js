const express = require("express");
const router = express.Router();

const protect = require("../middleware/authMiddleware");

const {
  getWishlist,
  addToWishlist,
  removeFromWishlist,
  moveToCart,
} = require("../controllers/wishlistController");

// All wishlist routes require login
router.use(protect);

router.get("/", getWishlist);
router.post("/", addToWishlist);
router.delete("/:bookId", removeFromWishlist);
router.post("/:bookId/move-to-cart", moveToCart);

module.exports = router;