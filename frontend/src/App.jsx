
import { useState, useEffect } from 'react'
import './App.css'
import ShoppingCart from './ShoppingCart'
import BookReviews from './BookReviews'
import BookManagement from './BookManagement.jsx'

function App() {
  const [page, setPage] = useState('home')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)

  const [books, setBooks] = useState([])
  const [selectedBook, setSelectedBook] = useState(null)
  const [cartItems, setCartItems] = useState([])

  const token = sessionStorage.getItem('token')

  const resetForm = () => {
    setName('')
    setEmail('')
    setPassword('')
    setMessage('')
  }

  const loadBooks = async () => {
    try {
      const response = await fetch('http://localhost:3000/api/books')
      const data = await response.json()
      if (response.ok) setBooks(Array.isArray(data) ? data : data.books || [])
    } catch (error) {
      console.error('Could not load books:', error)
    }
  }

  const loadCart = async () => {
    if (!token) return

    try {
      const response = await fetch('http://localhost:3000/api/cart', {
        headers: { Authorization: `Bearer ${token}` }
      })

      const data = await response.json()
      if (response.ok) setCartItems(data.items || [])
    } catch (error) {
      console.error('Could not load cart:', error)
    }
  }

  useEffect(() => {
    loadBooks()
  }, [])

  useEffect(() => {
    if (token) loadCart()
  }, [page])

  const handleSubmit = async (event) => {
    event.preventDefault()
    setMessage('')
    setLoading(true)

    const endpoint = page === 'register' ? 'register' : 'login'
    const body = page === 'register'
      ? { name, email, password }
      : { email, password }

    try {
      const response = await fetch(
        `http://localhost:3000/api/auth/${endpoint}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        }
      )

      const data = await response.json()

      if (!response.ok) {
        setMessage(data.message || 'Something went wrong.')
        return
      }

      if (data.token) {
        sessionStorage.setItem('token', data.token)
      }

      setMessage(data.message || 'Success!')

      if (page === 'register') {
        setPage('login')
        setName('')
        setPassword('')
      } else {
        setPage('books')
        await loadCart()
      }
    } catch (error) {
      setMessage('Could not connect to the server.')
    } finally {
      setLoading(false)
    }
  }

  const openPage = (nextPage) => {
    resetForm()
    setPage(nextPage)
  }

  const addToCart = async (bookId) => {
    if (!token) {
      setMessage('Please login first to add books to your cart.')
      setPage('login')
      return
    }

    try {
      const response = await fetch('http://localhost:3000/api/cart/add', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ bookId, quantity: 1 })
      })

      const data = await response.json()

      if (!response.ok) {
        alert(data.message || 'Could not add book.')
        return
      }

      setCartItems(data.items || [])
      alert('Book added to cart!')
    } catch (error) {
      alert('Could not connect to the server.')
    }
  }

  const updateQuantity = async (bookId, quantity) => {
    try {
      const response = await fetch(`http://localhost:3000/api/cart/${bookId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ quantity })
      })

      const data = await response.json()

      if (response.ok) setCartItems(data.items || [])
      else alert(data.message || 'Could not update quantity.')
    } catch (error) {
      alert('Could not connect to the server.')
    }
  }

  const removeFromCart = async (bookId) => {
    try {
      const response = await fetch(`http://localhost:3000/api/cart/${bookId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      })

      const data = await response.json()

      if (response.ok) setCartItems(data.items || [])
      else alert(data.message || 'Could not remove book.')
    } catch (error) {
      alert('Could not connect to the server.')
    }
  }

  const logout = () => {
    sessionStorage.removeItem('token')
    setCartItems([])
    setPage('home')
    setMessage('You have logged out.')
  }

  return (
    <div className="app">
      <header>
        <h1 id="project-name">BookNest - Online Bookstore</h1>
        <p>Your next favorite book is waiting for you.</p>

        <nav>
          <button onClick={() => setPage('home')}>Home</button>
          <button onClick={() => setPage('books')}>Books</button>
          <button onClick={() => setPage('cart')}>Shopping Cart ({cartItems.length})</button>
          {token ? (
            <button onClick={logout}>Logout</button>
          ) : (
            <>
              <button onClick={() => openPage('login')}>Login</button>
              <button onClick={() => openPage('register')}>Register</button>
            </>
          )}
        </nav>
      </header>

      <main>
        {page === 'home' && (
          <>
            <h2>Welcome to BookNest!</h2>
            <p>Discover books, explore your favorite authors, and enjoy online shopping.</p>
            <button onClick={() => setPage('books')}>Explore Books</button>
          </>
        )}

        {page === 'books' && (
          <section>
            <h2>Available Books</h2>
            {books.length === 0 ? (
              <p>No books available yet.</p>
            ) : (
              books.map(book => (
                <div key={book._id}>
                  <h3>{book.title}</h3>
                  <p>Author: {book.author}</p>
                  <p>Price: {book.price} EGP</p>
                  <p>Stock: {book.stock}</p>
                  <button
                    onClick={() => addToCart(book._id)}
                    disabled={book.stock < 1}
                  >
                    Add to Cart
                  </button>
                  <button onClick={() => { setSelectedBook(book); setPage('reviews') }}>
                    Reviews &amp; Ratings
                  </button>
                </div>
              ))
            )}
          </section>
        )}

        {page === 'reviews' && selectedBook && (
          <BookReviews key={selectedBook._id} book={selectedBook} token={token}
            onBack={() => setPage('books')} onLogin={() => openPage('login')} />
        )}

        {page === 'cart' && (
          token ? (
            <ShoppingCart
              cartItems={cartItems}
              onRemoveItem={removeFromCart}
              onUpdateQuantity={updateQuantity}
            />
          ) : (
            <section>
              <p>Please login to view your shopping cart.</p>
              <button onClick={() => setPage('login')}>Login</button>
            </section>
          )
        )}

        {(page === 'login' || page === 'register') && (
          <section>
            <h2>{page === 'register' ? 'Create Your Account' : 'Welcome Back'}</h2>

            <form onSubmit={handleSubmit}>
              {page === 'register' && (
                <input
                  type="text"
                  placeholder="Full Name"
                  value={name}
                  onChange={event => setName(event.target.value)}
                  required
                />
              )}

              <input
                type="email"
                placeholder="Email Address"
                value={email}
                onChange={event => setEmail(event.target.value)}
                required
              />

              <input
                type="password"
                placeholder="Password"
                value={password}
                onChange={event => setPassword(event.target.value)}
                required
              />

              <button type="submit" disabled={loading}>
                {loading ? 'Please wait...' : page === 'register' ? 'Create Account' : 'Login'}
              </button>
            </form>

            {message && <p role="status">{message}</p>}

            <button onClick={() => openPage(page === 'register' ? 'login' : 'register')}>
              {page === 'register' ? 'Login instead' : 'Create an account'}
            </button>
            <button onClick={() => setPage('home')}>Back to Home</button>
          </section>
        )}
      </main>
      {page === 'home' && <BookManagement />}
    </div>
  )
}

export default App
