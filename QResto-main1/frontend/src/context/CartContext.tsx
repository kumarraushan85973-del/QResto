import React, { useCallback, useEffect, useState } from 'react';
import type { Dish } from '../types';
import { CartContext, type CartEntry } from './useCart';

export function CartProvider({
  storageKey,
  children,
}: {
  storageKey: string;
  children: React.ReactNode;
}) {
  const [items, setItems] = useState<CartEntry[]>(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(items));
    } catch {
      // ignore storage errors
    }
  }, [items, storageKey]);

  const addItem = useCallback((dish: Dish) => {
    if (dish.availability === 'UNAVAILABLE' || dish.stockQuantity <= 0) return;
    setItems((prev) => {
      const existing = prev.find((e) => e.dish.dishId === dish.dishId);
      if (existing) {
        const nextQty = Math.min(dish.stockQuantity, existing.quantity + 1);
        return prev.map((e) =>
          e.dish.dishId === dish.dishId ? { dish, quantity: nextQty } : e
        );
      }
      return [...prev, { dish, quantity: 1 }];
    });
  }, []);

  const updateQuantity = useCallback((dishId: string, quantity: number) => {
    if (quantity <= 0) {
      setItems((prev) => prev.filter((e) => e.dish.dishId !== dishId));
      return;
    }
    setItems((prev) =>
      prev.map((e) => {
        if (e.dish.dishId !== dishId) return e;
        const clamped = Math.min(e.dish.stockQuantity || 99, quantity);
        return { ...e, quantity: clamped };
      })
    );
  }, []);

  const removeItem = useCallback((dishId: string) => {
    setItems((prev) => prev.filter((e) => e.dish.dishId !== dishId));
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
  }, []);

  const syncWithLiveDishes = useCallback((dishes: Dish[]) => {
    const map = new Map(dishes.map((d) => [d.dishId, d]));
    setItems((prev) => {
      let changed = false;
      const next: CartEntry[] = [];
      for (const entry of prev) {
        const live = map.get(entry.dish.dishId);
        if (!live || live.availability === 'UNAVAILABLE' || live.stockQuantity <= 0) {
          changed = true;
          continue;
        }
        const qty = Math.min(entry.quantity, live.stockQuantity);
        if (
          qty !== entry.quantity ||
          live.price !== entry.dish.price ||
          live.name !== entry.dish.name ||
          live.availability !== entry.dish.availability ||
          live.stockQuantity !== entry.dish.stockQuantity
        ) {
          changed = true;
        }
        next.push({ dish: live, quantity: qty });
      }
      return changed ? next : prev;
    });
  }, []);

  const totalItems = items.reduce((sum, e) => sum + e.quantity, 0);
  const subtotal = items.reduce((sum, e) => sum + e.dish.price * e.quantity, 0);

  return (
    <CartContext.Provider
      value={{
        items,
        totalItems,
        subtotal,
        addItem,
        updateQuantity,
        removeItem,
        clearCart,
        syncWithLiveDishes,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}
