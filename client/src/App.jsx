import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './context/AuthContext.jsx';
import AppLayout from './layouts/AppLayout.jsx';
import {
  ProtectedRoute,
  PublicOnlyRoute,
  RoleRoute,
} from './components/ProtectedRoute.jsx';
import { LoadingState } from './components/States.jsx';
import LoginPage from './pages/LoginPage.jsx';
import RegisterPage from './pages/RegisterPage.jsx';
import ForgotPasswordPage from './pages/ForgotPasswordPage.jsx';
import ResetPasswordPage from './pages/ResetPasswordPage.jsx';
import DisplayBoardPage from './pages/DisplayBoardPage.jsx';
import ProfilePage from './pages/ProfilePage.jsx';
import CustomerDashboard from './pages/customer/CustomerDashboard.jsx';
import CustomerServicesPage from './pages/customer/CustomerServicesPage.jsx';
import CustomerAppointmentsPage from './pages/customer/CustomerAppointmentsPage.jsx';
import StaffDashboard from './pages/staff/StaffDashboard.jsx';
import StaffQueuePage from './pages/staff/StaffQueuePage.jsx';
import StaffHistoryPage from './pages/staff/StaffHistoryPage.jsx';
import StaffLeavePage from './pages/staff/StaffLeavePage.jsx';
import StaffAttendancePage from './pages/staff/StaffAttendancePage.jsx';
import StaffSalaryPage from './pages/staff/StaffSalaryPage.jsx';
import AdminDashboard from './pages/admin/AdminDashboard.jsx';
import AdminServicesPage from './pages/admin/AdminServicesPage.jsx';
import AdminStaffPage from './pages/admin/AdminStaffPage.jsx';
import AdminStaffDetailPage from './pages/admin/AdminStaffDetailPage.jsx';
import AdminAttendancePage from './pages/admin/AdminAttendancePage.jsx';
import AdminSalariesPage from './pages/admin/AdminSalariesPage.jsx';
import AdminAppointmentsPage from './pages/admin/AdminAppointmentsPage.jsx';
import AdminAuditPage from './pages/admin/AdminAuditPage.jsx';
import AdminRatingsPage from './pages/admin/AdminRatingsPage.jsx';
import AdminCustomersPage from './pages/admin/AdminCustomersPage.jsx';
import AdminSettingsPage from './pages/admin/AdminSettingsPage.jsx';
import ReceptionDashboard from './pages/reception/ReceptionDashboard.jsx';
import ReceptionLeavesPage from './pages/reception/ReceptionLeavesPage.jsx';
import ReceptionVisitorsPage from './pages/reception/ReceptionVisitorsPage.jsx';
import MyRatingsPage from './pages/MyRatingsPage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';
import { getDashboardPath } from './utils/format.js';

const AdminAnalyticsPage = lazy(() => import('./pages/admin/AdminAnalyticsPage.jsx'));

function RootRedirect() {
  const { user, isAuthenticated, loading } = useAuth();
  if (loading) return null;
  if (!isAuthenticated || !user) return <Navigate to="/login" replace />;
  return <Navigate to={getDashboardPath(user.role)} replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<RootRedirect />} />
      <Route path="/display" element={<DisplayBoardPage />} />
      <Route
        path="/login"
        element={
          <PublicOnlyRoute>
            <LoginPage />
          </PublicOnlyRoute>
        }
      />
      <Route
        path="/register"
        element={
          <PublicOnlyRoute>
            <RegisterPage />
          </PublicOnlyRoute>
        }
      />
      <Route
        path="/forgot-password"
        element={
          <PublicOnlyRoute>
            <ForgotPasswordPage />
          </PublicOnlyRoute>
        }
      />
      <Route
        path="/reset-password"
        element={
          <PublicOnlyRoute>
            <ResetPasswordPage />
          </PublicOnlyRoute>
        }
      />

      <Route
        element={
          <ProtectedRoute>
            <AppLayout />
          </ProtectedRoute>
        }
      >
        {/* Customer routes */}
        <Route
          path="/customer/dashboard"
          element={
            <RoleRoute allowedRoles={['customer']}>
              <CustomerDashboard />
            </RoleRoute>
          }
        />
        <Route
          path="/customer/services"
          element={
            <RoleRoute allowedRoles={['customer']}>
              <CustomerServicesPage />
            </RoleRoute>
          }
        />
        <Route
          path="/customer/appointments"
          element={
            <RoleRoute allowedRoles={['customer']}>
              <CustomerAppointmentsPage />
            </RoleRoute>
          }
        />
        <Route
          path="/customer/profile"
          element={
            <RoleRoute allowedRoles={['customer']}>
              <ProfilePage />
            </RoleRoute>
          }
        />

        {/* Staff routes */}
        <Route
          path="/staff/dashboard"
          element={
            <RoleRoute allowedRoles={['staff']}>
              <StaffDashboard />
            </RoleRoute>
          }
        />
        <Route
          path="/staff/queue"
          element={
            <RoleRoute allowedRoles={['staff']}>
              <StaffQueuePage />
            </RoleRoute>
          }
        />
        <Route
          path="/staff/history"
          element={
            <RoleRoute allowedRoles={['staff']}>
              <StaffHistoryPage />
            </RoleRoute>
          }
        />
        <Route
          path="/staff/leave"
          element={
            <RoleRoute allowedRoles={['staff']}>
              <StaffLeavePage />
            </RoleRoute>
          }
        />
        <Route
          path="/staff/attendance"
          element={
            <RoleRoute allowedRoles={['staff']}>
              <StaffAttendancePage />
            </RoleRoute>
          }
        />
        <Route
          path="/staff/salary"
          element={
            <RoleRoute allowedRoles={['staff']}>
              <StaffSalaryPage />
            </RoleRoute>
          }
        />
        <Route
          path="/staff/ratings"
          element={
            <RoleRoute allowedRoles={['staff']}>
              <MyRatingsPage />
            </RoleRoute>
          }
        />
        <Route
          path="/staff/profile"
          element={
            <RoleRoute allowedRoles={['staff']}>
              <ProfilePage />
            </RoleRoute>
          }
        />

        {/* Receptionist (Front Desk) routes */}
        <Route
          path="/reception/dashboard"
          element={
            <RoleRoute allowedRoles={['receptionist']}>
              <ReceptionDashboard />
            </RoleRoute>
          }
        />
        <Route
          path="/reception/attendance"
          element={
            <RoleRoute allowedRoles={['receptionist']}>
              <AdminAttendancePage />
            </RoleRoute>
          }
        />
        <Route
          path="/reception/leaves"
          element={
            <RoleRoute allowedRoles={['receptionist']}>
              <ReceptionLeavesPage />
            </RoleRoute>
          }
        />
        <Route
          path="/reception/visitors"
          element={
            <RoleRoute allowedRoles={['receptionist']}>
              <ReceptionVisitorsPage />
            </RoleRoute>
          }
        />
        <Route
          path="/reception/my-leave"
          element={
            <RoleRoute allowedRoles={['receptionist']}>
              <StaffLeavePage />
            </RoleRoute>
          }
        />
        <Route
          path="/reception/my-attendance"
          element={
            <RoleRoute allowedRoles={['receptionist']}>
              <StaffAttendancePage />
            </RoleRoute>
          }
        />
        <Route
          path="/reception/my-salary"
          element={
            <RoleRoute allowedRoles={['receptionist']}>
              <StaffSalaryPage />
            </RoleRoute>
          }
        />
        <Route
          path="/reception/ratings"
          element={
            <RoleRoute allowedRoles={['receptionist']}>
              <MyRatingsPage />
            </RoleRoute>
          }
        />
        <Route
          path="/reception/profile"
          element={
            <RoleRoute allowedRoles={['receptionist']}>
              <ProfilePage />
            </RoleRoute>
          }
        />

        {/* Admin routes */}
        <Route
          path="/admin/dashboard"
          element={
            <RoleRoute allowedRoles={['admin']}>
              <AdminDashboard />
            </RoleRoute>
          }
        />
        <Route
          path="/admin/services"
          element={
            <RoleRoute allowedRoles={['admin']}>
              <AdminServicesPage />
            </RoleRoute>
          }
        />
        <Route
          path="/admin/staff"
          element={
            <RoleRoute allowedRoles={['admin']}>
              <AdminStaffPage />
            </RoleRoute>
          }
        />
        <Route
          path="/admin/customers"
          element={
            <RoleRoute allowedRoles={['admin']}>
              <AdminCustomersPage />
            </RoleRoute>
          }
        />
        <Route
          path="/admin/settings"
          element={
            <RoleRoute allowedRoles={['admin']}>
              <AdminSettingsPage />
            </RoleRoute>
          }
        />
        <Route
          path="/admin/staff/:id"
          element={
            <RoleRoute allowedRoles={['admin']}>
              <AdminStaffDetailPage />
            </RoleRoute>
          }
        />
        <Route
          path="/admin/attendance"
          element={
            <RoleRoute allowedRoles={['admin']}>
              <AdminAttendancePage />
            </RoleRoute>
          }
        />
        <Route
          path="/admin/salaries"
          element={
            <RoleRoute allowedRoles={['admin']}>
              <AdminSalariesPage />
            </RoleRoute>
          }
        />
        <Route
          path="/admin/appointments"
          element={
            <RoleRoute allowedRoles={['admin']}>
              <AdminAppointmentsPage />
            </RoleRoute>
          }
        />
        <Route
          path="/admin/analytics"
          element={
            <RoleRoute allowedRoles={['admin']}>
              <Suspense fallback={<LoadingState message="Loading analytics charts..." />}>
                <AdminAnalyticsPage />
              </Suspense>
            </RoleRoute>
          }
        />
        <Route
          path="/admin/ratings"
          element={
            <RoleRoute allowedRoles={['admin']}>
              <AdminRatingsPage />
            </RoleRoute>
          }
        />
        <Route
          path="/admin/audit"
          element={
            <RoleRoute allowedRoles={['admin']}>
              <AdminAuditPage />
            </RoleRoute>
          }
        />
        <Route
          path="/admin/profile"
          element={
            <RoleRoute allowedRoles={['admin']}>
              <ProfilePage />
            </RoleRoute>
          }
        />
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
