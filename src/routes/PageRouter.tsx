import { Routes, Route, Navigate } from 'react-router-dom';
import { lazy } from 'react';
import { ProtectedRoute } from '../components/ProtectedRoute';
import { Home } from '../pages/Home';
import { Login } from '../pages/Login';
import { AcceptInvitation } from '../pages/AcceptInvitation';
import { AdminLayout } from '../workspaces/admin/AdminLayout';
import { SalonLayout } from '../workspaces/salon/SalonLayout';
import { CajaLayout } from '../workspaces/caja/CajaLayout';
import { ShiftRequired } from '../workspaces/caja/ShiftRequired';
import { Summary } from '../workspaces/admin/pages/Summary';
import { HomeRedirect, LegacyRedirect } from './redirects';
const StaffPage = lazy(() => import('../features/staff/StaffPage').then(module => ({ default: module.StaffPage })));
const AdminSales = lazy(() => import('../workspaces/admin/pages/Sales').then(module => ({ default: module.Sales })));
const AdminMenu = lazy(() => import('../workspaces/admin/pages/Menu').then(module => ({ default: module.Menu })));
const AdminFloor = lazy(() => import('../workspaces/admin/pages/Floor').then(module => ({ default: module.Floor })));
const Settings = lazy(() => import('../workspaces/admin/pages/Settings').then(module => ({ default: module.Settings })));
const Queue = lazy(() => import('../workspaces/caja/pages/Queue').then(module => ({ default: module.Queue })));
const Tickets = lazy(() => import('../workspaces/caja/pages/Tickets').then(module => ({ default: module.Tickets })));
const ShiftSales = lazy(() => import('../workspaces/caja/pages/ShiftSales').then(module => ({ default: module.ShiftSales })));
const Availability = lazy(() => import('../workspaces/caja/pages/Availability').then(module => ({ default: module.Availability })));
const Checkout = lazy(() => import('../workspaces/caja/pages/Checkout').then(module => ({ default: module.Checkout })));
const Shift = lazy(() => import('../workspaces/caja/pages/Shift').then(module => ({ default: module.Shift })));
const MyTables = lazy(() => import('../workspaces/salon/pages/MyTables').then(module => ({ default: module.MyTables })));
const Floor = lazy(() => import('../workspaces/salon/pages/Floor').then(module => ({ default: module.Floor })));
const OrderScreen = lazy(() => import('../workspaces/salon/pages/OrderScreen').then(module => ({ default: module.OrderScreen })));
const SalonMenu = lazy(() => import('../workspaces/salon/pages/Menu').then(module => ({ default: module.Menu })));

const legacyRoutes = ['/dashboard', '/mesas', '/mesas/:tableId', '/ventas', '/catalogo', '/catalogo/opciones', '/empleados'];

export const PageRouter = () => (
  <Routes>
    <Route path="/" element={<Home />} />
    <Route path="/login" element={<Login />} />
    <Route path="/aceptar-invitacion" element={<AcceptInvitation />} />
    <Route path="/inicio" element={<ProtectedRoute><HomeRedirect /></ProtectedRoute>} />

    <Route path="/admin" element={<ProtectedRoute workspace="admin"><AdminLayout /></ProtectedRoute>}>
      <Route index element={<Summary />} />
      <Route path="salon" element={<AdminFloor />} />
      <Route path="carta" element={<AdminMenu />} />
      <Route path="equipo" element={<StaffPage />} />
      <Route path="ventas" element={<AdminSales />} />
      <Route path="configuracion" element={<Settings />} />
      <Route path="*" element={<Navigate to="/admin" replace />} />
    </Route>

    <Route path="/salon" element={<ProtectedRoute workspace="salon"><SalonLayout /></ProtectedRoute>}>
      <Route index element={<MyTables />} />
      <Route path="mesas" element={<Floor />} />
      <Route path="mesas/:tableId" element={<OrderScreen />} />
      <Route path="carta" element={<SalonMenu />} />
      <Route path="*" element={<Navigate to="/salon" replace />} />
    </Route>

    <Route path="/caja" element={<ProtectedRoute workspace="caja"><CajaLayout /></ProtectedRoute>}>
      <Route element={<ShiftRequired />}>
        <Route index element={<Queue />} />
        <Route path="cobro/:orderId" element={<Checkout />} />
      </Route>
      <Route path="comandas" element={<Tickets />} />
      <Route path="turno" element={<Shift />} />
      <Route path="ventas" element={<ShiftSales />} />
      <Route path="disponibilidad" element={<Availability />} />
      <Route path="*" element={<Navigate to="/caja" replace />} />
    </Route>

    {legacyRoutes.map(path => <Route key={path} path={path} element={<ProtectedRoute><LegacyRedirect /></ProtectedRoute>} />)}
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes>
);
