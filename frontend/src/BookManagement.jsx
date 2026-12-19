
import { useEffect, useState } from "react";

const API_URL = "http://localhost:3000/api/books";

function BookManagement({ isAdmin = false, isLoggedIn = false }) {
  const emptyForm = {
    title: "",
    author: "",
    description: "",
    category: "",
    price: "",
    stock: "",
    image: "",
  };

  const [books, setBooks] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  // Get all books from the backend
  const fetchBooks = async () => {
    try {
      setLoading(true);
      setError("");

      const response = await fetch(API_URL);
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Failed to load books.");
      }

      setBooks(data.books || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBooks();
  }, []);

  // Handle form input changes
  const handleChange = (e) => {
    setForm({
      ...form,
      [e.target.name]: e.target.value,
    });
  };

  // Add or update a book
  const handleSubmit = async (e) => {
    e.preventDefault();

    setError("");
    setMessage("");

    if (editingId && !isAdmin) {
      setError("Only admins can edit books.");
      return;
    }

    try {
      const bookData = {
        ...form,
        title: form.title.trim(),
        author: form.author.trim(),
        description: form.description.trim(),
        category: form.category.trim(),
        price: Number(form.price),
        stock: Number(form.stock),
      };

      if (
        !bookData.title ||
        !bookData.author ||
        !bookData.description ||
        !bookData.category
      ) {
        setError("Please fill in all required fields.");
        return;
      }

      if (bookData.price < 0 || bookData.stock < 0) {
        setError("Price and stock cannot be negative.");
        return;
      }

      const url = editingId
        ? `${API_URL}/${editingId}`
        : API_URL;

      const method = editingId ? "PUT" : "POST";

      const headers = {
        "Content-Type": "application/json",
      };

      // The session cookie identifies the admin
      const response = await fetch(url, {
        method,
        credentials: "include",
        headers,
        body: JSON.stringify(bookData),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Something went wrong.");
      }

      setMessage(
        editingId
          ? "Book updated successfully!"
          : "Book added successfully!"
      );

      setForm(emptyForm);
      setEditingId(null);

      await fetchBooks();
    } catch (err) {
      setError(err.message);
    }
  };

  // Load book details into the form
  const handleEdit = (book) => {
    if (!isAdmin) {
      return;
    }

    setForm({
      title: book.title,
      author: book.author,
      description: book.description,
      category: book.category,
      price: book.price,
      stock: book.stock,
      image: book.image || "",
    });

    setEditingId(book._id);
    setMessage("");
    setError("");
  };

  // Delete a book
  const handleDelete = async (id) => {
    if (!isAdmin || !isLoggedIn) {
      setError("Only logged-in admins can delete books.");
      return;
    }

    if (!window.confirm("Are you sure you want to delete this book?")) {
      return;
    }

    try {
      const response = await fetch(`${API_URL}/${id}`, {
        method: "DELETE",
        credentials: "include",
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Failed to delete book.");
      }

      setMessage("Book deleted successfully!");

      await fetchBooks();
    } catch (err) {
      setError(err.message);
    }
  };

  // Cancel editing
  const handleCancel = () => {
    setForm(emptyForm);
    setEditingId(null);
    setError("");
    setMessage("");
  };

  return (
    <div className="book-management">
      <h1>{isAdmin ? "Book Management" : "Add a Book"}</h1>

      <p>
        {isAdmin
          ? "Manage the books available in BookNest."
          : "Add a new book to the BookNest catalog."}
      </p>

      {message && (
        <p className="success-message" role="status">
          {message}
        </p>
      )}

      {error && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}

      {/* Add or Edit Book Form */}
      <section className="book-form-section">
        <h2>
          {editingId ? "Edit Book" : "Add New Book"}
        </h2>

        <form onSubmit={handleSubmit}>
          <input
            name="title"
            placeholder="Book Title"
            value={form.title}
            onChange={handleChange}
            required
          />

          <input
            name="author"
            placeholder="Author"
            value={form.author}
            onChange={handleChange}
            required
          />

          <input
            name="category"
            placeholder="Category"
            value={form.category}
            onChange={handleChange}
            required
          />

          <input
            name="price"
            type="number"
            placeholder="Price"
            min="0"
            step="0.01"
            value={form.price}
            onChange={handleChange}
            required
          />

          <input
            name="stock"
            type="number"
            placeholder="Stock quantity"
            min="0"
            step="1"
            value={form.stock}
            onChange={handleChange}
            required
          />

          <input
            name="image"
            placeholder="Image URL (optional)"
            value={form.image}
            onChange={handleChange}
          />

          <textarea
            name="description"
            placeholder="Book Description"
            value={form.description}
            onChange={handleChange}
            required
          />

          <button type="submit">
            {editingId ? "Update Book" : "Add Book"}
          </button>

          {editingId && (
            <button type="button" onClick={handleCancel}>
              Cancel
            </button>
          )}
        </form>
      </section>

      {/* Available Books */}
      <section className="books-list">
        <h2>Available Books ({books.length})</h2>

        {loading ? (
          <p>Loading books...</p>
        ) : books.length === 0 ? (
          <p>No books available yet.</p>
        ) : (
          books.map((book) => (
            <div className="book-card" key={book._id}>
              <h3>{book.title}</h3>

              <p>Author: {book.author}</p>
              <p>Category: {book.category}</p>
              <p>Price: {book.price} EGP</p>
              <p>Stock: {book.stock}</p>
              <p>{book.description}</p>

              {isAdmin && (
                <>
                  <button onClick={() => handleEdit(book)}>
                    Edit
                  </button>

                  <button onClick={() => handleDelete(book._id)}>
                    Delete
                  </button>
                </>
              )}
            </div>
          ))
        )}
      </section>
    </div>
  );
}

export default BookManagement;
