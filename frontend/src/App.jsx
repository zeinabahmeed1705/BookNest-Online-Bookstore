
import { useState, useEffect, useRef } from "react";
import "./App.css";

import ShoppingCart from "./ShoppingCart";
import BookReviews from "./BookReviews";
import BookManagement from "./BookManagement.jsx";
import OrderManagement from "./OrderManagement.jsx";
import Wishlist from "./Wishlist";
import useAutoHide from "./useAutoHide";

// Limits that match the backend's registration rules
const NAME_MAX_LENGTH = 60;
const EMAIL_MAX_LENGTH = 254;
const PASSWORD_MIN_LENGTH = 8;
const PASSWORD_MAX_LENGTH = 72;
const PASSWORD_RULE_MESSAGE =
  "Password must be 8–72 characters and include letters and numbers";

const isValidEmail = (value) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

// Order used to pick the first invalid field to focus
const AUTH_FIELDS = ["name", "email", "password", "confirmPassword"];

// Seconds to wait after a 429, from the Retry-After header or the body
const getRetryAfterSeconds = (response, data) => {
  const header = Number(response.headers.get("Retry-After"));
  if (Number.isFinite(header) && header > 0) return header;

  const fromBody = Number(data?.retryAfter);
  if (Number.isFinite(fromBody) && fromBody > 0) return fromBody;

  return 15 * 60;
};

// A reset link looks like http://localhost:5173/?reset-token=...
// Read the token once and remove it from the address bar, so it doesn't
// stay in the browser history.
const RESET_TOKEN_FROM_URL = (() => {
  const params = new URLSearchParams(window.location.search);
  const token = params.get("reset-token") || "";

  if (token) {
    params.delete("reset-token");
    const query = params.toString();
    window.history.replaceState(
      null,
      "",
      window.location.pathname + (query ? `?${query}` : "")
    );
  }

  return token;
})();

// Pages that can be restored after a refresh. Book details and reviews
// need a selected book, which isn't kept, so they reopen the catalog.
const PAGE_STORAGE_KEY = "booknest-page";
const RESTORABLE_PAGES = [
  "home",
  "books",
  "cart",
  "wishlist",
  "orders",
  "admin",
  "add-book",
  "login",
  "register",
  "forgot-password",
];
const PAGE_ON_REFRESH = { "book-details": "books", reviews: "books" };

const getInitialPage = () => {
  if (RESET_TOKEN_FROM_URL) return "reset-password";

  const saved = sessionStorage.getItem(PAGE_STORAGE_KEY);
  return RESTORABLE_PAGES.includes(saved) ? saved : "home";
};

// Pages that use the shared account form
const AUTH_PAGES = [
  "login",
  "register",
  "forgot-password",
  "reset-password",
];

// API endpoint and request body for each account form
const AUTH_REQUESTS = {
  login: ({ email, password }) => ({ email, password }),
  register: ({ name, email, password }) => ({ name, email, password }),
  "forgot-password": ({ email }) => ({ email }),
  "reset-password": ({ resetToken, password }) => ({
    token: resetToken,
    password,
  }),
};

// Sort options for the Books page
const BOOK_SORTS = {
  newest: { label: "Newest", compare: () => 0 }, // API order
  "title-asc": {
    label: "Title (A–Z)",
    compare: (a, b) => a.title.localeCompare(b.title),
  },
  "title-desc": {
    label: "Title (Z–A)",
    compare: (a, b) => b.title.localeCompare(a.title),
  },
  "price-asc": {
    label: "Price (low to high)",
    compare: (a, b) => a.price - b.price,
  },
  "price-desc": {
    label: "Price (high to low)",
    compare: (a, b) => b.price - a.price,
  },
};

// "4:05" style countdown
const formatWait = (seconds) => {
  const minutes = Math.floor(seconds / 60);
  const rest = String(seconds % 60).padStart(2, "0");
  return `${minutes}:${rest}`;
};

// Each password rule, for the live checklist under new-password fields
const PASSWORD_RULES = [
  {
    id: "length",
    label: `${PASSWORD_MIN_LENGTH}–${PASSWORD_MAX_LENGTH} characters`,
    test: (value) =>
      value.length >= PASSWORD_MIN_LENGTH &&
      value.length <= PASSWORD_MAX_LENGTH,
  },
  { id: "letter", label: "At least one letter", test: (value) => /\p{L}/u.test(value) },
  { id: "number", label: "At least one number", test: (value) => /\d/.test(value) },
];

const isValidPassword = (value) =>
  PASSWORD_RULES.every((rule) => rule.test(value));

// Text for each account form
const AUTH_COPY = {
  login: {
    title: "Welcome Back",
    intro: "Log in to see your cart, wishlist and orders.",
    submit: "Log In",
    busy: "Logging in…",
  },
  register: {
    title: "Create Your Account",
    intro: "Join BookNest to save books, order online and write reviews.",
    submit: "Create Account",
    busy: "Creating your account…",
  },
  "forgot-password": {
    title: "Reset Your Password",
    intro:
      "Enter the email address you registered with and we'll send you a link to choose a new password.",
    submit: "Send Reset Link",
    busy: "Sending…",
  },
  "reset-password": {
    title: "Choose a New Password",
    intro: "Pick a new password for your BookNest account.",
    submit: "Save New Password",
    busy: "Saving…",
  },
};

function App() {
  const [page, setPage] = useState(getInitialPage);
  const [resetToken, setResetToken] = useState(RESET_TOKEN_FROM_URL);

  const [user, setUser] = useState(null);
  // False until the server has said whether the session cookie is valid,
  // so a refresh doesn't flash "Please login" on protected pages
  const [authChecked, setAuthChecked] = useState(false);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);

  // Where to go after logging in, when the user was sent to the login
  // form from somewhere else (e.g. "Add to Cart"): { page, book }
  const [returnTo, setReturnTo] = useState(null);

  // Login/register form errors
  const [formErrors, setFormErrors] = useState([]); // [{ field?, message }]
  const [invalidFields, setInvalidFields] = useState([]);
  const [errorCount, setErrorCount] = useState(0);
  const [lockout, setLockout] = useState(null); // { page, until }
  const [now, setNow] = useState(() => Date.now());

  const fieldRefs = {
    name: useRef(null),
    email: useRef(null),
    password: useRef(null),
    confirmPassword: useRef(null),
  };

  const [messageText, setMessageText] = useState("");
  const [messageType, setMessageType] = useState("");
  const [loading, setLoading] = useState(false);
  // Blocks a second submit before the disabled button has re-rendered
  const submittingRef = useRef(false);

  const [books, setBooks] = useState([]);
  const [selectedBook, setSelectedBook] = useState(null);
  const [cartItems, setCartItems] = useState([]);

  // Books page search and sort
  const [searchTerm, setSearchTerm] = useState("");
  const [sortBy, setSortBy] = useState("newest");

  // Average ratings for the book details page, by book id
  const [ratings, setRatings] = useState({});

  // Whether the confirm-password field has been typed in
  const [confirmTouched, setConfirmTouched] = useState(false);

  // The session token is in an httpOnly cookie the page can't read;
  // we're logged in when the server has told us who the user is.
  const isLoggedIn = Boolean(user);

  // Show a message; type is "error", "success", or "" for neutral
  const message = messageText;
  const setMessage = (text, type = "") => {
    setMessageText(text);
    setMessageType(type);
  };

  // Success and info messages disappear after about 4 seconds;
  // errors stay until the next action or page change
  useAutoHide(messageType === "error" ? "" : messageText, () =>
    setMessage("")
  );

  // Copies in the cart (not different books)
  const cartCount = cartItems.reduce(
    (sum, item) => sum + (item.quantity || 0),
    0
  );

  // Books matching the search, in the chosen order
  const search = searchTerm.trim().toLowerCase();
  const visibleBooks = books
    .filter(
      (book) =>
        !search ||
        book.title?.toLowerCase().includes(search) ||
        book.author?.toLowerCase().includes(search)
    )
    .sort(BOOK_SORTS[sortBy].compare);

  // The book on the details page, with the latest stock
  const detailsBook =
    books.find((book) => book._id === selectedBook?._id) || selectedBook;

  // Live check while typing in "Confirm password"
  const showMismatch =
    confirmTouched &&
    confirmPassword.length > 0 &&
    password !== confirmPassword;

  // "✓ Passwords match" once both fields agree
  const passwordsMatch =
    confirmPassword.length > 0 && password === confirmPassword;

  // "Passwords do not match" under the field: while typing, and after a
  // submit (when it is also in the error list at the top of the form)
  const confirmMismatchShown =
    showMismatch ||
    formErrors.some((error) => error.field === "confirmPassword");

  // Reset login and registration forms.
  // keepEmail: keep what was typed when moving between account forms
  const resetForm = ({ keepEmail = false } = {}) => {
    setName("");
    if (!keepEmail) setEmail("");
    setPassword("");
    setConfirmPassword("");
    setConfirmTouched(false);
    setShowPassword(false);
    setCapsLockOn(false);
    setMessage("");
    setFormErrors([]);
    setInvalidFields([]);
  };

  // Show form errors, mark the fields at fault, and focus the first one.
  // extraFields: fields at fault for an error that isn't about one field
  const showFormErrors = (errors, extraFields = []) => {
    const fields = errors
      .map((error) => error.field)
      .filter(Boolean)
      .concat(extraFields);

    // A general error (no field) that is about some fields, such as
    // "Invalid email or password", clears when one of them is edited
    setFormErrors(
      errors.map((error) =>
        !error.field && extraFields.length > 0
          ? { ...error, fields: extraFields }
          : error
      )
    );
    setInvalidFields([...new Set(fields)]);
    setErrorCount((count) => count + 1);
  };

  const showFormError = (text, fields = []) =>
    showFormErrors([{ message: text }], fields);

  // id of the element that shows an error
  const errorId = (error) =>
    error.field ? `auth-error-${error.field}` : "auth-form-error";

  // Focus the first invalid field after a failed submit
  useEffect(() => {
    if (errorCount === 0) return;

    const firstInvalid = AUTH_FIELDS.find(
      (field) =>
        invalidFields.includes(field) && fieldRefs[field].current
    );

    if (firstInvalid) {
      fieldRefs[firstInvalid].current.focus();
    }
    // Runs once per failed submit
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [errorCount]);

  // Tick the "try again in" countdown while locked out
  useEffect(() => {
    if (!lockout) return;

    const timer = setInterval(() => {
      const current = Date.now();
      setNow(current);

      if (current >= lockout.until) {
        setLockout(null);
        setFormErrors([]);
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [lockout]);

  const lockoutSeconds =
    lockout && lockout.page === page
      ? Math.max(0, Math.ceil((lockout.until - now) / 1000))
      : 0;

  // Update a field and clear its error as soon as the user types in it.
  // A general error about this field (e.g. "Invalid email or password")
  // clears too, together with the other fields it marked.
  const updateField = (setter, field) => (event) => {
    setter(event.target.value);

    const isAboutField = (error) =>
      error.field === field || error.fields?.includes(field);
    const cleared = formErrors.filter(isAboutField);

    if (cleared.length === 0 && !invalidFields.includes(field)) return;

    const clearedFields = new Set([
      field,
      ...cleared.flatMap((error) => error.fields || []),
    ]);

    setFormErrors((errors) => errors.filter((error) => !isAboutField(error)));
    setInvalidFields((fields) =>
      fields.filter((item) => !clearedFields.has(item))
    );
  };

  // Accessibility props for a form field
  const fieldA11y = (field, extraDescribedBy) => {
    const isInvalid = invalidFields.includes(field);
    const ownError = formErrors.find((error) => error.field === field);
    const describedBy = [
      extraDescribedBy,
      ownError
        ? errorId(ownError)
        : isInvalid && formErrors.length > 0
          ? "auth-form-error"
          : null,
    ]
      .filter(Boolean)
      .join(" ");

    return {
      ref: fieldRefs[field],
      "aria-invalid": !!isInvalid,
      "aria-describedby": describedBy || undefined,
    };
  };

  // Warn when Caps Lock is on while typing a password
  const checkCapsLock = (event) => {
    if (typeof event.getModifierState === "function") {
      setCapsLockOn(event.getModifierState("CapsLock"));
    }
  };

  // Check the form before sending and show every problem at once;
  // returns true when it can be sent
  const validateAuthForm = () => {
    const errors = [];
    const asks = (field) =>
      ({
        name: page === "register",
        email: page !== "reset-password",
        password: page !== "forgot-password",
        confirmPassword:
          page === "register" || page === "reset-password",
      })[field];
    const isNewPassword =
      page === "register" || page === "reset-password";

    if (asks("name") && !name.trim()) {
      errors.push({ field: "name", message: "Please enter your name" });
    }

    if (asks("email")) {
      if (page === "login" && !email.trim()) {
        errors.push({
          field: "email",
          message: "Please enter your email address",
        });
      } else if (page !== "login" && !isValidEmail(email)) {
        errors.push({
          field: "email",
          message: "Please enter a valid email address",
        });
      }
    }

    if (asks("password")) {
      if (isNewPassword && !isValidPassword(password)) {
        errors.push({ field: "password", message: PASSWORD_RULE_MESSAGE });
      } else if (!password) {
        errors.push({
          field: "password",
          message: "Please enter your password",
        });
      }
    }

    if (asks("confirmPassword") && password !== confirmPassword) {
      errors.push({
        field: "confirmPassword",
        message: "Passwords do not match",
      });
    }

    if (errors.length > 0) {
      showFormErrors(errors);
      return false;
    }

    return true;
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
    try {
      const response = await fetch(
        "http://localhost:3000/api/cart",
        {
          credentials: "include",
        }
      );

      const data = await response.json();

      // 401: not logged in, or the session has expired
      setCartItems(response.ok ? data.items || [] : []);
    } catch (error) {
      console.error("Could not load cart:", error);
    }
  };

useEffect(() => {
  if (page === "books" || page === "book-details") {
    loadBooks();
  }
}, [page]);

  // Average rating for the book details page
  useEffect(() => {
    if (page !== "book-details" || !selectedBook) return;

    const bookId = selectedBook._id;
    fetch(`http://localhost:3000/api/reviews/book/${bookId}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (data) {
          setRatings((previous) => ({
            ...previous,
            [bookId]: {
              average: data.averageRating,
              count: data.count,
            },
          }));
        }
      })
      .catch(() => {});
  }, [page, selectedBook]);

  // After an order is placed or cancelled: refresh the cart and stock
  const refreshAfterOrder = async () => {
    await Promise.all([loadCart(), loadBooks()]);
  };

  useEffect(() => {
    if (isLoggedIn) {
      loadCart();
    } else {
      setCartItems([]);
    }
  }, [page, isLoggedIn]);

  // On load, ask the server who is logged in (from the session cookie)
  useEffect(() => {
    // Tokens from before the switch to cookies are no longer used
    sessionStorage.removeItem("token");

    fetch("http://localhost:3000/api/auth/me", {
      credentials: "include",
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        const sessionUser = data?.user || null;
        setUser(sessionUser);

        // Already logged in (e.g. after a refresh): skip the login form
        if (sessionUser) {
          setPage((current) =>
            current === "login" || current === "register" ? "books" : current
          );
        }
      })
      .catch(() => setUser(null))
      .finally(() => setAuthChecked(true));
  }, []);

  // Remember the page, so a refresh reopens it
  useEffect(() => {
    const saved = PAGE_ON_REFRESH[page] || page;
    if (RESTORABLE_PAGES.includes(saved)) {
      sessionStorage.setItem(PAGE_STORAGE_KEY, saved);
    }
  }, [page]);


  // Login, register, forgot password and reset password
  const handleSubmit = async (event) => {
    event.preventDefault();

    setMessage("");
    setFormErrors([]);
    setInvalidFields([]);

    if (submittingRef.current) return;
    if (lockoutSeconds > 0) return;
    if (!validateAuthForm()) return;

    submittingRef.current = true;
    setLoading(true);

    const endpoint = page;
    const body = AUTH_REQUESTS[page]({
      name,
      email,
      password,
      resetToken,
    });

    try {
      const response = await fetch(
        `http://localhost:3000/api/auth/${endpoint}`,
        {
          method: "POST",
          credentials: "include", // lets the browser store the session cookie
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
        }
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        // After a failed login, clear the password but keep the email
        if (page === "login") {
          setPassword("");
        }

        if (response.status === 429) {
          const seconds = getRetryAfterSeconds(response, data);
          const minutes = Math.ceil(seconds / 60);
          const reason =
            page === "login"
              ? "Too many failed login attempts."
              : "Too many attempts.";

          setNow(Date.now());
          setLockout({ page, until: Date.now() + seconds * 1000 });
          showFormError(
            `${reason} Please try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`
          );
          return;
        }

        // Several field errors from the server
        if (Array.isArray(data.errors) && data.errors.length > 0) {
          showFormErrors(data.errors);
          return;
        }

        const fields =
          page === "login" && response.status === 401
            ? ["email", "password"]
            : [];
        const message =
          data.message || "Something went wrong. Please try again.";

        showFormErrors(
          [data.field ? { field: data.field, message } : { message }],
          fields
        );
        return;
      }

      // Reset link sent (or not, if the email is unknown: same message)
      if (page === "forgot-password") {
        setMessage(data.message || "Check your email.", "success");
        return;
      }

      // New password saved: the link is used up
      if (page === "reset-password") {
        setResetToken("");
        setPassword("");
        setConfirmPassword("");
        setShowPassword(false);
        setPage("login");
        setMessage(data.message || "Please log in.", "success");
        return;
      }

      setPassword("");
      setConfirmPassword("");
      setShowPassword(false);

      // Registration without a session: the server is hiding whether the
      // email was already taken, so send the user to log in
      if (page === "register" && !data.user) {
        setName("");
        setPage("login");
        setMessage(data.message || "Please log in.", "success");
        return;
      }

      // The server set the session cookie; remember who logged in
      setUser(data.user);
      setName("");

      const firstName = data.user?.name?.trim().split(/\s+/)[0];
      const greeting = firstName ? `, ${firstName}` : "";
      setMessage(
        page === "register"
          ? `Welcome to BookNest${greeting}! Your account is ready.`
          : `Welcome back${greeting}!`,
        "success"
      );

      // Back to where the user was asked to log in, or the catalog
      if (returnTo?.book) setSelectedBook(returnTo.book);
      setPage(returnTo?.page || "books");
      setReturnTo(null);
    } catch {
      // No response at all: the backend is down or unreachable
      showFormError(
        "Server unavailable. Please check your connection or try again later."
      );
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  // Navigate between pages. The typed email is kept when moving between
  // the login, register and forgot-password forms.
  const openPage = (nextPage) => {
    resetForm({
      keepEmail: AUTH_PAGES.includes(page) && AUTH_PAGES.includes(nextPage),
    });
    // Leaving the account forms some other way: forget the return page
    if (!AUTH_PAGES.includes(nextPage)) setReturnTo(null);
    setPage(nextPage);
  };

  // Send the user to the login form and bring them back here afterwards
  const sendToLogin = (text) => {
    setReturnTo({ page, book: selectedBook });
    resetForm();
    setPage("login");
    if (text) setMessage(text);
  };

  // Pages that need an account: wait for the session check, then show
  // the page or ask the user to log in
  const requireLogin = (what, content) => {
    if (!authChecked) {
      return <p role="status">Loading…</p>;
    }

    if (!isLoggedIn) {
      return (
        <section>
          <p>Please log in to view your {what}.</p>

          <button onClick={() => sendToLogin()}>
            Log In
          </button>
        </section>
      );
    }

    return content;
  };

  // Pages for admins only
  const requireAdmin = (content) => {
    if (!authChecked) {
      return <p role="status">Loading…</p>;
    }

    if (user?.role !== "admin") {
      return (
        <section>
          <p>Access denied. Admins only.</p>
          <button onClick={() => openPage("home")}>
            Back to Home
          </button>
        </section>
      );
    }

    return content;
  };

  // Add a book to the shopping cart
  const addToCart = async (bookId) => {
    setMessage("");
    if (!user) {
      sendToLogin("Please log in first to add books to your cart.");
      return;
    }

    try {
      const response = await fetch(
        "http://localhost:3000/api/cart/add",
        {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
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
    setMessage("");
    if (!user) {
      sendToLogin("Please log in first to use your wishlist.");
      return;
    }

    try {
      const response = await fetch(
        "http://localhost:3000/api/wishlist",
        {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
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
    setMessage("");
    try {
      const response = await fetch(
        `http://localhost:3000/api/cart/${bookId}`,
        {
          method: "PUT",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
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
    setMessage("");
    try {
      const response = await fetch(
        `http://localhost:3000/api/cart/${bookId}`,
        {
          method: "DELETE",
          credentials: "include",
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

// Logout: the server clears the session cookie
const logout = async () => {
  try {
    await fetch("http://localhost:3000/api/auth/logout", {
      method: "POST",
      credentials: "include",
    });
  } catch (error) {
    console.error("Could not reach the server to log out:", error);
  }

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
            Shopping Cart ({cartCount})
          </button>

          {isLoggedIn && (
            <>
              <button onClick={() => openPage("wishlist")}>
                My Wishlist
              </button>

              <button onClick={() => openPage("orders")}>
                My Orders
              </button>
            </>
          )}

          {!authChecked ? null : isLoggedIn ? (
            <>
              <span className="nav-user">Hi, {user.name}</span>

              <button onClick={logout}>
                Logout
              </button>
            </>
          ) : (
            <>
              <button onClick={() => openPage("login")}>
                Log In
              </button>

              <button onClick={() => openPage("register")}>
                Sign Up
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
          <section className="book-catalog">
            <h2>Available Books</h2>

            <div className="book-filters">
              <div className="form-field">
                <label htmlFor="book-search">
                  Search by title or author
                </label>
                <input
                  id="book-search"
                  type="search"
                  value={searchTerm}
                  placeholder="e.g. Austen"
                  onChange={(event) =>
                    setSearchTerm(event.target.value)
                  }
                />
              </div>

              <div className="form-field">
                <label htmlFor="book-sort">Sort by</label>
                <select
                  id="book-sort"
                  value={sortBy}
                  onChange={(event) => setSortBy(event.target.value)}
                >
                  {Object.entries(BOOK_SORTS).map(([value, sort]) => (
                    <option key={value} value={value}>
                      {sort.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {books.length === 0 ? (
              <p>No books available yet.</p>
            ) : visibleBooks.length === 0 ? (
              <p role="status">No books match “{searchTerm.trim()}”.</p>
            ) : (
              visibleBooks.map((book) => (
                <div key={book._id}>
                  <h3>{book.title}</h3>

                  <p>Author: {book.author}</p>

                  <p>Price: {book.price} EGP</p>

                  <p>
                    {book.stock < 1 ? (
                      <strong className="out-of-stock">Out of stock</strong>
                    ) : (
                      <>Stock: {book.stock}</>
                    )}
                  </p>

                  <button
                    onClick={() => {
                      setSelectedBook(book);
                      openPage("book-details");
                    }}
                  >
                    View Details
                  </button>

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

        {/* Book Details */}
        {page === "book-details" && detailsBook && (
          <section className="book-details">
            <h2>{detailsBook.title}</h2>

            <p>By {detailsBook.author}</p>

            {detailsBook.image && (
              <img
                src={detailsBook.image}
                alt={`Cover of ${detailsBook.title}`}
                className="book-details-cover"
              />
            )}

            <dl className="book-details-facts">
              <dt>Price</dt>
              <dd>{detailsBook.price} EGP</dd>

              <dt>Stock</dt>
              <dd>
                {detailsBook.stock < 1 ? (
                  <strong className="out-of-stock">Out of stock</strong>
                ) : (
                  `${detailsBook.stock} available`
                )}
              </dd>

              {detailsBook.category && (
                <>
                  <dt>Category</dt>
                  <dd>{detailsBook.category}</dd>
                </>
              )}

              <dt>Average rating</dt>
              <dd>
                {!ratings[detailsBook._id]
                  ? "Loading…"
                  : ratings[detailsBook._id].count === 0
                    ? "No ratings yet"
                    : `${ratings[detailsBook._id].average.toFixed(1)} / 5 (${ratings[detailsBook._id].count} ${ratings[detailsBook._id].count === 1 ? "review" : "reviews"})`}
              </dd>
            </dl>

            {detailsBook.description && (
              <p className="book-details-description">
                {detailsBook.description}
              </p>
            )}

            <button
              onClick={() => addToCart(detailsBook._id)}
              disabled={detailsBook.stock < 1}
            >
              {detailsBook.stock < 1 ? "Out of Stock" : "Add to Cart"}
            </button>

            <button onClick={() => addToWishlist(detailsBook._id)}>
              ❤️ Add to Wishlist
            </button>

            <button onClick={() => setPage("reviews")}>
              Reviews &amp; Ratings
            </button>

            <button onClick={() => openPage("books")}>
              Back to Books
            </button>
          </section>
        )}

        {/* Public Add Book Page */}
        {page === "add-book" &&
          requireAdmin(<BookManagement isAdmin={false} />)}

        {/* Admin Dashboard */}
        {page === "admin" &&
          requireAdmin(
            <section>
              <h2>Admin Dashboard</h2>

              <BookManagement
                isAdmin={true}
                isLoggedIn={isLoggedIn}
              />
            </section>
          )}

        {/* Wishlist */}
        {page === "wishlist" &&
          requireLogin(
            "wishlist",
            <Wishlist
              isLoggedIn={isLoggedIn}
              onCartChanged={loadCart}
              onBack={() => openPage("books")}
            />
          )}

        {/* Book Reviews */}
        {page === "reviews" && selectedBook && (
          <BookReviews
            key={selectedBook._id}
            book={selectedBook}
            isLoggedIn={isLoggedIn}
            userId={user?.id}
            onBack={() => openPage("books")}
            onLogin={() => sendToLogin()}
          />
        )}

        {/* Shopping Cart */}
        {page === "cart" &&
          requireLogin(
            "shopping cart",
            <ShoppingCart
              cartItems={cartItems}
              onRemoveItem={removeFromCart}
              onUpdateQuantity={updateQuantity}
              onCheckout={() => openPage("orders")}
            />
          )}

        {/* Order Management */}
        {page === "orders" &&
          requireLogin(
            "orders",
            <OrderManagement
              cartItems={cartItems}
              isLoggedIn={isLoggedIn}
              onOrderPlaced={refreshAfterOrder}
              onOrderCancelled={refreshAfterOrder}
            />
          )}

        {/* Login, registration, forgot and reset password */}
        {AUTH_PAGES.includes(page) && !authChecked && (
          <p role="status">Loading…</p>
        )}

        {AUTH_PAGES.includes(page) && authChecked && (
          <section className="auth-card" aria-labelledby="auth-title">
            <h2 id="auth-title">{AUTH_COPY[page].title}</h2>

            <p className="auth-intro">
              {page === "reset-password" && !resetToken
                ? "This page needs the link from your reset email. Request a new link below if yours has expired."
                : AUTH_COPY[page].intro}
            </p>

            <form onSubmit={handleSubmit} noValidate>
              {formErrors.length > 0 && (
                <div
                  key={errorCount}
                  role="alert"
                  className="form-message error-message"
                >
                  {formErrors.length === 1 ? (
                    <p id={errorId(formErrors[0])}>
                      {formErrors[0].message}
                    </p>
                  ) : (
                    <>
                      <p>Please fix these problems:</p>
                      <ul>
                        {formErrors.map((error) => (
                          <li
                            key={errorId(error)}
                            id={errorId(error)}
                          >
                            {error.message}
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </div>
              )}

              {page === "register" && (
                <div className="form-field">
                  <label htmlFor="auth-name">Full name</label>
                  <input
                    id="auth-name"
                    name="name"
                    type="text"
                    autoComplete="name"
                    autoCapitalize="words"
                    placeholder="e.g. Sara Ali"
                    value={name}
                    maxLength={NAME_MAX_LENGTH}
                    onChange={updateField(setName, "name")}
                    required
                    {...fieldA11y("name")}
                  />
                </div>
              )}

              {page !== "reset-password" && (
                <div className="form-field">
                  <label htmlFor="auth-email">Email address</label>
                  <input
                    id="auth-email"
                    name="email"
                    type="email"
                    inputMode="email"
                    // "username" lets password managers save and fill
                    // the email together with the password
                    autoComplete={
                      page === "forgot-password" ? "email" : "username"
                    }
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    placeholder="you@example.com"
                    value={email}
                    maxLength={EMAIL_MAX_LENGTH}
                    onChange={updateField(setEmail, "email")}
                    required
                    {...fieldA11y("email")}
                  />
                </div>
              )}

              {page !== "forgot-password" && (
                <div className="form-field">
                  <div className="label-row">
                    <label htmlFor="auth-password">
                      {page === "reset-password" ? "New password" : "Password"}
                    </label>
                    {page === "login" && (
                      <a
                        href="#forgot-password"
                        className="text-link"
                        onClick={(event) => {
                          event.preventDefault();
                          openPage("forgot-password");
                        }}
                      >
                        Forgot password?
                      </a>
                    )}
                  </div>
                  <div className="password-row">
                    <input
                      id="auth-password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete={
                        page === "login"
                          ? "current-password"
                          : "new-password"
                      }
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      value={password}
                      minLength={
                        page === "login"
                          ? undefined
                          : PASSWORD_MIN_LENGTH
                      }
                      maxLength={PASSWORD_MAX_LENGTH}
                      onChange={updateField(setPassword, "password")}
                      onKeyDown={checkCapsLock}
                      onKeyUp={checkCapsLock}
                      onBlur={() => setCapsLockOn(false)}
                      required
                      {...fieldA11y(
                        "password",
                        [
                          page === "login" ? null : "password-rules",
                          capsLockOn ? "caps-lock-warning" : null,
                        ]
                          .filter(Boolean)
                          .join(" ") || undefined
                      )}
                    />
                    <button
                      type="button"
                      className="password-toggle"
                      aria-controls={
                        page === "login"
                          ? "auth-password"
                          : "auth-password auth-confirm-password"
                      }
                      aria-label={
                        showPassword ? "Hide password" : "Show password"
                      }
                      onClick={() => setShowPassword((shown) => !shown)}
                    >
                      {showPassword ? "Hide" : "Show"}
                    </button>
                  </div>

                  {capsLockOn && (
                    <p id="caps-lock-warning" className="field-warning">
                      Caps Lock is on
                    </p>
                  )}

                  {page !== "login" && (
                    <ul id="password-rules" className="password-rules">
                      {PASSWORD_RULES.map((rule) => {
                        const met = rule.test(password);
                        return (
                          <li key={rule.id} className={met ? "met" : ""}>
                            <span aria-hidden="true">
                              {met ? "✓" : "•"}
                            </span>{" "}
                            {rule.label}
                            <span className="visually-hidden">
                              {met ? " (done)" : " (not yet)"}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}

              {(page === "register" || page === "reset-password") && (
                <div className="form-field">
                  <label htmlFor="auth-confirm-password">
                    Confirm password
                  </label>
                  <input
                    id="auth-confirm-password"
                    name="confirmPassword"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={confirmPassword}
                    maxLength={PASSWORD_MAX_LENGTH}
                    onChange={(event) => {
                      setConfirmTouched(true);
                      updateField(
                        setConfirmPassword,
                        "confirmPassword"
                      )(event);
                    }}
                    onKeyDown={checkCapsLock}
                    onKeyUp={checkCapsLock}
                    onBlur={() => setCapsLockOn(false)}
                    required
                    {...fieldA11y(
                      "confirmPassword",
                      // After a submit the error list already describes it
                      confirmMismatchShown &&
                        !invalidFields.includes("confirmPassword")
                        ? "confirm-password-match"
                        : undefined
                    )}
                    aria-invalid={
                      confirmMismatchShown ||
                      invalidFields.includes("confirmPassword")
                    }
                  />
                  <p
                    id="confirm-password-match"
                    className={
                      confirmMismatchShown ? "field-error" : "field-success"
                    }
                    aria-live="polite"
                  >
                    {confirmMismatchShown
                      ? "Passwords do not match"
                      : passwordsMatch
                        ? "✓ Passwords match"
                        : ""}
                  </p>
                </div>
              )}

              <button
                type="submit"
                className="auth-submit"
                disabled={
                  loading ||
                  lockoutSeconds > 0 ||
                  (page === "reset-password" && !resetToken)
                }
                aria-busy={loading}
              >
                {loading
                  ? AUTH_COPY[page].busy
                  : lockoutSeconds > 0
                    ? `Try again in ${formatWait(lockoutSeconds)}`
                    : AUTH_COPY[page].submit}
              </button>
            </form>

            <div className="auth-links">
              {page === "login" && (
                <p>
                  New to BookNest?{" "}
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => openPage("register")}
                  >
                    Create an account
                  </button>
                </p>
              )}

              {page === "register" && (
                <p>
                  Already have an account?{" "}
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => openPage("login")}
                  >
                    Log in
                  </button>
                </p>
              )}

              {page === "reset-password" && (
                <p>
                  Link expired?{" "}
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => openPage("forgot-password")}
                  >
                    Request a new one
                  </button>
                </p>
              )}

              {page !== "login" && page !== "register" && (
                <p>
                  Remembered it?{" "}
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => openPage("login")}
                  >
                    Back to login
                  </button>
                </p>
              )}
            </div>
          </section>
        )}

      </main>
    </div>
  );
}

export default App;
