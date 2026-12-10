
import React, { useEffect, useState } from "react";

const API_URL = "http://localhost:3000/api/wishlist";

function Wishlist({ token, onBack }) {
  const [books, setBooks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  const fetchWishlist = async () => {
    try {
      const response = await fetch(API_URL, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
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

  const removeBook = async (bookId) => {
    try {
      const response = await fetch(`${API_URL}/${bookId}`, {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${token}`,
        },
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
  }, [token]);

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
