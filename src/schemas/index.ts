import { z } from 'zod';

const optionalText = z.string().trim().max(1000).optional().or(z.literal(''));

export const categorySchema = z.object({
  name: z.string().trim().min(2, 'El nombre debe tener al menos 2 caracteres').max(80),
  description: optionalText,
  icon: optionalText,
  active: z.boolean(),
});

export const productSchema = z.object({
  name: z.string().trim().min(2, 'El nombre debe tener al menos 2 caracteres').max(120),
  description: optionalText,
  category_id: z.string().uuid().nullable(),
  price: z.coerce.number().positive('El precio debe ser mayor a 0').max(999999),
  prep_minutes: z.coerce.number().int().min(0).max(600),
  available: z.boolean(),
});

export const customerSchema = z.object({
  first_name: z.string().trim().min(2, 'Ingresa el nombre').max(80),
  last_name: z.string().trim().min(2, 'Ingresa los apellidos').max(80),
  document: z.string().trim().max(40).optional().or(z.literal('')),
  phone: z.string().trim().max(30).optional().or(z.literal('')),
  email: z.union([z.string().trim().email('Correo no válido'), z.literal('')]).optional(),
  address: optionalText,
});

export const tableSchema = z.object({
  number: z.coerce.number().int().positive('El número debe ser positivo').max(999),
  capacity: z.coerce.number().int().positive('La capacidad debe ser positiva').max(50),
  location: z.string().trim().min(2, 'Indica la ubicación').max(80),
  status: z.enum(['available', 'occupied', 'reserved', 'cleaning']),
  waiter_id: z.string().uuid().nullable(),
});

export const reservationSchema = z.object({
  customer_id: z.string().uuid().nullable(),
  people: z.coerce.number().int().positive('Debe haber al menos 1 persona').max(50),
  reserved_at: z.string().min(1, 'Selecciona fecha y hora'),
  table_id: z.string().uuid().nullable(),
  notes: optionalText,
  status: z.enum(['pending', 'confirmed', 'in_progress', 'finished', 'cancelled']),
});

export const orderSchema = z.object({
  customer_id: z.string().uuid().nullable(),
  table_id: z.string().uuid().nullable(),
  notes: optionalText,
  items: z.array(z.object({
    product_id: z.string().uuid(),
    quantity: z.coerce.number().int().positive().max(99),
    notes: optionalText,
  })).min(1, 'Agrega al menos un producto'),
});

export const paymentSchema = z.object({
  order_id: z.string().uuid(),
  amount: z.coerce.number().positive('El importe debe ser mayor a 0'),
  method: z.enum(['cash', 'card', 'transfer', 'wallet']),
});

export const cashMovementSchema = z.object({
  type: z.enum(['income', 'expense']),
  amount: z.coerce.number().positive('El importe debe ser mayor a 0'),
  concept: z.string().trim().min(2, 'Describe el movimiento').max(200),
});

export const cashOpeningSchema = z.object({
  initial_amount: z.coerce.number().min(0, 'El monto no puede ser negativo'),
});

export const cashClosingSchema = z.object({
  actual_amount: z.coerce.number().min(0, 'El monto no puede ser negativo'),
});

export const messageSchema = z.object({
  body: z.string().trim().min(1, 'Escribe un mensaje').max(2000),
});

export const conversationSchema = z.object({
  name: z.string().trim().max(80).optional().or(z.literal('')),
  member_ids: z.array(z.string().uuid()).min(1, 'Selecciona al menos un participante'),
});

export const turnSchema = z.object({
  customer_name: z.string().trim().max(80).optional().or(z.literal('')),
  people: z.coerce.number().int().positive().max(50),
  service: z.enum(['mesa', 'barra', 'para_llevar']),
});

export const profileSchema = z.object({
  full_name: z.string().trim().min(2, 'Ingresa el nombre').max(100),
  phone: z.string().trim().max(30).optional().or(z.literal('')),
  role: z.enum(['admin', 'supervisor', 'waiter', 'cook', 'cashier']),
  active: z.boolean(),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Correo no válido'),
  password: z.string().min(6, 'La contraseña debe tener al menos 6 caracteres'),
});

export const recoverSchema = z.object({
  email: z.string().trim().email('Correo no válido'),
});

export type CategoryForm = z.infer<typeof categorySchema>;
export type ProductForm = z.infer<typeof productSchema>;
export type CustomerForm = z.infer<typeof customerSchema>;
export type TableForm = z.infer<typeof tableSchema>;
export type ReservationForm = z.infer<typeof reservationSchema>;
export type OrderForm = z.infer<typeof orderSchema>;
export type PaymentForm = z.infer<typeof paymentSchema>;
export type CashMovementForm = z.infer<typeof cashMovementSchema>;
export type CashOpeningForm = z.infer<typeof cashOpeningSchema>;
export type CashClosingForm = z.infer<typeof cashClosingSchema>;
export type MessageForm = z.infer<typeof messageSchema>;
export type ConversationForm = z.infer<typeof conversationSchema>;
export type TurnForm = z.infer<typeof turnSchema>;
export type ProfileForm = z.infer<typeof profileSchema>;
export type LoginForm = z.infer<typeof loginSchema>;
export type RecoverForm = z.infer<typeof recoverSchema>;
