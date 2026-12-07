
import { useEffect, useState } from "react";
import "./OrderManagement.css";

const API_URL = "http://localhost:3000/api/orders";

function OrderManagement({ cartItems = [], token, onOrderPlaced }) {
  const [orders, setOrders] = useState([]);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [placing, setPlacing] = useState(false);

  const authToken = token || localStorage.getItem("token");

  const fetchOrders = async () => {
    if (!authToken) return;

    try {
      const response = await fetch(API_URL, {
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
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

      const items = cartItems.map((item) => ({
        book: item.book._id || item.book,
        quantity: item.quantity,
      }));

      const response = await fetch(API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ items }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message);
      }

      setMessage("Order placed successfully!");
      await fetchOrders();

      if (onOrderPlaced) {
        onOrderPlaced();
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setPlacing(false);
    }
  };

  const viewOrderDetails = async (id) => {
    try {
      setError("");

      const response = await fetch(`${API_URL}/${id}`, {
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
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
        <p className="order-success">{message}</p>
      )}

      {error && (
        <p className="order-error">{error}</p>
      )}

      {!authToken && (
        <p>Please log in to manage your orders.</p>
      )}

      <div className="order-checkout">
        <h3>Place an Order</h3>

        <p>Books in cart: {cartItems.length}</p>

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
            <h4>Order #{order._id.slice(-6)}</h4>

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
          </div>
        ))
      )}

      {selectedOrder && (
        <div className="order-details">
          <h3>Order Details</h3>

          <p>Order ID: {selectedOrder._id}</p>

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
