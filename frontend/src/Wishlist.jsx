
import React, { useEffect, useState } from "react";
import useAutoHide from "./useAutoHide";

const API_URL = "http://localhost:3000/api/wishlist";

function Wishlist({ isLoggedIn, onBack, onCartChanged }) {
  const [books, setBooks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [movingId, setMovingId] = useState(null);

  // Messages disappear after about 4 seconds
  useAutoHide(message, () => setMessage(""));

  const fetchWishlist = async () => {
    try {
      // The session cookie identifies the user
      const response = await fetch(API_URL, {
        credentials: "include",
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Could not load wishlist.");
      }

      setBooks(data.books || []);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  };

  // Move one copy to the cart and take it off the wishlist
  // (the server refuses if there isn't enough stock)
  const moveToCart = async (bookId) => {
    setMessage("");
    setMovingId(bookId);

    try {
      const response = await fetch(`${API_URL}/${bookId}/move-to-cart`, {
        method: "POST",
        credentials: "include",
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Could not move book to cart.");
      }

      setBooks(data.wishlist?.books || []);
      setMessage("Book moved to your cart.");

      // Refresh the cart count in the nav
      if (onCartChanged) {
        await onCartChanged();
      }
    } catch (error) {
      setMessage(error.message);
    } finally {
      setMovingId(null);
    }
  };

  const removeBook = async (bookId) => {
    setMessage("");

    try {
      const response = await fetch(`${API_URL}/${bookId}`, {
        method: "DELETE",
        credentials: "include",
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Could not remove book.");
      }

      setBooks(data.wishlist.books || []);
      setMessage("Book removed from wishlist.");
    } catch (error) {
      setMessage(error.message);
    }
  };

  useEffect(() => {
    fetchWishlist();
  }, [isLoggedIn]);

  if (loading) {
    return <p>Loading wishlist...</p>;
  }

  return (
    <section style={{ padding: "30px" }}>
      <h2>My Wishlist ❤️</h2>

      {message && <p role="status">{message}</p>}

      {books.length === 0 ? (
        <p>Your wishlist is empty. Add some books you love!</p>
      ) : (
        books.map((book) => (
          <div
            key={book._id}
            style={{
              border: "1px solid #ddd",
              padding: "15px",
              marginBottom: "12px",
              borderRadius: "8px",
            }}
          >
            <h3>{book.title}</h3>
            <p>Author: {book.author}</p>
            <p>Price: {book.price} EGP</p>

            {book.stock < 1 && (
              <p>
                <strong>Out of stock</strong>
              </p>
            )}

            <button
              onClick={() => moveToCart(book._id)}
              disabled={book.stock < 1 || movingId === book._id}
            >
              {movingId === book._id ? "Moving…" : "Move to Cart"}
            </button>

            <button onClick={() => removeBook(book._id)}>
              Remove from Wishlist
            </button>
          </div>
        ))
      )}

      <button onClick={onBack}>
        Back to Books
      </button>
    </section>
  );
}

export default Wishlist;
