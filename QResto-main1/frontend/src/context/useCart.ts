import { createContext, useContext } from 'react';
import type { Dish } from '../types';

export interface CartEntry {
  dish: Dish;
  quantity: number;
}

export interface CartContextValue {
  items: CartEntry[];
  totalItems: number;
  subtotal: number;
  addItem: (dish: Dish) => void;
  updateQuantity: (dishId: string, quantity: number) => void;
  removeItem: (dishId: string) => void;
  clearCart: () => void;
  syncWithLiveDishes: (dishes: Dish[]) => void;
}

export const CartContext = createContext<CartContextValue | null>(null);

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside CartProvider');
  return ctx;
}
