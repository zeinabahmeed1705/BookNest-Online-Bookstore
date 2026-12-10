import { useEffect, useState } from 'react';

const API = 'http://localhost:5000/api/wishlist'; // change the port to match your backend

export default function Wishlist() {
  const [items, setItems] = useState([]);
  const [error, setError] = useState('');
  const token = localStorage.getItem('token');
  const headers = { Authorization: `Bearer ${token}` };

  useEffect(() => {
    fetch(API, { headers })
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then(setItems)
      .catch(() => setError('Could not load your wishlist'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const removeBook = async (bookId) => {
    try {
      const res = await fetch(`${API}/${bookId}`, { method: 'DELETE', headers });
      if (res.ok) setItems((prev) => prev.filter((b) => b._id !== bookId));
    } catch {
      setError('Could not remove the book');
    }
  };

  return (
    <div>
      <h2>My Wishlist</h2>
      {error && <p>{error}</p>}
      {items.length === 0 && !error && <p>Your wishlist is empty.</p>}
      <ul>
        {items.map((book) => (
          <li key={book._id}>
            {book.title} by {book.author}{' '}
            <button onClick={() => removeBook(book._id)}>Remove</button>
          </li>
        ))}
      </ul>
    </div>
  );
}

// Use this on your book page/card for the "Add to Wishlist" button:
//
// const addToWishlist = async (bookId) => {
//   await fetch(`http://localhost:5000/api/wishlist/${bookId}`, {
//     method: 'POST',
//     headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
//   });
// };
