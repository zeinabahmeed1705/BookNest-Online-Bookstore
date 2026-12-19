import { useEffect, useRef, useState } from 'react'
import './BookReviews.css'
import useAutoHide from './useAutoHide'

const API = (import.meta.env.VITE_API_URL || 'http://localhost:3000') + '/api/reviews'

async function request(path, options = {}) {
  const response = await fetch(API + path, options)
  const data = await response.json()
  if (!response.ok) throw new Error(data.message || 'Review request failed.')
  return data
}

// userId is for display only; ownership is always verified by the backend.
// The session cookie identifies the user on requests.
export default function BookReviews({ book, isLoggedIn, userId, onBack, onLogin }) {
  const [reviews, setReviews] = useState([])
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')
  const [editingId, setEditingId] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [reload, setReload] = useState(0)
  const [fieldErrors, setFieldErrors] = useState({}) // { rating?, comment? }
  const ratingRef = useRef(null)
  const commentRef = useRef(null)
  useAutoHide(message, () => setMessage(''))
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

  function resetForm() { setRating(0); setComment(''); setEditingId(null); setFieldErrors({}) }

  async function submit(event) {
    event.preventDefault()
    setError(''); setMessage('')
    // Show every missing field at once and focus the first one
    const errors = {}
    if (!rating) errors.rating = 'Please select a rating'
    if (!comment.trim()) errors.comment = 'Please enter a comment'
    setFieldErrors(errors)
    if (errors.rating) { ratingRef.current?.querySelector('button')?.focus(); return }
    if (errors.comment) { commentRef.current?.focus(); return }
    setSaving(true)
    try {
      const data = await request(editingId ? '/' + editingId : '', {
        method: editingId ? 'PUT' : 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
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
      const data = await request('/' + id, { method: 'DELETE', credentials: 'include' })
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
          {isLoggedIn && review.userId?._id === userId && <div className="review-actions">
            <button type="button" disabled={saving} onClick={() => {
              setEditingId(review._id); setRating(review.rating); setComment(review.comment)
              setError(''); setMessage('')
            }}>Edit</button>
            <button type="button" disabled={saving} onClick={() => remove(review._id)}>Delete</button>
          </div>}
        </article>)}
        {!isLoggedIn ? <p>Please <button type="button" onClick={onLogin}>Login</button> to write a review.</p>
          : (!ownReview || editingId) ? <form onSubmit={submit} noValidate>
            <h3>{editingId ? 'Edit your review' : 'Write a review'}</h3>
            <div className="rating-picker" role="group" aria-label="Choose a rating" ref={ratingRef}
              aria-describedby={fieldErrors.rating ? 'rating-error' : undefined}>
              {[1, 2, 3, 4, 5].map(value => <button key={value} type="button" disabled={saving}
                aria-label={value + ' stars'} aria-pressed={rating === value}
                onClick={() => { setRating(value); setFieldErrors(previous => ({ ...previous, rating: undefined })) }}>
                {value <= rating ? '★' : '☆'}
              </button>)}
            </div>
            {fieldErrors.rating && <p id="rating-error" role="alert" className="review-error">{fieldErrors.rating}</p>}
            <label htmlFor="review-comment">Your comment</label>
            <textarea id="review-comment" ref={commentRef} value={comment}
              onChange={e => { setComment(e.target.value); setFieldErrors(previous => ({ ...previous, comment: undefined })) }}
              rows={4} maxLength={2000} required disabled={saving}
              aria-invalid={fieldErrors.comment ? 'true' : undefined}
              aria-describedby={fieldErrors.comment ? 'comment-error' : undefined} />
            {fieldErrors.comment && <p id="comment-error" role="alert" className="review-error">{fieldErrors.comment}</p>}
            <button type="submit" disabled={saving}>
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
