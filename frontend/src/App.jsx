
import { useState, useEffect } from "react";
import "./App.css";

import ShoppingCart from "./ShoppingCart";
import BookReviews from "./BookReviews";
import BookManagement from "./BookManagement.jsx";
import OrderManagement from "./OrderManagement.jsx";
import Wishlist from "./Wishlist";

// Limits that match the backend's registration rules
const NAME_MAX_LENGTH = 60;
const EMAIL_MAX_LENGTH = 254;
const PASSWORD_MIN_LENGTH = 8;
const PASSWORD_MAX_LENGTH = 72;
const PASSWORD_RULE_MESSAGE =
  "Password must be 8–72 characters and include letters and numbers";

const isValidPassword = (value) =>
  value.length >= PASSWORD_MIN_LENGTH &&
  value.length <= PASSWORD_MAX_LENGTH &&
  /\p{L}/u.test(value) &&
  /\d/.test(value);

function App() {
  const [page, setPage] = useState("home");

  const [user, setUser] = useState(null);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [messageText, setMessageText] = useState("");
  const [messageType, setMessageType] = useState("");
  const [loading, setLoading] = useState(false);

  const [books, setBooks] = useState([]);
  const [selectedBook, setSelectedBook] = useState(null);
  const [cartItems, setCartItems] = useState([]);

  const token = sessionStorage.getItem("token");

  // Show a message; type is "error", "success", or "" for neutral
  const message = messageText;
  const setMessage = (text, type = "") => {
    setMessageText(text);
    setMessageType(type);
  };

  // Reset login and registration forms
  const resetForm = () => {
    setName("");
    setEmail("");
    setPassword("");
    setConfirmPassword("");
    setShowPassword(false);
    setMessage("");
  };

  // Load books
  const loadBooks = async () => {
    try {
      const response = await fetch(
        "http://localhost:3000/api/books"
      );

      const data = await response.json();

      if (response.ok) {
        setBooks(
          Array.isArray(data) ? data : data.books || []
        );
      }
    } catch (error) {
      console.error("Could not load books:", error);
    }
  };

  // Load shopping cart
  const loadCart = async () => {
    const currentToken = sessionStorage.getItem("token");

    if (!currentToken) {
      setCartItems([]);
      return;
    }

    try {
      const response = await fetch(
        "http://localhost:3000/api/cart",
        {
          headers: {
            Authorization: `Bearer ${currentToken}`,
          },
        }
      );

      const data = await response.json();

      if (response.ok) {
        setCartItems(data.items || []);
      }
    } catch (error) {
      console.error("Could not load cart:", error);
    }
  };

useEffect(() => {
  if (page === "books") {
    loadBooks();
  }
}, [page]);

  useEffect(() => {
    if (token) {
      loadCart();
    } else {
      setCartItems([]);
    }
  }, [page]);

  // Register and login
  const handleSubmit = async (event) => {
    event.preventDefault();

    setMessage("");

    if (page === "register") {
      if (!isValidPassword(password)) {
        setMessage(PASSWORD_RULE_MESSAGE, "error");
        return;
      }

      if (password !== confirmPassword) {
        setMessage("Passwords do not match", "error");
        return;
      }
    }

    setLoading(true);

    const endpoint =
      page === "register" ? "register" : "login";

    const body =
      page === "register"
        ? { name, email, password }
        : { email, password };

    try {
      const response = await fetch(
        `http://localhost:3000/api/auth/${endpoint}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        setMessage(
          data.message || "Something went wrong. Please try again.",
          "error"
        );
        return;
      }

      if (data.token) {
        sessionStorage.setItem("token", data.token);
        setUser(data.user);
      }

      setMessage(data.message || "Success!", "success");
      setPassword("");
      setConfirmPassword("");
      setShowPassword(false);

      if (page === "register") {
        setPage("books");
        setName("");
      } else {
        setPage("books");
        await loadCart();
      }
    } catch {
      setMessage(
        "Could not connect to the server. Please try again.",
        "error"
      );
    } finally {
      setLoading(false);
    }
  };

  // Navigate between pages
  const openPage = (nextPage) => {
    resetForm();
    setPage(nextPage);
  };

  // Add a book to the shopping cart
  const addToCart = async (bookId) => {
    const currentToken = sessionStorage.getItem("token");

    if (!currentToken) {
      setMessage(
        "Please login first to add books to your cart."
      );
      setPage("login");
      return;
    }

    try {
      const response = await fetch(
        "http://localhost:3000/api/cart/add",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${currentToken}`,
          },
          body: JSON.stringify({
            bookId,
            quantity: 1,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        setMessage(data.message || "Could not add book.");
        return;
      }

      setCartItems(data.items || []);
      setMessage("Book added to cart!");
    } catch (error) {
      setMessage("Could not connect to the server.");
    }
  };

  // Add a book to the wishlist
  const addToWishlist = async (bookId) => {
    const currentToken = sessionStorage.getItem("token");

    if (!currentToken) {
      setMessage("Please login first to use your wishlist.");
      setPage("login");
      return;
    }

    try {
      const response = await fetch(
        "http://localhost:3000/api/wishlist",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${currentToken}`,
          },
          body: JSON.stringify({ bookId }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        setMessage(
          data.message || "Could not add book to wishlist."
        );
        return;
      }

      setMessage("Book added to your wishlist!");
    } catch (error) {
      setMessage("Could not connect to the server.");
    }
  };

  // Update cart quantity
  const updateQuantity = async (bookId, quantity) => {
    const currentToken = sessionStorage.getItem("token");

    try {
      const response = await fetch(
        `http://localhost:3000/api/cart/${bookId}`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${currentToken}`,
          },
          body: JSON.stringify({ quantity }),
        }
      );

      const data = await response.json();

      if (response.ok) {
        setCartItems(data.items || []);
      } else {
        setMessage(
          data.message || "Could not update quantity."
        );
      }
    } catch (error) {
      setMessage("Could not connect to the server.");
    }
  };

  // Remove item from cart
  const removeFromCart = async (bookId) => {
    const currentToken = sessionStorage.getItem("token");

    try {
      const response = await fetch(
        `http://localhost:3000/api/cart/${bookId}`,
        {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${currentToken}`,
          },
        }
      );

      const data = await response.json();

      if (response.ok) {
        setCartItems(data.items || []);
      } else {
        setMessage(
          data.message || "Could not remove book."
        );
      }
    } catch (error) {
      setMessage("Could not connect to the server.");
    }
  };

  // Logout

// Logout
const logout = () => {
  sessionStorage.removeItem("token");
  localStorage.removeItem("token");
  localStorage.removeItem("user");

  setUser(null);
  setCartItems([]);
  setSelectedBook(null);
  setMessage("You have logged out.");
  setPage("home");
};


  return (
    <div className="app">
      <header>
        <h1 id="project-name">
          BookNest - Online Bookstore
        </h1>

        <p>
          Your next favorite book is waiting for you.
        </p>

        <nav>
          <button onClick={() => openPage("home")}>
            Home
          </button>

          <button onClick={() => openPage("books")}>
            Books
          </button>

         {user?.role === "admin" && (
  <button onClick={() => openPage("add-book")}>
    Add Book
  </button>
)}

          {user?.role === "admin" && (
            <button onClick={() => openPage("admin")}>
              Admin Dashboard
            </button>
          )}

          <button onClick={() => openPage("cart")}>
            Shopping Cart ({cartItems.length})
          </button>

          {token && (
            <>
              <button onClick={() => openPage("wishlist")}>
                My Wishlist
              </button>

              <button onClick={() => openPage("orders")}>
                My Orders
              </button>
            </>
          )}

          {token ? (
            <button onClick={logout}>
              Logout
            </button>
          ) : (
            <>
              <button onClick={() => openPage("login")}>
                Login
              </button>

              <button onClick={() => openPage("register")}>
                Register
              </button>
            </>
          )}
        </nav>
      </header>

      <main>
        {message &&
          (messageType === "error" ? (
            <p role="alert" className="form-message error-message">
              {message}
            </p>
          ) : (
            <p
              role="status"
              className={
                messageType === "success"
                  ? "form-message success-message"
                  : undefined
              }
            >
              {message}
            </p>
          ))}

        {/* Home */}
        {page === "home" && (
          <section>
            <h2>Welcome to BookNest!</h2>

            <p>
              Discover books, explore your favorite authors,
              and enjoy online shopping.
            </p>

            <button onClick={() => openPage("books")}>
              Explore Books
            </button>
          </section>
        )}

        {/* Book Catalog */}
        {page === "books" && (
          <section>
            <h2>Available Books</h2>

            {books.length === 0 ? (
              <p>No books available yet.</p>
            ) : (
              books.map((book) => (
                <div key={book._id}>
                  <h3>{book.title}</h3>

                  <p>Author: {book.author}</p>

                  <p>Price: {book.price} EGP</p>

                  <p>Stock: {book.stock}</p>

                  <button
                    onClick={() => addToCart(book._id)}
                    disabled={book.stock < 1}
                  >
                    {book.stock < 1
                      ? "Out of Stock"
                      : "Add to Cart"}
                  </button>

                  <button
                    onClick={() => addToWishlist(book._id)}
                  >
                    ❤️ Add to Wishlist
                  </button>

                  <button
                    onClick={() => {
                      setSelectedBook(book);
                      setPage("reviews");
                    }}
                  >
                    Reviews &amp; Ratings
                  </button>
                </div>
              ))
            )}
          </section>
        )}

        {/* Public Add Book Page */}
        {page === "add-book" && (
          <BookManagement isAdmin={false} />
        )}

        {/* Admin Dashboard */}
        {page === "admin" && (
          user?.role === "admin" ? (
            <section>
              <h2>Admin Dashboard</h2>

              <BookManagement
                isAdmin={true}
                token={token}
              />
            </section>
          ) : (
            <section>
              <p>Access denied. Admins only.</p>
              <button onClick={() => openPage("home")}>
                Back to Home
              </button>
            </section>
          )
        )}

        {/* Wishlist */}
        {page === "wishlist" && (
          token ? (
            <Wishlist
              token={token}
              onBack={() => openPage("books")}
            />
          ) : (
            <section>
              <p>Please login to view your wishlist.</p>

              <button onClick={() => openPage("login")}>
                Login
              </button>
            </section>
          )
        )}

        {/* Book Reviews */}
        {page === "reviews" && selectedBook && (
          <BookReviews
            key={selectedBook._id}
            book={selectedBook}
            token={token}
            onBack={() => openPage("books")}
            onLogin={() => openPage("login")}
          />
        )}

        {/* Shopping Cart */}
        {page === "cart" && (
          token ? (
            <ShoppingCart
              cartItems={cartItems}
              onRemoveItem={removeFromCart}
              onUpdateQuantity={updateQuantity}
            />
          ) : (
            <section>
              <p>
                Please login to view your shopping cart.
              </p>

              <button onClick={() => openPage("login")}>
                Login
              </button>
            </section>
          )
        )}

        {/* Order Management */}
        {page === "orders" && (
          token ? (
            <OrderManagement
              cartItems={cartItems}
              token={token}
              onOrderPlaced={loadCart}
            />
          ) : (
            <section>
              <p>Please login to view your orders.</p>

              <button onClick={() => openPage("login")}>
                Login
              </button>
            </section>
          )
        )}

        {/* Login and Registration */}
        {(page === "login" || page === "register") && (
          <section>
            <h2>
              {page === "register"
                ? "Create Your Account"
                : "Welcome Back"}
            </h2>

            <form onSubmit={handleSubmit}>
              {page === "register" && (
                <div className="form-field">
                  <label htmlFor="auth-name">Full name</label>
                  <input
                    id="auth-name"
                    name="name"
                    type="text"
                    autoComplete="name"
                    placeholder="Full Name"
                    value={name}
                    maxLength={NAME_MAX_LENGTH}
                    onChange={(event) =>
                      setName(event.target.value)
                    }
                    required
                  />
                </div>
              )}

              <div className="form-field">
                <label htmlFor="auth-email">Email address</label>
                <input
                  id="auth-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="Email Address"
                  value={email}
                  maxLength={EMAIL_MAX_LENGTH}
                  onChange={(event) =>
                    setEmail(event.target.value)
                  }
                  required
                />
              </div>

              <div className="form-field">
                <label htmlFor="auth-password">Password</label>
                <div className="password-row">
                  <input
                    id="auth-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete={
                      page === "register"
                        ? "new-password"
                        : "current-password"
                    }
                    placeholder="Password"
                    value={password}
                    minLength={
                      page === "register"
                        ? PASSWORD_MIN_LENGTH
                        : undefined
                    }
                    maxLength={PASSWORD_MAX_LENGTH}
                    aria-describedby={
                      page === "register" ? "password-hint" : undefined
                    }
                    onChange={(event) =>
                      setPassword(event.target.value)
                    }
                    required
                  />
                  <button
                    type="button"
                    className="password-toggle"
                    aria-controls="auth-password"
                    aria-pressed={showPassword}
                    aria-label={
                      showPassword ? "Hide password" : "Show password"
                    }
                    onClick={() => setShowPassword((shown) => !shown)}
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
                {page === "register" && (
                  <p id="password-hint" className="field-hint">
                    8–72 characters, with at least one letter and one
                    number.
                  </p>
                )}
              </div>

              {page === "register" && (
                <div className="form-field">
                  <label htmlFor="auth-confirm-password">
                    Confirm password
                  </label>
                  <input
                    id="auth-confirm-password"
                    name="confirmPassword"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder="Confirm Password"
                    value={confirmPassword}
                    maxLength={PASSWORD_MAX_LENGTH}
                    onChange={(event) =>
                      setConfirmPassword(event.target.value)
                    }
                    required
                  />
                </div>
              )}

              {page === "login" && (
                <a
                  href="#forgot-password"
                  className="forgot-link"
                  onClick={(event) => {
                    event.preventDefault();
                    openPage("forgot-password");
                  }}
                >
                  Forgot password?
                </a>
              )}

              <button
                type="submit"
                disabled={loading}
                aria-busy={loading}
              >
                {loading
                  ? "Please wait…"
                  : page === "register"
                    ? "Create Account"
                    : "Login"}
              </button>
            </form>

            <button
              onClick={() =>
                openPage(
                  page === "register" ? "login" : "register"
                )
              }
            >
              {page === "register"
                ? "Login instead"
                : "Create an account"}
            </button>

            <button onClick={() => openPage("home")}>
              Back to Home
            </button>
          </section>
        )}

        {/* Forgot password */}
        {page === "forgot-password" && (
          <section>
            <h2>Reset Your Password</h2>

            <p>
              Automatic password reset by email isn't available yet.
              To reset your password, contact the BookNest team from
              the email address you registered with, and we'll help
              you set a new one.
            </p>

            <p>
              For your security, we will never ask for your current
              password.
            </p>

            <button onClick={() => openPage("login")}>
              Back to Login
            </button>
          </section>
        )}
      </main>
    </div>
  );
}

export default App;
