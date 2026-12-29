import { z } from 'zod';
import { MAX_CART_ITEM_QTY } from '../../domain/cart.entity.js';

const qtySchema = z
  .number()
  .int()
  .min(1)
  .max(MAX_CART_ITEM_QTY, `Количество: 1–${MAX_CART_ITEM_QTY}`);

export const addCartItemSchema = z.object({
  variantId: z.string().trim().min(1).max(100),
  qty: qtySchema,
});

export type AddCartItemBody = z.infer<typeof addCartItemSchema>;

export const updateCartItemSchema = z.object({
  qty: qtySchema,
});

export type UpdateCartItemBody = z.infer<typeof updateCartItemSchema>;

/** Подтверждение новых цен (`E-04`): без `itemIds` подтверждаются все позиции. */
export const confirmPricesSchema = z.object({
  itemIds: z.array(z.string().trim().min(1).max(100)).max(100).optional(),
});

export type ConfirmPricesBody = z.infer<typeof confirmPricesSchema>;