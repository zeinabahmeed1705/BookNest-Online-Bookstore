import './App.css'
import BookManagement from './BookManagement.jsx'
import OrderManagement from './OrderManagement.jsx'

function App() {
  return (
    <div className="app">
      <header>
        <h1 id="project-name">BookNest - Online Bookstore</h1>
      </header>

      <main>
        <h2>Welcome to BookNest!</h2>

        <nav>
          <a href="#login">Login</a>
          <a href="#register">Register</a>
        </nav>
      </main>

      <BookManagement />
      <OrderManagement />
    </div>
  )
}

export default App