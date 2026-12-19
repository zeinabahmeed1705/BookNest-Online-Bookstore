
import { useEffect, useState } from "react";
import "./OrderManagement.css";
import useAutoHide from "./useAutoHide";

const API_URL = "http://localhost:3000/api/orders";

// Readable order number; older orders fall back to a short ID code
const orderLabel = (order) =>
  order.orderNumber
    ? `#${order.orderNumber}`
    : `#${order._id.slice(-6).toUpperCase()}`;

function OrderManagement({
  cartItems = [],
  isLoggedIn,
  onOrderPlaced,
  onOrderCancelled,
}) {
  const [orders, setOrders] = useState([]);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [placing, setPlacing] = useState(false);
  const [cancellingId, setCancellingId] = useState(null);

  // Success messages disappear after about 4 seconds
  useAutoHide(message, () => setMessage(""));

  // Copies in the cart
  const cartCount = cartItems.reduce(
    (sum, item) => sum + (item.quantity || 0),
    0
  );

  // The session cookie identifies the user
  const authToken = isLoggedIn;

  const fetchOrders = async () => {
    if (!authToken) return;

    try {
      const response = await fetch(API_URL, {
        credentials: "include",
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message);
      }

      setOrders(data);
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => {
    fetchOrders();
  }, [authToken]);

  const placeOrder = async () => {
    setError("");
    setMessage("");

    if (!authToken) {
      setError("Please log in first.");
      return;
    }

    if (cartItems.length === 0) {
      setError("Your cart is empty.");
      return;
    }

    try {
      setPlacing(true);

      // The server orders what's in your cart, checking stock as it goes
      const response = await fetch(API_URL, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({}),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Could not place your order.");
      }

      setMessage(`Order ${orderLabel(data)} placed successfully!`);
      await fetchOrders();

      // Refresh the cart count and book stock
      if (onOrderPlaced) {
        await onOrderPlaced();
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setPlacing(false);
    }
  };

  // Cancel a pending order; the server puts the stock back
  const cancelOrder = async (order) => {
    if (!window.confirm(`Cancel order ${orderLabel(order)}?`)) {
      return;
    }

    setError("");
    setMessage("");
    setCancellingId(order._id);

    try {
      const response = await fetch(`${API_URL}/${order._id}/cancel`, {
        method: "POST",
        credentials: "include",
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Could not cancel the order.");
      }

      setOrders((previous) =>
        previous.map((item) => (item._id === data._id ? data : item))
      );
      setSelectedOrder((previous) =>
        previous && previous._id === data._id ? data : previous
      );
      setMessage(`Order ${orderLabel(data)} cancelled.`);

      if (onOrderCancelled) {
        await onOrderCancelled();
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setCancellingId(null);
    }
  };

  const viewOrderDetails = async (id) => {
    try {
      setError("");
      setMessage("");

      const response = await fetch(`${API_URL}/${id}`, {
        credentials: "include",
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message);
      }

      setSelectedOrder(data);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <section className="order-management">
      <h2>Order Management</h2>

      {message && (
        <p role="status" className="order-success">{message}</p>
      )}

      {error && (
        <p role="alert" className="order-error">{error}</p>
      )}

      {!authToken && (
        <p>Please log in to manage your orders.</p>
      )}

      <div className="order-checkout">
        <h3>Place an Order</h3>

        <p>Books in cart: {cartCount}</p>

        {cartItems.length === 0 && (
          <p>Your cart is empty. Add some books before ordering.</p>
        )}

        <button
          onClick={placeOrder}
          disabled={placing || !authToken || cartItems.length === 0}
        >
          {placing ? "Placing Order..." : "Place Order"}
        </button>
      </div>

      <h3>My Orders</h3>

      {orders.length === 0 ? (
        <p>No orders yet.</p>
      ) : (
        orders.map((order) => (
          <div className="order-card" key={order._id}>
            <h4>Order {orderLabel(order)}</h4>

            <p>
              Date:{" "}
              {new Date(order.createdAt).toLocaleDateString()}
            </p>

            <p>Total: {order.totalPrice} EGP</p>

            <p>
              Status:{" "}
              <span className={`order-status ${order.status}`}>
                {order.status}
              </span>
            </p>

            <button onClick={() => viewOrderDetails(order._id)}>
              View Details
            </button>

            {order.status === "pending" && (
              <button
                className="order-cancel"
                onClick={() => cancelOrder(order)}
                disabled={cancellingId === order._id}
              >
                {cancellingId === order._id
                  ? "Cancelling…"
                  : "Cancel Order"}
              </button>
            )}
          </div>
        ))
      )}

      {selectedOrder && (
        <div className="order-details">
          <h3>Order Details</h3>

          <p>Order number: {orderLabel(selectedOrder)}</p>

          <p>
            Date:{" "}
            {new Date(selectedOrder.createdAt).toLocaleDateString()}
          </p>

          {selectedOrder.items.map((item, index) => (
            <div className="order-item" key={index}>
              <h4>{item.book?.title || "Book unavailable"}</h4>
              <p>Quantity: {item.quantity}</p>
              <p>Price: {item.price} EGP</p>
              <p>Subtotal: {item.price * item.quantity} EGP</p>
            </div>
          ))}

          <h4>Total: {selectedOrder.totalPrice} EGP</h4>
          <p>Status: {selectedOrder.status}</p>

          <button onClick={() => setSelectedOrder(null)}>
            Close Details
          </button>
        </div>
      )}
    </section>
  );
}

export default OrderManagement;
