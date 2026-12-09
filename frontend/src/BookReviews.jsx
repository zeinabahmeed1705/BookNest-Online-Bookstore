import { useEffect, useState } from 'react'
import './BookReviews.css'

const API = (import.meta.env.VITE_API_URL || 'http://localhost:3000') + '/api/reviews'

// For display only; ownership is always verified by the backend.
function currentUserId(token) {
  try {
    return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).userId
  } catch { return null }
}

async function request(path, options = {}) {
  const response = await fetch(API + path, options)
  const data = await response.json()
  if (!response.ok) throw new Error(data.message || 'Review request failed.')
  return data
}

export default function BookReviews({ book, token, onBack, onLogin }) {
  const [reviews, setReviews] = useState([])
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')
  const [editingId, setEditingId] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [reload, setReload] = useState(0)
  const userId = currentUserId(token)
  const ownReview = reviews.find(review => review.userId?._id === userId)
  const average = reviews.length ? (reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1) : null

  useEffect(() => {
    const controller = new AbortController()
    request('/book/' + book._id, { signal: controller.signal })
      .then(data => { setReviews(data.reviews); setLoading(false) })
      .catch(err => {
        if (err.name !== 'AbortError') { setError(err.message); setLoading(false) }
      })
    return () => controller.abort()
  }, [book._id, reload])

  function resetForm() { setRating(0); setComment(''); setEditingId(null) }

  async function submit(event) {
    event.preventDefault()
    setError(''); setMessage('')
    if (!rating || !comment.trim()) { setError('Choose a rating and enter a comment.'); return }
    setSaving(true)
    try {
      const data = await request(editingId ? '/' + editingId : '', {
        method: editingId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ bookId: book._id, rating, comment: comment.trim() })
      })
      setReviews(previous => editingId
        ? previous.map(r => r._id === editingId ? data.review : r)
        : [data.review, ...previous])
      resetForm(); setMessage(data.message)
    } catch (err) { setError(err.message) }
    finally { setSaving(false) }
  }

  async function remove(id) {
    if (!window.confirm('Delete your review?')) return
    setError(''); setMessage(''); setSaving(true)
    try {
      const data = await request('/' + id, { method: 'DELETE', headers: { Authorization: 'Bearer ' + token } })
      setReviews(previous => previous.filter(r => r._id !== id))
      if (editingId === id) resetForm()
      setMessage(data.message)
    } catch (err) { setError(err.message) }
    finally { setSaving(false) }
  }

  return (
    <section className="book-reviews">
      <button type="button" onClick={onBack}>Back to Books</button>
      <h2>{book.title}</h2>
      <p>By {book.author}</p>
      <h3>Customer Reviews</h3>
      <p>{average ? average + ' / 5 · ' + reviews.length + ' review(s)' : 'No ratings yet'}</p>
      {error && <p role="alert" className="review-error">{error}</p>}
      {message && <p role="status" className="review-success">{message}</p>}
      {loading ? <p>Loading reviews...</p> : <>
        {reviews.length === 0 && <p>Be the first to review this book.</p>}
        {reviews.map(review => <article className="review-card" key={review._id}>
          <strong>{review.userId?.name || 'Customer'}</strong>
          <div className="review-stars" aria-label={review.rating + ' out of 5 stars'}>
            {'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}
          </div>
          <p className="review-comment">{review.comment}</p>
          <small>{new Date(review.createdAt).toLocaleDateString()}</small>
          {token && review.userId?._id === userId && <div className="review-actions">
            <button type="button" disabled={saving} onClick={() => {
              setEditingId(review._id); setRating(review.rating); setComment(review.comment)
              setError(''); setMessage('')
            }}>Edit</button>
            <button type="button" disabled={saving} onClick={() => remove(review._id)}>Delete</button>
          </div>}
        </article>)}
        {!token ? <p>Please <button type="button" onClick={onLogin}>Login</button> to write a review.</p>
          : (!ownReview || editingId) ? <form onSubmit={submit}>
            <h3>{editingId ? 'Edit your review' : 'Write a review'}</h3>
            <div className="rating-picker" role="group" aria-label="Choose a rating">
              {[1, 2, 3, 4, 5].map(value => <button key={value} type="button" disabled={saving}
                aria-label={value + ' stars'} aria-pressed={rating === value} onClick={() => setRating(value)}>
                {value <= rating ? '★' : '☆'}
              </button>)}
            </div>
            <label htmlFor="review-comment">Your comment</label>
            <textarea id="review-comment" value={comment} onChange={e => setComment(e.target.value)}
              rows={4} maxLength={2000} required disabled={saving} />
            <button type="submit" disabled={saving || !rating || !comment.trim()}>
              {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Submit Review'}
            </button>
            {editingId && <button type="button" disabled={saving} onClick={resetForm}>Cancel</button>}
          </form> : <p>You have reviewed this book. You can edit or delete your review above.</p>}
        <button type="button" disabled={saving} onClick={() => {
          setLoading(true); setError(''); setReload(value => value + 1)
        }}>Refresh Reviews</button>
      </>}
    </section>
  )
}
