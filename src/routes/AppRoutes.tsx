import { Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { AppLayout } from '@/components/layout/AppLayout';
import { LoginPage } from '@/pages/auth/LoginPage';
import { ForgotPasswordPage } from '@/pages/auth/ForgotPasswordPage';
import { ResetPasswordPage } from '@/pages/auth/ResetPasswordPage';
import { PublicQueuePage } from '@/pages/PublicQueuePage';
import { DashboardPage } from '@/pages/DashboardPage';
import { ProductsPage } from '@/pages/ProductsPage';
import { CategoriesPage } from '@/pages/CategoriesPage';
import { CustomersPage } from '@/pages/CustomersPage';
import { TablesPage } from '@/pages/TablesPage';
import { OrdersPage } from '@/pages/OrdersPage';
import { WaiterPage } from '@/pages/WaiterPage';
import { KitchenPage } from '@/pages/KitchenPage';
import { ReservationsPage } from '@/pages/ReservationsPage';
import { QueuePage } from '@/pages/QueuePage';
import MessagesPage from '@/pages/MessagesPage';
import NotificationsPage from '@/pages/NotificationsPage';
import { CashPage } from '@/pages/CashPage';
import { PaymentsPage } from '@/pages/PaymentsPage';
import { ReportsPage } from '@/pages/ReportsPage';
import { UsersPage } from '@/pages/UsersPage';

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/queue-display" element={<PublicQueuePage />} />

      <Route element={<ProtectedRoute><AppLayout /></ProtectedRoute>}>
        <Route path="/app/dashboard" element={<DashboardPage />} />
        <Route path="/app/products" element={<ProductsPage />} />
        <Route path="/app/categories" element={<CategoriesPage />} />
        <Route path="/app/customers" element={<CustomersPage />} />
        <Route path="/app/tables" element={<TablesPage />} />
        <Route path="/app/orders" element={<OrdersPage />} />
        <Route path="/app/waiter" element={<ProtectedRoute roles={["admin", "supervisor", "waiter"]}><WaiterPage /></ProtectedRoute>} />
        <Route path="/app/kitchen" element={<ProtectedRoute roles={["admin", "supervisor", "cook"]}><KitchenPage /></ProtectedRoute>} />
        <Route path="/app/reservations" element={<ReservationsPage />} />
        <Route path="/app/queue" element={<ProtectedRoute roles={["admin", "supervisor", "waiter"]}><QueuePage /></ProtectedRoute>} />
        <Route path="/app/messages" element={<MessagesPage />} />
        <Route path="/app/notifications" element={<NotificationsPage />} />
        <Route path="/app/cash" element={<CashPage />} />
        <Route path="/app/payments" element={<PaymentsPage />} />
        <Route path="/app/reports" element={<ProtectedRoute roles={["admin", "supervisor"]}><ReportsPage /></ProtectedRoute>} />
        <Route path="/app/users" element={<ProtectedRoute roles={["admin"]}><UsersPage /></ProtectedRoute>} />
      </Route>

      <Route path="/" element={<Navigate to="/app/dashboard" replace />} />
      <Route path="*" element={<Navigate to="/app/dashboard" replace />} />
    </Routes>
  );
}
