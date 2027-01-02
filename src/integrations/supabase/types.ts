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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      cashier_sessions: {
        Row: {
          abandoned: boolean
          closed_at: string | null
          closing_amount: number | null
          id: string
          opened_at: string
          opening_amount: number
          shift_code: string
          user_id: string
          user_name: string
        }
        ComputedFields: never
        Insert: {
          abandoned?: boolean
          closed_at?: string | null
          closing_amount?: number | null
          id?: string
          opened_at?: string
          opening_amount: number
          shift_code: string
          user_id: string
          user_name: string
        }
        Update: {
          abandoned?: boolean
          closed_at?: string | null
          closing_amount?: number | null
          id?: string
          opened_at?: string
          opening_amount?: number
          shift_code?: string
          user_id?: string
          user_name?: string
        }
        Relationships: []
      }
      catalog_products: {
        Row: {
          description: string
          featured: boolean
          illustrative: boolean
          image_url: string | null
          product_id: string
          promotion_price: number | null
          published: boolean
          regular_price: number | null
          sort: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          description?: string
          featured?: boolean
          illustrative?: boolean
          image_url?: string | null
          product_id: string
          promotion_price?: number | null
          published?: boolean
          regular_price?: number | null
          sort?: number
          updated_at?: string
        }
        Update: {
          description?: string
          featured?: boolean
          illustrative?: boolean
          image_url?: string | null
          product_id?: string
          promotion_price?: number | null
          published?: boolean
          regular_price?: number | null
          sort?: number
          updated_at?: string
        }
        Relationships: []
      }
      catalog_settings: {
        Row: {
          config: NonNullable<Json>
          id: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          config?: NonNullable<Json>
          id?: number
          updated_at?: string
        }
        Update: {
          config?: NonNullable<Json>
          id?: number
          updated_at?: string
        }
        Relationships: []
      }
      courier_android_devices: {
        Row: {
          courier_id: string
          created_at: string
          enabled: boolean
          expires_at: string
          fcm_token: string | null
          id: string
          last_seen_at: string | null
          revoked: boolean
          secret_hash: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          courier_id: string
          created_at?: string
          enabled?: boolean
          expires_at?: string
          fcm_token?: string | null
          id?: string
          last_seen_at?: string | null
          revoked?: boolean
          secret_hash: string
          user_id: string
        }
        Update: {
          courier_id?: string
          created_at?: string
          enabled?: boolean
          expires_at?: string
          fcm_token?: string | null
          id?: string
          last_seen_at?: string | null
          revoked?: boolean
          secret_hash?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "courier_android_devices_courier_id_fkey"
            columns: ["courier_id"]
            isOneToOne: false
            referencedRelation: "delivery_couriers"
            referencedColumns: ["id"]
          },
        ]
      }
      courier_deductions: {
        Row: {
          amount: number
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by_name: string | null
          courier_id: string
          created_at: string
          created_by: string | null
          created_by_name: string | null
          description: string
          entry_date: string
          id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by_name?: string | null
          courier_id: string
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          description: string
          entry_date: string
          id?: string
        }
        Update: {
          amount?: number
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by_name?: string | null
          courier_id?: string
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          description?: string
          entry_date?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "courier_deductions_courier_id_fkey"
            columns: ["courier_id"]
            isOneToOne: false
            referencedRelation: "delivery_couriers"
            referencedColumns: ["id"]
          },
        ]
      }
      courier_device_pairs: {
        Row: {
          code_hash: string
          courier_id: string
          expires_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          code_hash: string
          courier_id: string
          expires_at?: string
          user_id: string
        }
        Update: {
          code_hash?: string
          courier_id?: string
          expires_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "courier_device_pairs_courier_id_fkey"
            columns: ["courier_id"]
            isOneToOne: false
            referencedRelation: "delivery_couriers"
            referencedColumns: ["id"]
          },
        ]
      }
      courier_direct_sales: {
        Row: {
          amount: number
          courier_id: string
          created_at: string
          customer: string
          id: string
          method: string
          order_id: string
          order_number: number
          product_id: string
          product_name: string
          quantity: number
          shift_id: string | null
          unit_price: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          courier_id: string
          created_at?: string
          customer?: string
          id: string
          method: string
          order_id: string
          order_number: number
          product_id: string
          product_name: string
          quantity: number
          shift_id?: string | null
          unit_price: number
          user_id: string
        }
        Update: {
          amount?: number
          courier_id?: string
          created_at?: string
          customer?: string
          id?: string
          method?: string
          order_id?: string
          order_number?: number
          product_id?: string
          product_name?: string
          quantity?: number
          shift_id?: string | null
          unit_price?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "courier_direct_sales_courier_id_fkey"
            columns: ["courier_id"]
            isOneToOne: false
            referencedRelation: "delivery_couriers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "courier_direct_sales_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "courier_time_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      courier_locations: {
        Row: {
          accuracy_meters: number
          consent_at: string
          courier_id: string
          latitude: number
          located_at: string
          longitude: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          accuracy_meters?: number
          consent_at?: string
          courier_id: string
          latitude: number
          located_at?: string
          longitude: number
          updated_at?: string
          user_id: string
        }
        Update: {
          accuracy_meters?: number
          consent_at?: string
          courier_id?: string
          latitude?: number
          located_at?: string
          longitude?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "courier_locations_courier_id_fkey"
            columns: ["courier_id"]
            isOneToOne: true
            referencedRelation: "delivery_couriers"
            referencedColumns: ["id"]
          },
        ]
      }
      courier_marmita_loads: {
        Row: {
          courier_id: string
          created_at: string
          created_by: string | null
          id: string
          journey_id: string
          kind: string
          loss_quantity: number
          product_id: string
          product_name: string
          quantity: number
          reason: string | null
          returned_quantity: number
          status: string
        }
        ComputedFields: never
        Insert: {
          courier_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          journey_id: string
          kind: string
          loss_quantity?: number
          product_id: string
          product_name: string
          quantity: number
          reason?: string | null
          returned_quantity?: number
          status?: string
        }
        Update: {
          courier_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          journey_id?: string
          kind?: string
          loss_quantity?: number
          product_id?: string
          product_name?: string
          quantity?: number
          reason?: string | null
          returned_quantity?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "courier_marmita_loads_courier_id_fkey"
            columns: ["courier_id"]
            isOneToOne: false
            referencedRelation: "delivery_couriers"
            referencedColumns: ["id"]
          },
        ]
      }
      courier_marmita_movements: {
        Row: {
          actor_id: string | null
          courier_id: string
          created_at: string
          delivery_id: string | null
          id: string
          journey_id: string | null
          kind: string
          load_id: string | null
          product_id: string | null
          quantity_change: number
          reason: string | null
          resulting_quantity: number
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          courier_id: string
          created_at?: string
          delivery_id?: string | null
          id?: string
          journey_id?: string | null
          kind: string
          load_id?: string | null
          product_id?: string | null
          quantity_change: number
          reason?: string | null
          resulting_quantity: number
        }
        Update: {
          actor_id?: string | null
          courier_id?: string
          created_at?: string
          delivery_id?: string | null
          id?: string
          journey_id?: string | null
          kind?: string
          load_id?: string | null
          product_id?: string | null
          quantity_change?: number
          reason?: string | null
          resulting_quantity?: number
        }
        Relationships: [
          {
            foreignKeyName: "courier_marmita_movements_courier_id_fkey"
            columns: ["courier_id"]
            isOneToOne: false
            referencedRelation: "delivery_couriers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "courier_marmita_movements_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: true
            referencedRelation: "delivery_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      courier_marmita_stock: {
        Row: {
          courier_id: string
          current_load_id: string | null
          initial_quantity: number
          journey_id: string | null
          journey_status: string
          product_id: string
          product_name: string
          remaining_quantity: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          courier_id: string
          current_load_id?: string | null
          initial_quantity: number
          journey_id?: string | null
          journey_status?: string
          product_id?: string
          product_name?: string
          remaining_quantity: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          courier_id?: string
          current_load_id?: string | null
          initial_quantity?: number
          journey_id?: string | null
          journey_status?: string
          product_id?: string
          product_name?: string
          remaining_quantity?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "courier_marmita_stock_courier_id_fkey"
            columns: ["courier_id"]
            isOneToOne: true
            referencedRelation: "delivery_couriers"
            referencedColumns: ["id"]
          },
        ]
      }
      courier_push_jobs: {
        Row: {
          courier_id: string
          created_at: string
          delivery_id: string
          error: string | null
          id: string
          leased_at: string | null
          notification_data: NonNullable<Json>
          state: string
        }
        ComputedFields: never
        Insert: {
          courier_id: string
          created_at?: string
          delivery_id: string
          error?: string | null
          id?: string
          leased_at?: string | null
          notification_data?: NonNullable<Json>
          state?: string
        }
        Update: {
          courier_id?: string
          created_at?: string
          delivery_id?: string
          error?: string | null
          id?: string
          leased_at?: string | null
          notification_data?: NonNullable<Json>
          state?: string
        }
        Relationships: [
          {
            foreignKeyName: "courier_push_jobs_courier_id_fkey"
            columns: ["courier_id"]
            isOneToOne: false
            referencedRelation: "delivery_couriers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "courier_push_jobs_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: false
            referencedRelation: "delivery_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      courier_time_entries: {
        Row: {
          amount: number
          courier_id: string
          created_at: string
          entry_at: string
          exit_at: string | null
          id: string
          management_audit: NonNullable<Json>
          paid_amount: number
          paid_at: string | null
          paid_by: string | null
          paid_by_name: string | null
          scheduled_end: string
          scheduled_start: string
          shift_code: string
          shift_date: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          courier_id: string
          created_at?: string
          entry_at?: string
          exit_at?: string | null
          id?: string
          management_audit?: NonNullable<Json>
          paid_amount?: number
          paid_at?: string | null
          paid_by?: string | null
          paid_by_name?: string | null
          scheduled_end: string
          scheduled_start: string
          shift_code: string
          shift_date: string
          updated_at?: string
          user_id: string
        }
        Update: {
          amount?: number
          courier_id?: string
          created_at?: string
          entry_at?: string
          exit_at?: string | null
          id?: string
          management_audit?: NonNullable<Json>
          paid_amount?: number
          paid_at?: string | null
          paid_by?: string | null
          paid_by_name?: string | null
          scheduled_end?: string
          scheduled_start?: string
          shift_code?: string
          shift_date?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "courier_time_entries_courier_id_fkey"
            columns: ["courier_id"]
            isOneToOne: false
            referencedRelation: "delivery_couriers"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_identity_changes: {
        Row: {
          changed_by: string | null
          changed_by_name: string | null
          created_at: string
          customer_id: string
          field: string
          id: string
          new_value: string | null
          old_value: string | null
        }
        ComputedFields: never
        Insert: {
          changed_by?: string | null
          changed_by_name?: string | null
          created_at?: string
          customer_id: string
          field: string
          id?: string
          new_value?: string | null
          old_value?: string | null
        }
        Update: {
          changed_by?: string | null
          changed_by_name?: string | null
          created_at?: string
          customer_id?: string
          field?: string
          id?: string
          new_value?: string | null
          old_value?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customer_identity_changes_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "pdv_customers"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_addresses: {
        Row: {
          address: NonNullable<Json>
          created_at: string
          customer_id: string
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address: NonNullable<Json>
          created_at?: string
          customer_id: string
          id?: string
          updated_at?: string
        }
        Update: {
          address?: NonNullable<Json>
          created_at?: string
          customer_id?: string
          id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "delivery_addresses_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "pdv_customers"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_couriers: {
        Row: {
          active: boolean
          deleted_at: string | null
          deleted_by: string | null
          id: string
          map_color: string | null
          name: string
          operational_status: string
          phone: string
          status_updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          map_color?: string | null
          name: string
          operational_status?: string
          phone?: string
          status_updated_at?: string
          user_id?: string | null
        }
        Update: {
          active?: boolean
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          map_color?: string | null
          name?: string
          operational_status?: string
          phone?: string
          status_updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      delivery_district_config: {
        Row: {
          districts: NonNullable<Json>
          id: number
          revision: number
        }
        ComputedFields: never
        Insert: {
          districts: NonNullable<Json>
          id: number
          revision?: number
        }
        Update: {
          districts?: NonNullable<Json>
          id?: number
          revision?: number
        }
        Relationships: []
      }
      delivery_operation_settings: {
        Row: {
          base_address: string
          base_latitude: number
          base_longitude: number
          base_place_id: string | null
          id: number
          operating_days: number[]
          operating_end: string
          operating_start: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          base_address: string
          base_latitude: number
          base_longitude: number
          base_place_id?: string | null
          id?: number
          operating_days?: number[]
          operating_end?: string
          operating_start?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          base_address?: string
          base_latitude?: number
          base_longitude?: number
          base_place_id?: string | null
          id?: number
          operating_days?: number[]
          operating_end?: string
          operating_start?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      delivery_operational_events: {
        Row: {
          actor_id: string | null
          courier_id: string | null
          created_at: string
          delivery_id: string
          details: NonNullable<Json>
          event: string
          from_courier_id: string | null
          id: string
          to_courier_id: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          courier_id?: string | null
          created_at?: string
          delivery_id: string
          details?: NonNullable<Json>
          event: string
          from_courier_id?: string | null
          id?: string
          to_courier_id?: string | null
        }
        Update: {
          actor_id?: string | null
          courier_id?: string | null
          created_at?: string
          delivery_id?: string
          details?: NonNullable<Json>
          event?: string
          from_courier_id?: string | null
          id?: string
          to_courier_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "delivery_operational_events_courier_id_fkey"
            columns: ["courier_id"]
            isOneToOne: false
            referencedRelation: "delivery_couriers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_operational_events_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: false
            referencedRelation: "delivery_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_operational_events_from_courier_id_fkey"
            columns: ["from_courier_id"]
            isOneToOne: false
            referencedRelation: "delivery_couriers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_operational_events_to_courier_id_fkey"
            columns: ["to_courier_id"]
            isOneToOne: false
            referencedRelation: "delivery_couriers"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_orders: {
        Row: {
          address: NonNullable<Json>
          arrived_at: string | null
          assigned_courier_id: string | null
          cash_for: number
          courier_sequence: number | null
          courier_settlement_links: NonNullable<Json>
          courier_shift_id: string | null
          created_at: string
          customer: string
          customer_id: string | null
          customer_paid_rejected_at: string | null
          customer_paid_rejected_by: string | null
          customer_paid_reported_at: string | null
          customer_paid_reported_by: string | null
          delivered_at: string | null
          departed_at: string | null
          id: string
          order_id: string
          payment_method: string
          phone: string
          position: number
          problem: string | null
          receipt_answer: string | null
          receipt_answered_at: string | null
          receipt_answered_by: string | null
          route_id: string | null
          status: string
          urgent_at: string | null
          urgent_by: string | null
        }
        ComputedFields: never
        Insert: {
          address?: NonNullable<Json>
          arrived_at?: string | null
          assigned_courier_id?: string | null
          cash_for?: number
          courier_sequence?: number | null
          courier_settlement_links?: NonNullable<Json>
          courier_shift_id?: string | null
          created_at?: string
          customer?: string
          customer_id?: string | null
          customer_paid_rejected_at?: string | null
          customer_paid_rejected_by?: string | null
          customer_paid_reported_at?: string | null
          customer_paid_reported_by?: string | null
          delivered_at?: string | null
          departed_at?: string | null
          id?: string
          order_id: string
          payment_method?: string
          phone?: string
          position?: number
          problem?: string | null
          receipt_answer?: string | null
          receipt_answered_at?: string | null
          receipt_answered_by?: string | null
          route_id?: string | null
          status?: string
          urgent_at?: string | null
          urgent_by?: string | null
        }
        Update: {
          address?: NonNullable<Json>
          arrived_at?: string | null
          assigned_courier_id?: string | null
          cash_for?: number
          courier_sequence?: number | null
          courier_settlement_links?: NonNullable<Json>
          courier_shift_id?: string | null
          created_at?: string
          customer?: string
          customer_id?: string | null
          customer_paid_rejected_at?: string | null
          customer_paid_rejected_by?: string | null
          customer_paid_reported_at?: string | null
          customer_paid_reported_by?: string | null
          delivered_at?: string | null
          departed_at?: string | null
          id?: string
          order_id?: string
          payment_method?: string
          phone?: string
          position?: number
          problem?: string | null
          receipt_answer?: string | null
          receipt_answered_at?: string | null
          receipt_answered_by?: string | null
          route_id?: string | null
          status?: string
          urgent_at?: string | null
          urgent_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "delivery_orders_assigned_courier_id_fkey"
            columns: ["assigned_courier_id"]
            isOneToOne: false
            referencedRelation: "delivery_couriers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_orders_courier_shift_id_fkey"
            columns: ["courier_shift_id"]
            isOneToOne: false
            referencedRelation: "courier_time_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "pdv_customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delivery_orders_route_id_fkey"
            columns: ["route_id"]
            isOneToOne: false
            referencedRelation: "delivery_routes"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_qr_codes: {
        Row: {
          created_at: string
          order_id: string
          token: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          order_id: string
          token?: string
        }
        Update: {
          created_at?: string
          order_id?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "delivery_qr_codes_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "delivery_orders"
            referencedColumns: ["order_id"]
          },
        ]
      }
      delivery_routes: {
        Row: {
          courier_id: string | null
          created_at: string
          created_by: string | null
          distance_meters: number | null
          duration_seconds: number | null
          id: string
          name: string
          origin: string
        }
        ComputedFields: never
        Insert: {
          courier_id?: string | null
          created_at?: string
          created_by?: string | null
          distance_meters?: number | null
          duration_seconds?: number | null
          id?: string
          name: string
          origin?: string
        }
        Update: {
          courier_id?: string | null
          created_at?: string
          created_by?: string | null
          distance_meters?: number | null
          duration_seconds?: number | null
          id?: string
          name?: string
          origin?: string
        }
        Relationships: [
          {
            foreignKeyName: "delivery_routes_courier_id_fkey"
            columns: ["courier_id"]
            isOneToOne: false
            referencedRelation: "delivery_couriers"
            referencedColumns: ["id"]
          },
        ]
      }
      external_delivery_events: {
        Row: {
          event: string
          event_id: string
          external_delivery_id: string
          occurred_at: string
          order_id: string
          payload: NonNullable<Json>
          processed_at: string | null
          received_at: string
          revision: number
          status: string
        }
        ComputedFields: never
        Insert: {
          event: string
          event_id: string
          external_delivery_id: string
          occurred_at: string
          order_id: string
          payload: NonNullable<Json>
          processed_at?: string | null
          received_at?: string
          revision: number
          status: string
        }
        Update: {
          event?: string
          event_id?: string
          external_delivery_id?: string
          occurred_at?: string
          order_id?: string
          payload?: NonNullable<Json>
          processed_at?: string | null
          received_at?: string
          revision?: number
          status?: string
        }
        Relationships: []
      }
      external_delivery_outbox: {
        Row: {
          attempts: number
          available_at: string
          created_at: string
          last_error: string | null
          leased_at: string | null
          order_id: string
          state: string
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          available_at?: string
          created_at?: string
          last_error?: string | null
          leased_at?: string | null
          order_id: string
          state?: string
          updated_at?: string
          version?: number
        }
        Update: {
          attempts?: number
          available_at?: string
          created_at?: string
          last_error?: string | null
          leased_at?: string | null
          order_id?: string
          state?: string
          updated_at?: string
          version?: number
        }
        Relationships: []
      }
      fiscal_upload_20261223: {
        Row: {
          cest: string | null
          cfop: string | null
          cofins_cst: string | null
          csosn: string | null
          evidence: string | null
          fiscal_status: string | null
          ncm: string | null
          pis_cst: string | null
          product_name: string
          review_notes: string | null
          supply_type: string | null
        }
        ComputedFields: never
        Insert: {
          cest?: string | null
          cfop?: string | null
          cofins_cst?: string | null
          csosn?: string | null
          evidence?: string | null
          fiscal_status?: string | null
          ncm?: string | null
          pis_cst?: string | null
          product_name: string
          review_notes?: string | null
          supply_type?: string | null
        }
        Update: {
          cest?: string | null
          cfop?: string | null
          cofins_cst?: string | null
          csosn?: string | null
          evidence?: string | null
          fiscal_status?: string | null
          ncm?: string | null
          pis_cst?: string | null
          product_name?: string
          review_notes?: string | null
          supply_type?: string | null
        }
        Relationships: []
      }
      kitchen_order_numbers: {
        Row: {
          created_at: string
          order_id: string
          sequence_number: number
          shift_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          order_id: string
          sequence_number: number
          shift_id: string
        }
        Update: {
          created_at?: string
          order_id?: string
          sequence_number?: number
          shift_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "kitchen_order_numbers_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "kitchen_shifts"
            referencedColumns: ["id"]
          },
        ]
      }
      kitchen_shifts: {
        Row: {
          closed_at: string | null
          code: string
          id: string
          last_number: number
          opened_at: string
          opened_by: string | null
        }
        ComputedFields: never
        Insert: {
          closed_at?: string | null
          code: string
          id?: string
          last_number?: number
          opened_at?: string
          opened_by?: string | null
        }
        Update: {
          closed_at?: string | null
          code?: string
          id?: string
          last_number?: number
          opened_at?: string
          opened_by?: string | null
        }
        Relationships: []
      }
      order_fiscal_issues: {
        Row: {
          access_key: string | null
          created_at: string
          document_base64: string | null
          environment: number
          frozen_order: NonNullable<Json>
          frozen_profiles: NonNullable<Json>
          id: string
          issuer_cnpj: string | null
          message: string
          number: string | null
          order_id: string
          protocol: string | null
          reference: string
          requested_by: string
          sefaz_code: number | null
          status: string
          updated_at: string
          xml_base64: string | null
        }
        ComputedFields: never
        Insert: {
          access_key?: string | null
          created_at?: string
          document_base64?: string | null
          environment?: number
          frozen_order: NonNullable<Json>
          frozen_profiles: NonNullable<Json>
          id?: string
          issuer_cnpj?: string | null
          message?: string
          number?: string | null
          order_id: string
          protocol?: string | null
          reference: string
          requested_by: string
          sefaz_code?: number | null
          status: string
          updated_at?: string
          xml_base64?: string | null
        }
        Update: {
          access_key?: string | null
          created_at?: string
          document_base64?: string | null
          environment?: number
          frozen_order?: NonNullable<Json>
          frozen_profiles?: NonNullable<Json>
          id?: string
          issuer_cnpj?: string | null
          message?: string
          number?: string | null
          order_id?: string
          protocol?: string | null
          reference?: string
          requested_by?: string
          sefaz_code?: number | null
          status?: string
          updated_at?: string
          xml_base64?: string | null
        }
        Relationships: []
      }
      payment_receipt_events: {
        Row: {
          action: string
          actor: string | null
          actor_name: string
          created_at: string
          id: string
          reason: string
          receipt_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor?: string | null
          actor_name?: string
          created_at?: string
          id?: string
          reason?: string
          receipt_id: string
        }
        Update: {
          action?: string
          actor?: string | null
          actor_name?: string
          created_at?: string
          id?: string
          reason?: string
          receipt_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_receipt_events_receipt_id_fkey"
            columns: ["receipt_id"]
            isOneToOne: false
            referencedRelation: "payment_receipts"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_receipts: {
        Row: {
          amount: number
          evidence: NonNullable<Json>
          file_hash: string | null
          id: string
          message_id: string
          order_id: string | null
          phone: string
          reason: string
          received_at: string
          request_id: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          state: string
          storage_path: string | null
          transaction_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number
          evidence?: NonNullable<Json>
          file_hash?: string | null
          id?: string
          message_id: string
          order_id?: string | null
          phone: string
          reason?: string
          received_at?: string
          request_id?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          state?: string
          storage_path?: string | null
          transaction_id?: string | null
        }
        Update: {
          amount?: number
          evidence?: NonNullable<Json>
          file_hash?: string | null
          id?: string
          message_id?: string
          order_id?: string | null
          phone?: string
          reason?: string
          received_at?: string
          request_id?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          state?: string
          storage_path?: string | null
          transaction_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payment_receipts_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: true
            referencedRelation: "whatsapp_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_receipts_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_order_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      pdv_customer_visits: {
        Row: {
          created_at: string
          customer_id: string
          order_id: string
          seller_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          customer_id: string
          order_id: string
          seller_id: string
        }
        Update: {
          created_at?: string
          customer_id?: string
          order_id?: string
          seller_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pdv_customer_visits_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "pdv_customers"
            referencedColumns: ["id"]
          },
        ]
      }
      pdv_customers: {
        Row: {
          consent_at: string | null
          contact_external_id: string | null
          contact_sync_attempts: number
          contact_sync_error: string | null
          contact_sync_status: string
          created_at: string
          id: string
          name: string
          name_status: string
          phone: string | null
          profile_name: string | null
          promotion_consent: boolean
          updated_at: string
          updated_by: string | null
          updated_by_name: string | null
        }
        ComputedFields: never
        Insert: {
          consent_at?: string | null
          contact_external_id?: string | null
          contact_sync_attempts?: number
          contact_sync_error?: string | null
          contact_sync_status?: string
          created_at?: string
          id?: string
          name?: string
          name_status?: string
          phone?: string | null
          profile_name?: string | null
          promotion_consent?: boolean
          updated_at?: string
          updated_by?: string | null
          updated_by_name?: string | null
        }
        Update: {
          consent_at?: string | null
          contact_external_id?: string | null
          contact_sync_attempts?: number
          contact_sync_error?: string | null
          contact_sync_status?: string
          created_at?: string
          id?: string
          name?: string
          name_status?: string
          phone?: string | null
          profile_name?: string | null
          promotion_consent?: boolean
          updated_at?: string
          updated_by?: string | null
          updated_by_name?: string | null
        }
        Relationships: []
      }
      pdv_deleted_order_ids: {
        Row: {
          deleted_at: string
          order_id: string
        }
        ComputedFields: never
        Insert: {
          deleted_at?: string
          order_id: string
        }
        Update: {
          deleted_at?: string
          order_id?: string
        }
        Relationships: []
      }
      pdv_print_jobs: {
        Row: {
          attempts: number
          automatic: boolean
          created_at: string
          event_key: string
          id: string
          last_error: string | null
          lease_id: string | null
          lease_until: string | null
          order_id: string
          order_number: string
          requested_by: string | null
          state: string
          target: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          automatic: boolean
          created_at?: string
          event_key: string
          id?: string
          last_error?: string | null
          lease_id?: string | null
          lease_until?: string | null
          order_id: string
          order_number: string
          requested_by?: string | null
          state?: string
          target: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          automatic?: boolean
          created_at?: string
          event_key?: string
          id?: string
          last_error?: string | null
          lease_id?: string | null
          lease_until?: string | null
          order_id?: string
          order_number?: string
          requested_by?: string | null
          state?: string
          target?: string
          updated_at?: string
        }
        Relationships: []
      }
      pdv_print_station: {
        Row: {
          enabled: boolean
          heartbeat_at: string | null
          id: number
          label: string | null
          paired_by: string | null
          terminal_token: string | null
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          heartbeat_at?: string | null
          id: number
          label?: string | null
          paired_by?: string | null
          terminal_token?: string | null
        }
        Update: {
          enabled?: boolean
          heartbeat_at?: string | null
          id?: number
          label?: string | null
          paired_by?: string | null
          terminal_token?: string | null
        }
        Relationships: []
      }
      pdv_state: {
        Row: {
          data: NonNullable<Json>
          id: number
          revision: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          data: NonNullable<Json>
          id?: number
          revision?: number
          updated_at?: string
        }
        Update: {
          data?: NonNullable<Json>
          id?: number
          revision?: number
          updated_at?: string
        }
        Relationships: []
      }
      person_purge_cleanup: {
        Row: {
          auth_ids: string[]
          id: string
          storage_paths: string[]
        }
        ComputedFields: never
        Insert: {
          auth_ids?: string[]
          id?: string
          storage_paths?: string[]
        }
        Update: {
          auth_ids?: string[]
          id?: string
          storage_paths?: string[]
        }
        Relationships: []
      }
      product_fiscal_history: {
        Row: {
          actor: string | null
          actor_name: string | null
          after: NonNullable<Json>
          before: Json | null
          created_at: string
          id: string
          product_id: string
          reason: string
        }
        ComputedFields: never
        Insert: {
          actor?: string | null
          actor_name?: string | null
          after: NonNullable<Json>
          before?: Json | null
          created_at?: string
          id?: string
          product_id: string
          reason?: string
        }
        Update: {
          actor?: string | null
          actor_name?: string | null
          after?: NonNullable<Json>
          before?: Json | null
          created_at?: string
          id?: string
          product_id?: string
          reason?: string
        }
        Relationships: []
      }
      product_fiscal_profiles: {
        Row: {
          cest: string | null
          cfop: string | null
          cofins_cst: string | null
          csosn: string | null
          ncm: string | null
          notes: string
          origin: string
          pis_cst: string | null
          product_id: string
          product_name: string
          status: string
          supply_type: string
          updated_at: string
          updated_by: string | null
          updated_by_name: string | null
        }
        ComputedFields: never
        Insert: {
          cest?: string | null
          cfop?: string | null
          cofins_cst?: string | null
          csosn?: string | null
          ncm?: string | null
          notes?: string
          origin?: string
          pis_cst?: string | null
          product_id: string
          product_name: string
          status?: string
          supply_type?: string
          updated_at?: string
          updated_by?: string | null
          updated_by_name?: string | null
        }
        Update: {
          cest?: string | null
          cfop?: string | null
          cofins_cst?: string | null
          csosn?: string | null
          ncm?: string | null
          notes?: string
          origin?: string
          pis_cst?: string | null
          product_id?: string
          product_name?: string
          status?: string
          supply_type?: string
          updated_at?: string
          updated_by?: string | null
          updated_by_name?: string | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          display_name: string
          id: string
        }
        ComputedFields: never
        Insert: {
          display_name?: string
          id: string
        }
        Update: {
          display_name?: string
          id?: string
        }
        Relationships: []
      }
      team_settlement_entries: {
        Row: {
          amount: number
          audit: NonNullable<Json>
          cancelled: boolean
          courier_id: string | null
          created_at: string
          created_by: string
          description: string
          entry_date: string
          id: string
          kind: string
          order_id: string | null
          person_name: string
          profile_id: string | null
          settled_amount: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          audit?: NonNullable<Json>
          cancelled?: boolean
          courier_id?: string | null
          created_at?: string
          created_by: string
          description: string
          entry_date: string
          id: string
          kind: string
          order_id?: string | null
          person_name: string
          profile_id?: string | null
          settled_amount?: number
          updated_at?: string
        }
        Update: {
          amount?: number
          audit?: NonNullable<Json>
          cancelled?: boolean
          courier_id?: string | null
          created_at?: string
          created_by?: string
          description?: string
          entry_date?: string
          id?: string
          kind?: string
          order_id?: string | null
          person_name?: string
          profile_id?: string | null
          settled_amount?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_settlement_entries_courier_id_fkey"
            columns: ["courier_id"]
            isOneToOne: false
            referencedRelation: "delivery_couriers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_settlement_entries_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      whatsapp_conversations: {
        Row: {
          assigned_name: string | null
          assigned_to: string | null
          attendance_started_at: string | null
          attendance_status: string
          automation_pause_reason: string | null
          automation_paused: boolean
          awaiting_since: string | null
          created_at: string
          customer_id: string | null
          draft: NonNullable<Json>
          draft_version: number
          last_auto_reply_at: string | null
          last_inbound_at: string | null
          last_message: string | null
          last_message_at: string
          last_read_at: string | null
          name: string | null
          order_confirmed_at: string | null
          phone: string
          unread: number
        }
        ComputedFields: never
        Insert: {
          assigned_name?: string | null
          assigned_to?: string | null
          attendance_started_at?: string | null
          attendance_status?: string
          automation_pause_reason?: string | null
          automation_paused?: boolean
          awaiting_since?: string | null
          created_at?: string
          customer_id?: string | null
          draft?: NonNullable<Json>
          draft_version?: number
          last_auto_reply_at?: string | null
          last_inbound_at?: string | null
          last_message?: string | null
          last_message_at?: string
          last_read_at?: string | null
          name?: string | null
          order_confirmed_at?: string | null
          phone: string
          unread?: number
        }
        Update: {
          assigned_name?: string | null
          assigned_to?: string | null
          attendance_started_at?: string | null
          attendance_status?: string
          automation_pause_reason?: string | null
          automation_paused?: boolean
          awaiting_since?: string | null
          created_at?: string
          customer_id?: string | null
          draft?: NonNullable<Json>
          draft_version?: number
          last_auto_reply_at?: string | null
          last_inbound_at?: string | null
          last_message?: string | null
          last_message_at?: string
          last_read_at?: string | null
          name?: string | null
          order_confirmed_at?: string | null
          phone?: string
          unread?: number
        }
        Relationships: []
      }
      whatsapp_flow_runs: {
        Row: {
          automatic: boolean
          created_at: string
          due_at: string
          error: string | null
          flow_id: string
          id: string
          inbound_id: string | null
          phone: string
          started_by: string
          state: string
          step_index: number
          steps: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          automatic?: boolean
          created_at?: string
          due_at: string
          error?: string | null
          flow_id: string
          id: string
          inbound_id?: string | null
          phone: string
          started_by: string
          state?: string
          step_index?: number
          steps: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          automatic?: boolean
          created_at?: string
          due_at?: string
          error?: string | null
          flow_id?: string
          id?: string
          inbound_id?: string | null
          phone?: string
          started_by?: string
          state?: string
          step_index?: number
          steps?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_flow_runs_flow_id_fkey"
            columns: ["flow_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_flows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_flow_runs_phone_fkey"
            columns: ["phone"]
            isOneToOne: false
            referencedRelation: "whatsapp_conversations"
            referencedColumns: ["phone"]
          },
        ]
      }
      whatsapp_flows: {
        Row: {
          enabled: boolean
          id: string
          keyword: string
          name: string
          steps: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          id?: string
          keyword?: string
          name: string
          steps: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          enabled?: boolean
          id?: string
          keyword?: string
          name?: string
          steps?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      whatsapp_job_reviews: {
        Row: {
          job_id: string
          reviewed_at: string
          reviewed_by: string
        }
        ComputedFields: never
        Insert: {
          job_id: string
          reviewed_at?: string
          reviewed_by: string
        }
        Update: {
          job_id?: string
          reviewed_at?: string
          reviewed_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_job_reviews_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: true
            referencedRelation: "whatsapp_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_jobs: {
        Row: {
          attempts: number
          completed_at: string | null
          created_at: string
          dedup_key: string
          id: string
          kind: string
          lease_until: string | null
          next_attempt_at: string
          payload: NonNullable<Json>
          phone: string
          processing_error: string | null
          provider_id: string | null
          state: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          completed_at?: string | null
          created_at?: string
          dedup_key: string
          id?: string
          kind: string
          lease_until?: string | null
          next_attempt_at?: string
          payload: NonNullable<Json>
          phone: string
          processing_error?: string | null
          provider_id?: string | null
          state?: string
        }
        Update: {
          attempts?: number
          completed_at?: string | null
          created_at?: string
          dedup_key?: string
          id?: string
          kind?: string
          lease_until?: string | null
          next_attempt_at?: string
          payload?: NonNullable<Json>
          phone?: string
          processing_error?: string | null
          provider_id?: string | null
          state?: string
        }
        Relationships: []
      }
      whatsapp_messages: {
        Row: {
          body: string | null
          created_at: string
          delivered_at: string | null
          direction: string
          error: string | null
          failed_at: string | null
          id: string
          kind: string
          media_id: string | null
          order_id: string | null
          phone: string
          provider_at: string
          read_at: string | null
          reply_to: string | null
          sent_at: string | null
          sent_by: string | null
          sent_by_name: string | null
          source: string
          status: string
          wa_message_id: string | null
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          delivered_at?: string | null
          direction: string
          error?: string | null
          failed_at?: string | null
          id?: string
          kind?: string
          media_id?: string | null
          order_id?: string | null
          phone: string
          provider_at?: string
          read_at?: string | null
          reply_to?: string | null
          sent_at?: string | null
          sent_by?: string | null
          sent_by_name?: string | null
          source?: string
          status?: string
          wa_message_id?: string | null
        }
        Update: {
          body?: string | null
          created_at?: string
          delivered_at?: string | null
          direction?: string
          error?: string | null
          failed_at?: string | null
          id?: string
          kind?: string
          media_id?: string | null
          order_id?: string | null
          phone?: string
          provider_at?: string
          read_at?: string | null
          reply_to?: string | null
          sent_at?: string | null
          sent_by?: string | null
          sent_by_name?: string | null
          source?: string
          status?: string
          wa_message_id?: string | null
        }
        Relationships: []
      }
      whatsapp_notes: {
        Row: {
          author_id: string
          author_name: string | null
          body: string
          created_at: string
          id: string
          phone: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          author_name?: string | null
          body: string
          created_at?: string
          id?: string
          phone: string
        }
        Update: {
          author_id?: string
          author_name?: string | null
          body?: string
          created_at?: string
          id?: string
          phone?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_notes_phone_fkey"
            columns: ["phone"]
            isOneToOne: false
            referencedRelation: "whatsapp_conversations"
            referencedColumns: ["phone"]
          },
        ]
      }
      whatsapp_order_requests: {
        Row: {
          accepted_by: string | null
          closed_at: string | null
          closed_by: string | null
          closed_by_name: string | null
          closed_reason: string | null
          created_at: string
          id: string
          inbound_id: string
          order_id: string | null
          order_number: number | null
          phone: string
          public_code: string | null
          quoted_total: number
          request: NonNullable<Json>
          source: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accepted_by?: string | null
          closed_at?: string | null
          closed_by?: string | null
          closed_by_name?: string | null
          closed_reason?: string | null
          created_at?: string
          id?: string
          inbound_id: string
          order_id?: string | null
          order_number?: number | null
          phone: string
          public_code?: string | null
          quoted_total: number
          request: NonNullable<Json>
          source?: string
          status?: string
          updated_at?: string
        }
        Update: {
          accepted_by?: string | null
          closed_at?: string | null
          closed_by?: string | null
          closed_by_name?: string | null
          closed_reason?: string | null
          created_at?: string
          id?: string
          inbound_id?: string
          order_id?: string | null
          order_number?: number | null
          phone?: string
          public_code?: string | null
          quoted_total?: number
          request?: NonNullable<Json>
          source?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_order_requests_phone_fkey"
            columns: ["phone"]
            isOneToOne: false
            referencedRelation: "whatsapp_conversations"
            referencedColumns: ["phone"]
          },
        ]
      }
      whatsapp_pending_statuses: {
        Row: {
          errors: Json | null
          id: string
          provider_at: string
          status: string
          wa_message_id: string
        }
        ComputedFields: never
        Insert: {
          errors?: Json | null
          id?: string
          provider_at: string
          status: string
          wa_message_id: string
        }
        Update: {
          errors?: Json | null
          id?: string
          provider_at?: string
          status?: string
          wa_message_id?: string
        }
        Relationships: []
      }
      whatsapp_promotion_permissions: {
        Row: {
          decision: string | null
          invitation_job_id: string | null
          invitation_message_id: string | null
          invitation_text: string
          invited_at: string | null
          phone: string
          response_at: string | null
          response_message_id: string | null
          response_text: string | null
        }
        ComputedFields: never
        Insert: {
          decision?: string | null
          invitation_job_id?: string | null
          invitation_message_id?: string | null
          invitation_text?: string
          invited_at?: string | null
          phone: string
          response_at?: string | null
          response_message_id?: string | null
          response_text?: string | null
        }
        Update: {
          decision?: string | null
          invitation_job_id?: string | null
          invitation_message_id?: string | null
          invitation_text?: string
          invited_at?: string | null
          phone?: string
          response_at?: string | null
          response_message_id?: string | null
          response_text?: string | null
        }
        Relationships: []
      }
      whatsapp_service_returns: {
        Row: {
          created_at: string
          id: string
          inbound_at: string
          job_id: string | null
          phone: string
          state: string
          target_shift: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          inbound_at: string
          job_id?: string | null
          phone: string
          state?: string
          target_shift: string
        }
        Update: {
          created_at?: string
          id?: string
          inbound_at?: string
          job_id?: string | null
          phone?: string
          state?: string
          target_shift?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_service_returns_phone_fkey"
            columns: ["phone"]
            isOneToOne: false
            referencedRelation: "whatsapp_conversations"
            referencedColumns: ["phone"]
          },
        ]
      }
      whatsapp_settings: {
        Row: {
          account_event: string | null
          account_state: string
          auto_reply_enabled: boolean
          auto_reply_text: string
          business: NonNullable<Json>
          id: number
          quick_replies: NonNullable<Json>
          stock_exhausted_until: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_event?: string | null
          account_state?: string
          auto_reply_enabled?: boolean
          auto_reply_text?: string
          business?: NonNullable<Json>
          id?: number
          quick_replies?: NonNullable<Json>
          stock_exhausted_until?: string | null
          updated_at?: string
        }
        Update: {
          account_event?: string | null
          account_state?: string
          auto_reply_enabled?: boolean
          auto_reply_text?: string
          business?: NonNullable<Json>
          id?: number
          quick_replies?: NonNullable<Json>
          stock_exhausted_until?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      whatsapp_webhook_events: {
        Row: {
          attempts: number
          delivery_id: string
          event: string
          id: string
          lease_until: string | null
          next_attempt_at: string
          payload: NonNullable<Json>
          processed_at: string | null
          processing_error: string | null
          received_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          delivery_id: string
          event: string
          id?: string
          lease_until?: string | null
          next_attempt_at?: string
          payload: NonNullable<Json>
          processed_at?: string | null
          processing_error?: string | null
          received_at?: string
        }
        Update: {
          attempts?: number
          delivery_id?: string
          event?: string
          id?: string
          lease_until?: string | null
          next_attempt_at?: string
          payload?: NonNullable<Json>
          processed_at?: string | null
          processing_error?: string | null
          received_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      add_courier_deduction: {
        Args: {
          p_amount: number
          p_courier_id: string
          p_date: string
          p_description: string
        }
        Returns: string
      }
      add_pdv_cashier_items: {
        Args: { items: Json; order_id: string }
        Returns: undefined
      }
      add_team_settlement_entry: {
        Args: {
          p_amount: number
          p_date: string
          p_description: string
          p_id: string
          p_kind: string
          p_person: string
        }
        Returns: string
      }
      adjust_pdv_order_values: {
        Args: { p_discount: number; p_extra: number; p_order: string }
        Returns: Json
      }
      advance_pdv_cashier_order: {
        Args: { new_status: string; order_id: string }
        Returns: undefined
      }
      apply_external_delivery_callback: {
        Args: {
          p_delivery_id: string
          p_event: string
          p_event_id: string
          p_occurred_at: string
          p_order_id: string
          p_payload: Json
          p_revision: number
          p_status: string
        }
        Returns: string
      }
      apply_ultrabrasa_fiscal_20261223: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      archive_unlinked_receipt: { Args: { _id: string }; Returns: undefined }
      assert_courier_marmita_stock: {
        Args: {
          p_courier_id: string
          p_delivery_ids: string[]
          p_exclude_route_id?: string
        }
        Returns: undefined
      }
      bind_courier_android_device: {
        Args: {
          p_code_hash: string
          p_fcm_token?: string
          p_secret_hash: string
        }
        Returns: Json
      }
      bulk_advance_pdv_cashier_orders: {
        Args: { action: string }
        Returns: number
      }
      bulk_depart_ready_orders: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      cancel_courier_deduction: {
        Args: { p_id: string; p_reason: string }
        Returns: string
      }
      cancel_pdv_cashier_order: {
        Args: { order_id: string }
        Returns: undefined
      }
      cashier_session_status: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      catalog_daily_drink_allowed: { Args: { p: Json }; Returns: boolean }
      catalog_delivery_coordinates: { Args: { a: Json }; Returns: Json }
      catalog_place_order: {
        Args: { _client_key: string; _order: Json }
        Returns: Json
      }
      claim_night_delivery_qr: { Args: { p_token: string }; Returns: Json }
      claim_pdv_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      clock_courier_shift: {
        Args: { p_action: string; p_shift: string }
        Returns: undefined
      }
      close_cashier_session: { Args: { p_amount: number }; Returns: boolean }
      close_pdv_order: {
        Args: { _id: string; _reason: string }
        Returns: undefined
      }
      close_whatsapp_request: {
        Args: { _id: string; _reason: string }
        Returns: undefined
      }
      complete_courier_delivery: {
        Args: { p_delivery_id: string; p_receipt_answer: string }
        Returns: undefined
      }
      complete_external_delivery_outbox: {
        Args: {
          p_error?: string
          p_ok: boolean
          p_order_id: string
          p_version: number
        }
        Returns: undefined
      }
      confirm_receipt_payment: {
        Args: { _id: string; _method?: string }
        Returns: Json
      }
      confirm_receipt_payments_batch: {
        Args: { _ids: string[]; _method?: string }
        Returns: Json
      }
      confirm_receipt_without_order: {
        Args: { _id: string; _method?: string }
        Returns: Json
      }
      courier_android_exchange: {
        Args: {
          p_accuracy?: number
          p_action: string
          p_latitude?: number
          p_longitude?: number
          p_observed_at?: string
          p_secret_hash: string
        }
        Returns: Json
      }
      courier_direct_sale: {
        Args: {
          p_customer?: string
          p_method: string
          p_quantity: number
          p_request: string
        }
        Returns: Json
      }
      courier_has_open_shift: {
        Args: { p_courier_id: string }
        Returns: boolean
      }
      courier_receipt_category: {
        Args: {
          p_departed_at: string
          p_paid_at: number
          p_payment: Json
          p_saved_category?: string
        }
        Returns: string
      }
      create_courier_device_pair: {
        Args: { p_code_hash: string }
        Returns: undefined
      }
      delivery_district_neighborhood_key: {
        Args: { value: string }
        Returns: string
      }
      delivery_marmita_quantity: {
        Args: { p_order_id: string }
        Returns: number
      }
      delivery_qr_has_observation: {
        Args: { p_note: string }
        Returns: boolean
      }
      delivery_qr_special_marmita: { Args: { p_order: Json }; Returns: boolean }
      delivery_staff: { Args: Record<PropertyKey, never>; Returns: boolean }
      depart_delivery: {
        Args: { _courier?: string; _order: string }
        Returns: undefined
      }
      disable_courier_location: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      edit_pdv_paid_order: {
        Args: {
          details: Json
          input_items: Json
          order_id: string
          order_note: string
        }
        Returns: Json
      }
      exchange_courier_deliveries: {
        Args: {
          p_first_courier: string
          p_first_delivery: string
          p_second_courier: string
          p_second_delivery: string
        }
        Returns: undefined
      }
      expire_whatsapp_stock_exhausted: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      finish_delivery_route: {
        Args: { new_status: string; route_id: string }
        Returns: undefined
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      issue_night_delivery_qr: { Args: { p_order_id: string }; Returns: string }
      kitchen_shift_period: { Args: { _at: string }; Returns: string }
      lease_courier_push_jobs: {
        Args: Record<PropertyKey, never>
        Returns: {
          device_id: string
          job_id: string
          token: string
        }[]
      }
      lease_external_delivery_outbox: {
        Args: { p_limit: number }
        Returns: {
          order_id: string
          version: number
        }[]
      }
      link_payment_receipt: {
        Args: { _id: string; _request: string }
        Returns: undefined
      }
      list_delivery_courier_accounts: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          name: string
        }[]
      }
      lookup_delivery_addresses: {
        Args: { phone_query: string }
        Returns: Json
      }
      manage_courier_time: {
        Args: {
          p_amount: number
          p_courier_id: string
          p_day: string
          p_entry_at: string
          p_entry_id: string
          p_exit_at: string
          p_expected_updated_at?: string
          p_paid_amount: number
          p_reason: string
          p_shift: string
        }
        Returns: string
      }
      mark_courier_arrival: {
        Args: { delivery_id: string }
        Returns: undefined
      }
      mark_receipt_for_request: {
        Args: { _id: string; _request: string }
        Returns: undefined
      }
      mark_receipt_received: {
        Args: { _id: string; _order: string }
        Returns: undefined
      }
      normalize_phone: { Args: { _raw: string }; Returns: string }
      open_cashier_session: {
        Args: { p_amount: number; p_shift: string }
        Returns: Json
      }
      open_kitchen_shift: {
        Args: { p_code: string; p_expected?: string }
        Returns: Json
      }
      open_pdv_cash: { Args: { _initial?: number }; Returns: undefined }
      pay_pdv_adjusted: {
        Args: {
          p_discount: number
          p_extra: number
          p_mark_ready?: boolean
          p_method: string
          p_order: string
        }
        Returns: undefined
      }
      pay_pdv_balance: {
        Args: { order_id: string; payment_method: string }
        Returns: undefined
      }
      pay_pdv_cashier: {
        Args: { order_id: string; payment_method: string }
        Returns: undefined
      }
      pay_pdv_employee_consumption: {
        Args: {
          p_discount: number
          p_entry: string
          p_extra: number
          p_mark_ready?: boolean
          p_order: string
          p_person: string
        }
        Returns: Json
      }
      pay_pdv_kitchen: {
        Args: { order_id: string; payment_method: string }
        Returns: undefined
      }
      pay_pdv_split: {
        Args: {
          p_discount: number
          p_extra: number
          p_mark_ready?: boolean
          p_order: string
          p_payments: Json
        }
        Returns: undefined
      }
      pdv_claim_print: { Args: { _token: string }; Returns: Json }
      pdv_claim_print_internal: {
        Args: { _native_only: boolean; _token: string }
        Returns: Json
      }
      pdv_device_claim_print: { Args: { _token: string }; Returns: Json }
      pdv_device_finish_print: {
        Args: { _job: string; _lease: string; _outcome: string; _token: string }
        Returns: undefined
      }
      pdv_device_ping_print_station: {
        Args: { _token: string }
        Returns: boolean
      }
      pdv_device_print_status: { Args: { _token: string }; Returns: Json }
      pdv_disable_print_station: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      pdv_finish_print: {
        Args: { _job: string; _lease: string; _outcome: string; _token: string }
        Returns: undefined
      }
      pdv_finish_print_internal: {
        Args: {
          _job: string
          _lease: string
          _native_only: boolean
          _outcome: string
          _token: string
        }
        Returns: undefined
      }
      pdv_order_has_confirmed_payment: {
        Args: { _order: Json }
        Returns: boolean
      }
      pdv_order_has_confirmed_pix: { Args: { _order: Json }; Returns: boolean }
      pdv_pair_print_station: {
        Args: { _label: string; _token: string }
        Returns: undefined
      }
      pdv_ping_print_station: { Args: { _token: string }; Returns: boolean }
      pdv_ping_print_station_internal: {
        Args: { _native_only: boolean; _token: string }
        Returns: boolean
      }
      pdv_print_station_status: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      pdv_receipt_paid_pix_order: {
        Args: {
          _order_id: string
          _phone: string
          _received: string
          _request_id: string
          _snapshot: Json
        }
        Returns: string
      }
      pdv_receipt_settled_order: {
        Args: {
          _order_id: string
          _phone: string
          _received: string
          _request_id: string
          _snapshot: Json
        }
        Returns: string
      }
      pdv_receipt_settled_resolution: {
        Args: {
          _receipt: Omit<
            Database["public"]["Tables"]["payment_receipts"]["Row"],
            Database["public"]["Tables"]["payment_receipts"]["ComputedFields"]
          >
          _snapshot: Json
        }
        Returns: {
          next_state: string
          oid: string
          receipt_reason: string
        }[]
      }
      pdv_resolve_print: {
        Args: { _action: string; _job: string }
        Returns: undefined
      }
      pdv_route_print: {
        Args: {
          _automatic: boolean
          _order_id: string
          _request: string
          _target: string
        }
        Returns: Json
      }
      pdv_search_text: { Args: { value: string }; Returns: string }
      prepare_fiscal_composed_order: {
        Args: {
          p_claim?: boolean
          p_environment?: number
          p_expected?: Json
          p_expected_issuer?: string
          p_frozen_order?: Json
          p_order_id: string
          p_user_id: string
        }
        Returns: Json
      }
      prepare_fiscal_composed_test_order: {
        Args: {
          p_claim?: boolean
          p_expected?: Json
          p_frozen_order?: Json
          p_order_id: string
          p_user_id: string
        }
        Returns: Json
      }
      prepare_fiscal_test_order: {
        Args: { p_claim?: boolean; p_order_id: string; p_user_id: string }
        Returns: Json
      }
      purge_person_history: {
        Args: {
          p_confirmation?: string
          p_execute?: boolean
          p_id: string
          p_kind: string
        }
        Returns: Json
      }
      read_courier_deductions: {
        Args: { p_courier_id: string; p_month: string }
        Returns: Json
      }
      read_courier_direct_sales: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      read_courier_month: {
        Args: { p_courier_id: string; p_month: string }
        Returns: Json
      }
      read_courier_operations: {
        Args: { p_from?: string; p_to?: string }
        Returns: Json
      }
      read_courier_settlement: { Args: { p_day?: string }; Returns: Json }
      read_delivery_board: { Args: Record<PropertyKey, never>; Returns: Json }
      read_delivery_board_scoped: {
        Args: { p_active_only: boolean }
        Returns: Json
      }
      read_delivery_district_config: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      read_delivery_operational_report: {
        Args: { p_from: string; p_to: string }
        Returns: Json
      }
      read_delivery_payment_review: { Args: { p_day?: string }; Returns: Json }
      read_delivery_receivables: { Args: { p_day?: string }; Returns: Json }
      read_fiscal_order_candidates: {
        Args: { p_search?: string }
        Returns: Json
      }
      read_pdv_cashier: { Args: Record<PropertyKey, never>; Returns: Json }
      read_pdv_operator: { Args: Record<PropertyKey, never>; Returns: Json }
      read_public_catalog: { Args: Record<PropertyKey, never>; Returns: Json }
      read_team_consumption_people: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      read_team_settlement: {
        Args: {
          p_from: string
          p_offset?: number
          p_person?: string
          p_to: string
        }
        Returns: Json
      }
      record_payment_receipt: {
        Args: {
          _compatible: boolean
          _evidence: Json
          _hash: string
          _message: string
          _path: string
          _reason: string
          _request: string
        }
        Returns: string
      }
      record_payment_receipt_input: { Args: { _input: Json }; Returns: string }
      register_courier_push_token: {
        Args: { p_secret_hash: string; p_token: string }
        Returns: undefined
      }
      register_staff_receipt: {
        Args: { _message: string; _order: string; _path: string }
        Returns: string
      }
      reject_delivery_customer_paid: {
        Args: { p_order_id: string }
        Returns: undefined
      }
      release_delivery_assignment: {
        Args: { p_delivery_id: string; p_expected_courier_id: string }
        Returns: undefined
      }
      reopen_archived_receipt: { Args: { _id: string }; Returns: undefined }
      reorder_courier_deliveries: {
        Args: {
          p_courier_id: string
          p_expected_order: string[]
          p_new_order: string[]
        }
        Returns: undefined
      }
      reorder_delivery_route: {
        Args: {
          p_expected_order: string[]
          p_new_order: string[]
          p_route_id: string
        }
        Returns: undefined
      }
      report_delivery_customer_paid: {
        Args: { p_order_id: string }
        Returns: undefined
      }
      reset_pdv_operation_maintenance: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      review_payment_receipt: {
        Args: { _confirm: boolean; _id: string; _reason: string }
        Returns: undefined
      }
      revoke_pdv_access: { Args: { target: string }; Returns: undefined }
      save_catalog_daily_offer: { Args: { _input: Json }; Returns: undefined }
      save_catalog_product: {
        Args: {
          _description: string
          _featured: boolean
          _illustrative: boolean
          _image_url: string
          _product_id: string
          _published: boolean
          _sort: number
        }
        Returns: undefined
      }
      save_customer_delivery_address: {
        Args: { address_id?: string; customer: string; input?: Json }
        Returns: undefined
      }
      save_delivery_courier: {
        Args: {
          account_id?: string
          courier_id?: string
          courier_name?: string
          courier_phone?: string
        }
        Returns: string
      }
      save_delivery_district_config: {
        Args: { p_districts: Json; p_revision: number }
        Returns: Json
      }
      save_delivery_operating_hours: {
        Args: { p_days: number[]; p_end: string; p_start: string }
        Returns: undefined
      }
      save_delivery_route: {
        Args: {
          courier?: string
          origin_address?: string
          route_id?: string
          route_name?: string
          stops?: string[]
        }
        Returns: string
      }
      save_pdv_cashier_product: {
        Args: {
          product_category: string
          product_id: string
          product_name: string
          product_price: number
          product_stock: number
        }
        Returns: undefined
      }
      save_pdv_state: {
        Args: { expected_revision: number; payload: Json }
        Returns: {
          data: NonNullable<Json>
          id: number
          revision: number
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "pdv_state"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      save_product_fiscal_emission_profile: {
        Args: { input: Json }
        Returns: Json
      }
      save_product_fiscal_profile: { Args: { input: Json }; Returns: Json }
      save_wa_robot_message: {
        Args: { p_key: string; p_keywords: Json; p_text: string }
        Returns: undefined
      }
      save_wa_robot_message_media: {
        Args: {
          p_key: string
          p_keywords: Json
          p_media?: Json
          p_text: string
        }
        Returns: undefined
      }
      search_pdv_order_history: { Args: { p_query: string }; Returns: Json }
      set_catalog_product_promotion: {
        Args: {
          p_expected_price: number
          p_expected_regular: number
          p_product_id: string
          p_promotion_price: number
        }
        Returns: Json
      }
      set_courier_availability: {
        Args: { p_status: string }
        Returns: undefined
      }
      set_courier_marmita_stock:
        | {
            Args: { p_courier_id: string; p_mode?: string; p_quantity: number }
            Returns: undefined
          }
        | {
            Args: {
              p_courier_id: string
              p_mode?: string
              p_product_id?: string
              p_product_name?: string
              p_quantity: number
              p_reason?: string
            }
            Returns: undefined
          }
      set_courier_shift_payment: {
        Args: { p_entry_id: string; p_paid_amount: number }
        Returns: undefined
      }
      set_delivery_courier_availability: {
        Args: { p_courier_id: string; p_status: string }
        Returns: undefined
      }
      set_delivery_courier_color: {
        Args: { p_color: string; p_courier_id: string }
        Returns: undefined
      }
      set_delivery_courier_state: {
        Args: { p_action: string; p_courier_id: string }
        Returns: undefined
      }
      set_delivery_urgency: {
        Args: { p_delivery_id: string; p_urgent: boolean }
        Returns: undefined
      }
      set_pdv_order_invoice: {
        Args: { invoice: Json; order_id: string }
        Returns: Json
      }
      set_pdv_role: {
        Args: {
          new_role: Database["public"]["Enums"]["app_role"]
          target: string
        }
        Returns: undefined
      }
      set_whatsapp_auto_reply: { Args: { _enabled: boolean }; Returns: boolean }
      set_whatsapp_stock_exhausted: {
        Args: { _enabled: boolean }
        Returns: boolean
      }
      set_whatsapp_stock_exhausted_three_hours: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      start_delivery_route: { Args: { route_id: string }; Returns: undefined }
      submit_pdv_cashier_adjusted: {
        Args: { p_direct?: boolean; p_payment_method?: string; request: Json }
        Returns: Json
      }
      submit_pdv_cashier_direct_paid: {
        Args: { payment_method: string; request: Json }
        Returns: Json
      }
      submit_pdv_cashier_employee: {
        Args: { p_entry: string; p_person: string; request: Json }
        Returns: Json
      }
      submit_pdv_cashier_paid: {
        Args: { payment_method: string; request: Json }
        Returns: Json
      }
      submit_pdv_cashier_split: {
        Args: { p_direct?: boolean; p_payments: Json; request: Json }
        Returns: Json
      }
      submit_pdv_operator: { Args: { request: Json }; Returns: Json }
      submit_pdv_operator_with_contact: {
        Args: { request: Json }
        Returns: Json
      }
      sync_production_order_invoice: {
        Args: { p_issue_id: string }
        Returns: boolean
      }
      transfer_delivery: {
        Args: { delivery_id: string; new_courier_id: string }
        Returns: string
      }
      ultrabrasa_read_meta_performance_v1: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      ultrabrasa_read_operational_health_v1: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      ultrabrasa_read_pdv_delta_v1: {
        Args: { p_base_revision: number; p_inventory: Json }
        Returns: Json
      }
      ultrabrasa_read_recovery_work_v1: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      update_courier_location: {
        Args: { p_accuracy?: number; p_latitude: number; p_longitude: number }
        Returns: undefined
      }
      update_customer_identity: {
        Args: { _id: string; _name: string; _phone: string }
        Returns: undefined
      }
      update_delivery_address: {
        Args: { delivery_id: string; input: Json }
        Returns: undefined
      }
      update_delivery_status: {
        Args: { delivery_id: string; issue?: string; new_status: string }
        Returns: undefined
      }
      update_pdv_open_order: {
        Args: { input_items: Json; order_id: string; order_note?: string }
        Returns: Json
      }
      update_pdv_open_order_details: {
        Args: {
          details: Json
          input_items: Json
          order_id: string
          order_note: string
        }
        Returns: Json
      }
      update_team_settlement_entry: {
        Args: {
          p_cancel?: boolean
          p_id: string
          p_reason?: string
          p_settled: number
        }
        Returns: undefined
      }
      valid_person_name: { Args: { _n: string }; Returns: boolean }
      validate_delivery_input: { Args: { input: Json }; Returns: undefined }
      wa_accept_request: { Args: { _id: string }; Returns: Json }
      wa_apply_status: {
        Args: { _at: string; _errors: Json; _id: string; _status: string }
        Returns: boolean
      }
      wa_archive_job_review: {
        Args: { _archive: boolean; _id: string }
        Returns: boolean
      }
      wa_auto_accept_request: { Args: { _id: string }; Returns: Json }
      wa_can_restart_shift: {
        Args: {
          _active: boolean
          _assigned: string
          _confirmed: string
          _inbound: string
          _paused: boolean
          _reason: string
        }
        Returns: boolean
      }
      wa_claim_flow_run: {
        Args: Record<PropertyKey, never>
        Returns: {
          automatic: boolean
          created_at: string
          due_at: string
          error: string | null
          flow_id: string
          id: string
          inbound_id: string | null
          phone: string
          started_by: string
          state: string
          step_index: number
          steps: NonNullable<Json>
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "whatsapp_flow_runs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      wa_claim_job: {
        Args: Record<PropertyKey, never>
        Returns: {
          attempts: number
          completed_at: string | null
          created_at: string
          dedup_key: string
          id: string
          kind: string
          lease_until: string | null
          next_attempt_at: string
          payload: NonNullable<Json>
          phone: string
          processing_error: string | null
          provider_id: string | null
          state: string
        }[]
        SetofOptions: {
          from: "*"
          to: "whatsapp_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      wa_confirm_request: {
        Args: {
          _inbound_id: string
          _phone: string
          _request: Json
          _total: number
          _version: number
        }
        Returns: string
      }
      wa_conversation_action: {
        Args: { _action: string; _body?: string; _phone: string }
        Returns: undefined
      }
      wa_customer_card: { Args: { _phone: string }; Returns: Json }
      wa_edit_request: { Args: { _id: string; _patch: Json }; Returns: Json }
      wa_is_stock_closure_reply: {
        Args: {
          _automatic: boolean
          _body: string
          _job_key: string
          _source: string
        }
        Returns: boolean
      }
      wa_next_service_shift: { Args: { _at: string }; Returns: string }
      wa_prepare_manual_promotion_invitation: {
        Args: { _key: string; _phone: string; _text: string }
        Returns: boolean
      }
      wa_prepare_promotion_invitation: {
        Args: { _job: string; _phone: string; _text: string }
        Returns: boolean
      }
      wa_prepare_service_returns: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      wa_prune_history: { Args: Record<PropertyKey, never>; Returns: undefined }
      wa_read_job_reviews: {
        Args: { _archived?: boolean; _limit?: number; _offset?: number }
        Returns: Json
      }
      wa_reconcile: { Args: { _id: string }; Returns: undefined }
      wa_reconcile_job_reviews: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      wa_record_promotion_choice: {
        Args: { _inbound_id: string; _phone: string }
        Returns: boolean
      }
      wa_record_promotion_invitation: {
        Args: { _job: string; _phone: string; _provider_id: string }
        Returns: undefined
      }
      wa_reject_request: { Args: { _id: string }; Returns: undefined }
      wa_service_return_allowed: { Args: { _id: string }; Returns: boolean }
      wa_service_return_window: {
        Args: { _inbound: string; _now: string; _target: string }
        Returns: boolean
      }
      wa_staff: { Args: Record<PropertyKey, never>; Returns: boolean }
      wa_staff_list: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          name: string
        }[]
      }
      wa_store_inbound: { Args: { _message: Json }; Returns: boolean }
      wa_touch_inbound: {
        Args: { _at: string; _body: string; _name: string; _phone: string }
        Returns: undefined
      }
      whatsapp_customer_name_valid: {
        Args: { _name: string }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "operator" | "cashier" | "courier"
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
    Enums: {
      app_role: ["admin", "operator", "cashier", "courier"],
    },
  },
} as const
