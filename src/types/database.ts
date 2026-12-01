export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type AppRole = 'admin' | 'supervisor' | 'waiter' | 'cook' | 'cashier';
export type TableStatus = 'available' | 'occupied' | 'reserved' | 'cleaning';
export type OrderStatus = 'pending' | 'confirmed' | 'preparing' | 'ready' | 'delivered' | 'cancelled';
export type ReservationStatus = 'pending' | 'confirmed' | 'in_progress' | 'finished' | 'cancelled';
export type TurnStatus = 'waiting' | 'called' | 'attending' | 'attended' | 'cancelled' | 'absent';
export type PaymentMethod = 'cash' | 'card' | 'transfer' | 'wallet';
export type PaymentStatus = 'pending' | 'completed' | 'refunded';

export interface Profile {
  id: string;
  full_name: string;
  email: string | null;
  avatar_url: string | null;
  phone: string | null;
  role: AppRole;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Role {
  id: string;
  name: AppRole;
  description: string | null;
  created_at: string;
}

export interface Permission {
  id: string;
  key: string;
  description: string | null;
  created_at: string;
}

export interface Category {
  id: string;
  name: string;
  description: string | null;
  image_url: string | null;
  icon: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Product {
  id: string;
  category_id: string | null;
  name: string;
  description: string | null;
  price: number;
  image_url: string | null;
  available: boolean;
  prep_minutes: number;
  created_at: string;
  updated_at: string;
  category?: Pick<Category, 'id' | 'name'> | null;
}

export interface RestaurantTable {
  id: string;
  number: number;
  capacity: number;
  location: string;
  status: TableStatus;
  waiter_id: string | null;
  current_order_id: string | null;
  created_at: string;
  updated_at: string;
  waiter?: Pick<Profile, 'id' | 'full_name'> | null;
}

export interface Customer {
  id: string;
  first_name: string;
  last_name: string;
  document: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  created_at: string;
  updated_at: string;
}

export interface Reservation {
  id: string;
  customer_id: string | null;
  people: number;
  reserved_at: string;
  table_id: string | null;
  notes: string | null;
  status: ReservationStatus;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  customer?: Customer | null;
  table?: Pick<RestaurantTable, 'id' | 'number'> | null;
}

export interface Order {
  id: string;
  order_number: number;
  customer_id: string | null;
  table_id: string | null;
  waiter_id: string | null;
  status: OrderStatus;
  notes: string | null;
  subtotal: number;
  total: number;
  bill_requested: boolean;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  customer?: Pick<Customer, 'id' | 'first_name' | 'last_name'> | null;
  table?: Pick<RestaurantTable, 'id' | 'number'> | null;
  waiter?: Pick<Profile, 'id' | 'full_name'> | null;
  items?: OrderItem[];
}

export interface OrderItem {
  id: string;
  order_id: string;
  product_id: string;
  quantity: number;
  unit_price: number;
  notes: string | null;
  created_at: string;
  product?: Pick<Product, 'id' | 'name' | 'image_url'> | null;
}

export interface OrderStatusHistory {
  id: string;
  order_id: string;
  from_status: OrderStatus | null;
  to_status: OrderStatus;
  reason: string | null;
  changed_by: string | null;
  created_at: string;
  profile?: Pick<Profile, 'id' | 'full_name'> | null;
}

export interface Payment {
  id: string;
  order_id: string;
  amount: number;
  method: PaymentMethod;
  status: PaymentStatus;
  cash_register_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  order?: Pick<Order, 'id' | 'order_number' | 'total'> | null;
}

export interface CashRegister {
  id: string;
  opened_by: string;
  opened_at: string;
  initial_amount: number;
  closed_by: string | null;
  closed_at: string | null;
  expected_amount: number | null;
  actual_amount: number | null;
  difference: number | null;
  status: 'open' | 'closed';
  created_at: string;
  updated_at: string;
  opener?: Pick<Profile, 'id' | 'full_name'> | null;
}

export interface CashMovement {
  id: string;
  cash_register_id: string;
  type: 'income' | 'expense';
  amount: number;
  concept: string;
  created_by: string | null;
  created_at: string;
}

export interface Conversation {
  id: string;
  name: string | null;
  is_group: boolean;
  created_by: string | null;
  created_at: string;
  last_message?: string | null;
  last_message_at?: string | null;
  unread_count?: number;
  members?: Pick<Profile, 'id' | 'full_name' | 'avatar_url' | 'role'>[];
}

export interface ConversationMember {
  conversation_id: string;
  user_id: string;
  last_read_at: string | null;
  joined_at: string;
}

export interface Message {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  created_at: string;
  sender?: Pick<Profile, 'id' | 'full_name' | 'avatar_url'> | null;
}

export interface QueueTurn {
  id: string;
  turn_number: number;
  service: string;
  customer_name: string | null;
  people: number;
  status: TurnStatus;
  table_id: string | null;
  called_at: string | null;
  attended_at: string | null;
  created_at: string;
  updated_at: string;
  table?: Pick<RestaurantTable, 'id' | 'number'> | null;
}

export interface QueueCounter {
  id: string;
  service: string;
  prefix: string;
  current_number: number;
  reset_date: string;
  updated_at: string;
}

export interface AppNotification {
  id: string;
  user_id: string | null;
  title: string;
  body: string;
  type: string;
  data: Json;
  read_at: string | null;
  created_at: string;
}

export interface DashboardStats {
  salesToday: number;
  totalRevenue: number;
  ordersToday: number;
  pendingOrders: number;
  occupiedTables: number;
  availableTables: number;
  reservationsToday: number;
  customersServed: number;
  topProducts: { name: string; quantity: number; revenue: number }[];
  paymentMethods: { method: string; total: number }[];
  salesByDay: { day: string; total: number }[];
  recentActivity: Order[];
}

export interface OrderCartItem {
  product_id: string;
  name: string;
  quantity: number;
  unit_price: number;
  notes?: string;
}
