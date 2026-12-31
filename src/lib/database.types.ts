// Generado desde Supabase (proyecto restaurant-pos, esquema public). No editar a mano:
// regenerar después de cada migración (ver .claude/CLAUDE.md).
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.17"
  }
  public: {
    Tables: {
      cash_movements: {
        Row: {
          amount: number
          cash_shift_id: string
          created_at: string
          id: string
          kind: string
          reason: string
          recorded_by: string
          recorded_by_name: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          cash_shift_id: string
          created_at?: string
          id: string
          kind: string
          reason: string
          recorded_by: string
          recorded_by_name: string
          tenant_id: string
        }
        Update: {
          amount?: number
          cash_shift_id?: string
          created_at?: string
          id?: string
          kind?: string
          reason?: string
          recorded_by?: string
          recorded_by_name?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cash_movements_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_movements_tenant_id_cash_shift_id_fkey"
            columns: ["tenant_id", "cash_shift_id"]
            isOneToOne: false
            referencedRelation: "cash_shifts"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "cash_movements_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_shifts: {
        Row: {
          closed_at: string | null
          closed_by: string | null
          closed_by_name: string | null
          closing_totals: Json | null
          counted_cash: number | null
          created_at: string
          difference: number | null
          expected_cash: number | null
          id: string
          notes: string | null
          opened_by: string
          opened_by_name: string
          opening_cash: number
          status: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          closed_at?: string | null
          closed_by?: string | null
          closed_by_name?: string | null
          closing_totals?: Json | null
          counted_cash?: number | null
          created_at?: string
          difference?: number | null
          expected_cash?: number | null
          id: string
          notes?: string | null
          opened_by: string
          opened_by_name: string
          opening_cash: number
          status?: string
          tenant_id: string
        }
        Update: {
          closed_at?: string | null
          closed_by?: string | null
          closed_by_name?: string | null
          closing_totals?: Json | null
          counted_cash?: number | null
          created_at?: string
          difference?: number | null
          expected_cash?: number | null
          id?: string
          notes?: string | null
          opened_by?: string
          opened_by_name?: string
          opening_cash?: number
          status?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cash_shifts_closed_by_fkey"
            columns: ["closed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_shifts_opened_by_fkey"
            columns: ["opened_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_shifts_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      categories: {
        Row: {
          id: string
          name: string
          print_destination: string
          sort_order: number | null
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          name: string
          print_destination: string
          sort_order?: number | null
          tenant_id: string
        }
        Update: {
          id?: string
          name?: string
          print_destination?: string
          sort_order?: number | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "categories_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      dining_tables: {
        Row: {
          created_at: string | null
          id: string
          status: string
          table_number: string
          tenant_id: string
          zone: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          status?: string
          table_number: string
          tenant_id: string
          zone?: string
        }
        Update: {
          created_at?: string | null
          id?: string
          status?: string
          table_number?: string
          tenant_id?: string
          zone?: string
        }
        Relationships: [
          {
            foreignKeyName: "dining_tables_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      modifier_groups: {
        Row: {
          id: string
          max_selections: number
          min_selections: number
          name: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          max_selections?: number
          min_selections?: number
          name: string
          tenant_id: string
        }
        Update: {
          id?: string
          max_selections?: number
          min_selections?: number
          name?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "modifier_groups_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      modifiers: {
        Row: {
          extra_price: number
          group_id: string
          id: string
          is_available: boolean | null
          name: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          extra_price?: number
          group_id: string
          id?: string
          is_available?: boolean | null
          name: string
          tenant_id: string
        }
        Update: {
          extra_price?: number
          group_id?: string
          id?: string
          is_available?: boolean | null
          name?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "modifiers_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "modifier_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "modifiers_group_id_tenant_fk"
            columns: ["tenant_id", "group_id"]
            isOneToOne: false
            referencedRelation: "modifier_groups"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "modifiers_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      operation_events: {
        Row: {
          actor_id: string | null
          after_data: Json | null
          before_data: Json | null
          created_at: string
          entity: string
          entity_id: string
          id: string
          operation: string
          reason: string | null
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          after_data?: Json | null
          before_data?: Json | null
          created_at?: string
          entity: string
          entity_id: string
          id?: string
          operation: string
          reason?: string | null
          tenant_id: string
        }
        Update: {
          actor_id?: string | null
          after_data?: Json | null
          before_data?: Json | null
          created_at?: string
          entity?: string
          entity_id?: string
          id?: string
          operation?: string
          reason?: string | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "operation_events_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      order_item_modifiers: {
        Row: {
          extra_price: number
          id: string
          modifier_id: string
          name: string
          order_item_id: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          extra_price?: number
          id?: string
          modifier_id: string
          name: string
          order_item_id: string
          tenant_id: string
        }
        Update: {
          extra_price?: number
          id?: string
          modifier_id?: string
          name?: string
          order_item_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_item_modifiers_modifier_id_fkey"
            columns: ["modifier_id"]
            isOneToOne: false
            referencedRelation: "modifiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_item_modifiers_modifier_id_tenant_fk"
            columns: ["tenant_id", "modifier_id"]
            isOneToOne: false
            referencedRelation: "modifiers"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "order_item_modifiers_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: false
            referencedRelation: "order_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_item_modifiers_order_item_id_tenant_fk"
            columns: ["tenant_id", "order_item_id"]
            isOneToOne: false
            referencedRelation: "order_items"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "order_item_modifiers_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      order_items: {
        Row: {
          cancellation_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          created_at: string | null
          custom_destination: string | null
          custom_name: string | null
          id: string
          notes: string | null
          order_id: string
          product_id: string | null
          quantity: number
          split_from: string | null
          status: string
          tenant_id: string
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          cancellation_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          created_at?: string | null
          custom_destination?: string | null
          custom_name?: string | null
          id?: string
          notes?: string | null
          order_id: string
          product_id: string
          quantity: number
          split_from?: string | null
          status?: string
          tenant_id: string
          unit_price: number
        }
        Update: {
          cancellation_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          created_at?: string | null
          custom_destination?: string | null
          custom_name?: string | null
          id?: string
          notes?: string | null
          order_id?: string
          product_id?: string | null
          quantity?: number
          split_from?: string | null
          status?: string
          tenant_id?: string
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_order_id_tenant_fk"
            columns: ["tenant_id", "order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "order_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_product_id_tenant_fk"
            columns: ["tenant_id", "product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "order_items_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          bill_requested_at: string | null
          cancellation_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          created_at: string | null
          id: string
          status: string
          subtotal: number
          table_id: string
          tenant_id: string
          tip_amount: number
          total_amount: number
          waiter_id: string | null
        }
        ComputedFields: never
        Insert: {
          bill_requested_at?: string | null
          cancellation_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          created_at?: string | null
          id?: string
          status?: string
          subtotal?: number
          table_id: string
          tenant_id: string
          tip_amount?: number
          total_amount?: number
          waiter_id?: string | null
        }
        Update: {
          bill_requested_at?: string | null
          cancellation_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          created_at?: string | null
          id?: string
          status?: string
          subtotal?: number
          table_id?: string
          tenant_id?: string
          tip_amount?: number
          total_amount?: number
          waiter_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orders_table_id_fkey"
            columns: ["table_id"]
            isOneToOne: false
            referencedRelation: "dining_tables"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_table_id_tenant_fk"
            columns: ["tenant_id", "table_id"]
            isOneToOne: false
            referencedRelation: "dining_tables"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "orders_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_waiter_id_fkey"
            columns: ["waiter_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_waiter_id_tenant_fk"
            columns: ["tenant_id", "waiter_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      payment_refunds: {
        Row: {
          amount: number
          cash_shift_id: string | null
          created_at: string
          id: string
          payment_id: string
          reason: string
          refunded_by: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          cash_shift_id?: string | null
          created_at?: string
          id?: string
          payment_id: string
          reason: string
          refunded_by: string
          tenant_id: string
        }
        Update: {
          amount?: number
          cash_shift_id?: string | null
          created_at?: string
          id?: string
          payment_id?: string
          reason?: string
          refunded_by?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_refunds_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: true
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_refunds_refunded_by_fkey"
            columns: ["refunded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_refunds_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "refund_cash_shift_fk"
            columns: ["tenant_id", "cash_shift_id"]
            isOneToOne: false
            referencedRelation: "cash_shifts"
            referencedColumns: ["tenant_id", "id"]
          },
        ]
      }
      payments: {
        Row: {
          amount: number
          cash_received: number | null
          cash_shift_id: string | null
          change_amount: number | null
          created_at: string | null
          id: string
          order_id: string
          payment_method: string
          recorded_by: string | null
          status: string
          tenant_id: string
          tip_at_payment: number | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          cash_received?: number | null
          cash_shift_id?: string | null
          change_amount?: number | null
          created_at?: string | null
          id?: string
          order_id: string
          payment_method: string
          recorded_by?: string | null
          status?: string
          tenant_id: string
          tip_at_payment?: number | null
        }
        Update: {
          amount?: number
          cash_received?: number | null
          cash_shift_id?: string | null
          change_amount?: number | null
          created_at?: string | null
          id?: string
          order_id?: string
          payment_method?: string
          recorded_by?: string | null
          status?: string
          tenant_id?: string
          tip_at_payment?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "payment_cash_shift_fk"
            columns: ["tenant_id", "cash_shift_id"]
            isOneToOne: false
            referencedRelation: "cash_shifts"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "payments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_order_id_tenant_fk"
            columns: ["tenant_id", "order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "payments_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      print_jobs: {
        Row: {
          created_at: string | null
          destination: string
          dispatch_id: string | null
          id: string
          order_id: string | null
          payload: NonNullable<Json>
          status: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          destination: string
          dispatch_id?: string | null
          id?: string
          order_id?: string | null
          payload: NonNullable<Json>
          status?: string
          tenant_id: string
        }
        Update: {
          created_at?: string | null
          destination?: string
          dispatch_id?: string | null
          id?: string
          order_id?: string | null
          payload?: NonNullable<Json>
          status?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "print_jobs_order_tenant_fk"
            columns: ["tenant_id", "order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "print_jobs_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      product_modifier_groups: {
        Row: {
          id: string
          modifier_group_id: string
          product_id: string
          sort_order: number | null
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          modifier_group_id: string
          product_id: string
          sort_order?: number | null
          tenant_id: string
        }
        Update: {
          id?: string
          modifier_group_id?: string
          product_id?: string
          sort_order?: number | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_modifier_groups_modifier_group_id_fkey"
            columns: ["modifier_group_id"]
            isOneToOne: false
            referencedRelation: "modifier_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_modifier_groups_modifier_group_id_tenant_fk"
            columns: ["tenant_id", "modifier_group_id"]
            isOneToOne: false
            referencedRelation: "modifier_groups"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "product_modifier_groups_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_modifier_groups_product_id_tenant_fk"
            columns: ["tenant_id", "product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "product_modifier_groups_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          category_id: string
          created_at: string | null
          id: string
          is_available: boolean | null
          name: string
          price: number
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          category_id: string
          created_at?: string | null
          id?: string
          is_available?: boolean | null
          name: string
          price: number
          tenant_id: string
        }
        Update: {
          category_id?: string
          created_at?: string | null
          id?: string
          is_available?: boolean | null
          name?: string
          price?: number
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_category_id_tenant_fk"
            columns: ["tenant_id", "category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["tenant_id", "id"]
          },
          {
            foreignKeyName: "products_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string | null
          full_name: string
          id: string
          is_active: boolean
          role: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          full_name: string
          id: string
          is_active?: boolean
          role: string
          tenant_id: string
        }
        Update: {
          created_at?: string | null
          full_name?: string
          id?: string
          is_active?: boolean
          role?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenants: {
        Row: {
          created_at: string | null
          id: string
          name: string
          settings: NonNullable<Json>
          slug: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          name: string
          settings?: NonNullable<Json>
          slug: string
        }
        Update: {
          created_at?: string | null
          id?: string
          name?: string
          settings?: NonNullable<Json>
          slug?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      add_order_item: {
        Args: {
          p_item_id: string
          p_modifier_ids: string[]
          p_notes: string
          p_order_id: string
          p_product_id: string
          p_quantity: number
        }
        Returns: string
      }
      admin_day_summary: { Args: { p_day?: string }; Returns: Json }
      cash_shift_state: { Args: Record<PropertyKey, never>; Returns: Json }
      close_cash_shift: {
        Args: {
          p_counted: number
          p_expected: number
          p_id: string
          p_notes: string
        }
        Returns: string
      }
      get_auth_tenant_id: { Args: Record<PropertyKey, never>; Returns: string }
      open_cash_shift: {
        Args: { p_cash: number; p_id: string }
        Returns: string
      }
      open_orders_board: {
        Args: Record<PropertyKey, never>
        Returns: {
          bill_requested: boolean
          bill_requested_at: string
          created_at: string
          items_pending: number
          items_sent: number
          items_served: number
          oldest_pending_at: string
          order_id: string
          subtotal: number
          table_id: string
          table_number: string
          table_status: string
          total_amount: number
          waiter_id: string
          waiter_name: string
          zone: string
        }[]
      }
      cancel_order_item_units: { Args: { p_item_id: string; p_units: number; p_expected_quantity: number; p_reason: string }; Returns: undefined }
      add_custom_charge: { Args: { p_order_id: string; p_item_id: string; p_name: string; p_price: number; p_quantity: number; p_destination: string }; Returns: undefined }
      serve_order_item_units: { Args: { p_item_id: string; p_units: number; p_expected_quantity: number }; Returns: undefined }
      mark_print_job_printed: { Args: { p_job_id: string }; Returns: undefined }
      open_table_order: { Args: { p_table_id: string }; Returns: string }
      order_print_data: { Args: { p_order_id: string }; Returns: Json }
      recent_activity: {
        Args: { p_limit?: number }
        Returns: {
          actor_id: string
          actor_name: string
          created_at: string
          entity: string
          entity_id: string
          id: string
          operation: string
          summary: Json
        }[]
      }
      reconcile_dining_table: { Args: { p_table_id: string }; Returns: string }
      record_cash_movement: {
        Args: {
          p_amount: number
          p_expected: number
          p_id: string
          p_kind: string
          p_reason: string
          p_shift_id: string
        }
        Returns: string
      }
      refund_payment: {
        Args: { p_payment_id: string; p_reason: string }
        Returns: string
      }
      request_order_bill: { Args: { p_order_id: string }; Returns: string }
      sale_order_detail: { Args: { p_order_id: string }; Returns: Json }
      sales_history: {
        Args: { p_from: string; p_page?: number; p_to: string }
        Returns: Json
      }
      save_dining_table: {
        Args: {
          p_expected_number: string
          p_expected_zone: string
          p_table_id: string
          p_table_number: string
          p_zone: string
        }
        Returns: string
      }
      send_order_items: {
        Args: { p_item_ids: string[]; p_order_id: string; p_request_id: string }
        Returns: Json
      }
      set_product_modifier_groups: {
        Args: {
          p_expected_group_ids: string[]
          p_group_ids: string[]
          p_product_id: string
        }
        Returns: string
      }
      set_staff_active: {
        Args: { p_active: boolean; p_id: string }
        Returns: undefined
      }
      settle_order: {
        Args: {
          p_cash_received: number
          p_expected_paid: number
          p_expected_subtotal: number
          p_method: string
          p_order_id: string
          p_payment_id: string
          p_tip: number
        }
        Returns: Json
      }
      staff_directory: {
        Args: Record<PropertyKey, never>
        Returns: {
          full_name: string
          id: string
          is_active: boolean
          role: string
        }[]
      }
      update_staff_profile: {
        Args: {
          p_expected_name: string
          p_expected_role: string
          p_id: string
          p_name: string
          p_role: string
        }
        Returns: undefined
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
