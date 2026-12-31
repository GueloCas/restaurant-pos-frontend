import { Ban, BookOpen, ChartColumn, Clock, LayoutDashboard, LayoutGrid, Printer, Receipt, Settings, Users, Utensils, type LucideIcon } from 'lucide-react';

export const navIcons: Record<string, LucideIcon> = {
  '/admin': LayoutDashboard,
  '/admin/salon': LayoutGrid,
  '/admin/carta': BookOpen,
  '/admin/equipo': Users,
  '/admin/ventas': ChartColumn,
  '/admin/configuracion': Settings,
  '/salon': Utensils,
  '/salon/mesas': LayoutGrid,
  '/salon/carta': BookOpen,
  '/caja': Receipt,
  '/caja/comandas': Printer,
  '/caja/turno': Clock,
  '/caja/ventas': ChartColumn,
  '/caja/disponibilidad': Ban,
};
