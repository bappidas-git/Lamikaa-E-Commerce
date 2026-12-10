import React, { createContext, useState, useContext, useEffect, useCallback } from "react";
import { useAuth } from "./AuthContext";
import apiService from "../services/api";
import { getErrorMessage, getRejectionMessage } from "../utils/errorMessage";
// Loaded on first use, not at mount: these providers wrap every route and
// sweetalert2 is 79 kB that nothing needs until a visitor acts (Prompt 38 —
// see src/utils/alerts.js).
import { fireAlert } from "../utils/alerts";

const OrderContext = createContext();

export const useOrder = () => {
  const context = useContext(OrderContext);
  if (!context) {
    throw new Error("useOrder must be used within an OrderProvider");
  }
  return context;
};

export const OrderProvider = ({ children }) => {
  const { user } = useAuth();
  const [orders, setOrders] = useState([]);
  const [currentOrder, setCurrentOrder] = useState(null);
  const [isLoading, setIsLoading] = useState(false);

  const loadUserOrders = useCallback(async () => {
    if (!user) return;

    try {
      setIsLoading(true);
      const userOrders = await apiService.orders.getByUserId(user.id);
      const list = Array.isArray(userOrders)
        ? userOrders
        : userOrders?.data || userOrders?.orders || [];
      // Sort by date, newest first
      const sortedOrders = [...list].sort(
        (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
      );
      setOrders(sortedOrders);
    } catch (error) {
      console.error("Error loading orders:", error);
    } finally {
      setIsLoading(false);
    }
  }, [user]);

  // Load user's orders when authenticated
  useEffect(() => {
    if (user) {
      loadUserOrders();
    } else {
      setOrders([]);
    }
  }, [user, loadUserOrders]);

  const createOrder = async (orderData) => {
    try {
      setIsLoading(true);

      // Orders carry the three status dimensions the rest of the app (Admin,
      // Order History, dashboards) reads — never a single legacy `status`.
      const order = {
        ...orderData,
        userId: user?.id ?? null,
        orderNumber: generateOrderNumber(),
        paymentStatus: orderData.paymentStatus || "pending",
        fulfillmentStatus: orderData.fulfillmentStatus || "unfulfilled",
        shippingStatus: orderData.shippingStatus || "pending",
        trackingNumber: orderData.trackingNumber ?? null,
        shiprocketOrderId: orderData.shiprocketOrderId ?? null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      // Save to API
      const savedOrder = await apiService.orders.create(order);

      // Update local state
      setOrders((prev) => [savedOrder, ...prev]);
      setCurrentOrder(savedOrder);

      return { success: true, order: savedOrder };
    } catch (error) {
      console.error("Error creating order:", error);

      // When the server REFUSED the order it says why — an item sold out, cash
      // on delivery is not available for this amount, a price changed — and
      // that is the sentence the shopper needs. Anything else (a 5xx, a dropped
      // connection) keeps the plain line. `reason` is handed back so Checkout's
      // own failure panel can say the same thing.
      const reason = getRejectionMessage(error);

      fireAlert({
        icon: "error",
        title: "Order Failed",
        text: reason || "There was an error processing your order. Please try again.",
      });

      return { success: false, error: getErrorMessage(error), reason };
    } finally {
      setIsLoading(false);
    }
  };

  const getOrderById = (orderId) => {
    return orders.find((order) => order.id === orderId || order.orderNumber === orderId);
  };

  const generateOrderNumber = () => {
    const timestamp = Date.now().toString(36).toUpperCase();
    const random = Math.random().toString(36).substring(2, 6).toUpperCase();
    return `ORD-${timestamp}-${random}`;
  };

  const value = {
    orders,
    currentOrder,
    isLoading,
    createOrder,
    loadUserOrders,
    getOrderById,
    setCurrentOrder,
  };

  return (
    <OrderContext.Provider value={value}>{children}</OrderContext.Provider>
  );
};
