import type { Category } from '../types/index.ts';

export const CATEGORIES: Record<Category, { label: string; icon: string; color: string }> = {
  food: { label: 'Food & Drink', icon: 'restaurant', color: '#F59E0B' },
  groceries: { label: 'Groceries', icon: 'cart', color: '#84CC16' },
  transport: { label: 'Transport', icon: 'car', color: '#3B82F6' },
  travel: { label: 'Travel', icon: 'airplane', color: '#06B6D4' },
  rent: { label: 'Rent', icon: 'home', color: '#8B5CF6' },
  utilities: { label: 'Utilities', icon: 'flash', color: '#EAB308' },
  entertainment: { label: 'Entertainment', icon: 'film', color: '#EC4899' },
  shopping: { label: 'Shopping', icon: 'bag-handle', color: '#F97316' },
  health: { label: 'Health', icon: 'medkit', color: '#10B981' },
  general: { label: 'General', icon: 'receipt', color: '#64748B' },
};

const KEYWORDS: [Category, string[]][] = [
  ['food', ['lunch', 'dinner', 'breakfast', 'cafe', 'coffee', 'restaurant', 'pizza', 'momo', 'drinks', 'beer', 'snack', 'food', 'brunch', 'tea', 'bar',
    'momos', 'chowmein', 'chaumin', 'khaja', 'chiya', 'thakali', 'dal', 'daal', 'bhat', 'bhaat', 'khana', 'sekuwa', 'samosa', 'chatpate']],
  ['groceries', ['grocery', 'groceries', 'supermarket', 'vegetables', 'milk', 'bhatbhateni', 'mart']],
  ['transport', ['taxi', 'uber', 'pathao', 'indrive', 'fuel', 'petrol', 'diesel', 'bus', 'parking', 'cab', 'metro', 'toll']],
  ['travel', ['flight', 'hotel', 'airbnb', 'trip', 'ticket', 'resort', 'hostel', 'visa', 'boat', 'boating', 'trek', 'trekking']],
  ['rent', ['rent', 'lease', 'deposit']],
  ['utilities', ['wifi', 'internet', 'electricity', 'water', 'gas', 'bill', 'phone', 'recharge', 'nea']],
  ['entertainment', ['movie', 'netflix', 'spotify', 'concert', 'game', 'party', 'cinema', 'paragliding', 'rafting']],
  ['shopping', ['shopping', 'clothes', 'shoes', 'amazon', 'daraz', 'gift']],
  ['health', ['medicine', 'doctor', 'pharmacy', 'gym', 'hospital']],
];

/** Keyword auto-detect: "Dinner at Thamel" -> food. Returns null when nothing matches. */
export function detectCategory(description: string): Category | null {
  const words = description.toLowerCase().split(/[^a-z]+/);
  for (const [cat, keys] of KEYWORDS) if (keys.some((k) => words.includes(k))) return cat;
  return null;
}
