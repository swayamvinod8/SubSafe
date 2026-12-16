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
      demo_samples: {
        Row: {
          brand: string
          detected_allergens: string[]
          id: string
          ingredient_name: string
          ingredient_text: string
          label: string
          may_contain_allergens: string[]
        }
        Insert: {
          brand: string
          detected_allergens: string[]
          id?: string
          ingredient_name: string
          ingredient_text: string
          label: string
          may_contain_allergens?: string[]
        }
        Update: {
          brand?: string
          detected_allergens?: string[]
          id?: string
          ingredient_name?: string
          ingredient_text?: string
          label?: string
          may_contain_allergens?: string[]
        }
        Relationships: []
      }
      ingredients: {
        Row: {
          active_allergens: string[]
          active_brand: string
          allergens_unverified: boolean
          category: string
          default_allergens: string[]
          default_barcode: string | null
          default_brand: string
          id: string
          is_substituted: boolean
          name: string
          restaurant_id: string
          updated_at: string
        }
        Insert: {
          active_allergens?: string[]
          active_brand: string
          allergens_unverified?: boolean
          category?: string
          default_allergens?: string[]
          default_barcode?: string | null
          default_brand: string
          id?: string
          is_substituted?: boolean
          name: string
          restaurant_id: string
          updated_at?: string
        }
        Update: {
          active_allergens?: string[]
          active_brand?: string
          allergens_unverified?: boolean
          category?: string
          default_allergens?: string[]
          default_barcode?: string | null
          default_brand?: string
          id?: string
          is_substituted?: boolean
          name?: string
          restaurant_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      known_products: {
        Row: {
          barcode: string | null
          brand: string
          confirmed_kitchens: number
          detected_allergens: string[]
          first_seen_at: string
          id: string
          ingredient_text: string
          label_changed_at: string | null
          last_confirmed_at: string
          may_contain_allergens: string[]
          normalized_key: string
          previous_detected_allergens: string[] | null
          product: string
        }
        Insert: {
          barcode?: string | null
          brand: string
          confirmed_kitchens?: number
          detected_allergens?: string[]
          first_seen_at?: string
          id?: string
          ingredient_text: string
          label_changed_at?: string | null
          last_confirmed_at?: string
          may_contain_allergens?: string[]
          normalized_key: string
          previous_detected_allergens?: string[] | null
          product?: string
        }
        Update: {
          barcode?: string | null
          brand?: string
          confirmed_kitchens?: number
          detected_allergens?: string[]
          first_seen_at?: string
          id?: string
          ingredient_text?: string
          label_changed_at?: string | null
          last_confirmed_at?: string
          may_contain_allergens?: string[]
          normalized_key?: string
          previous_detected_allergens?: string[] | null
          product?: string
        }
        Relationships: []
      }
      menu_items: {
        Row: {
          category: string
          description: string
          id: string
          name: string
          price: number | null
          restaurant_id: string
          sort_order: number
          static_allergens: string[]
          updated_at: string
        }
        Insert: {
          category?: string
          description?: string
          id?: string
          name: string
          price?: number | null
          restaurant_id: string
          sort_order?: number
          static_allergens?: string[]
          updated_at?: string
        }
        Update: {
          category?: string
          description?: string
          id?: string
          name?: string
          price?: number | null
          restaurant_id?: string
          sort_order?: number
          static_allergens?: string[]
          updated_at?: string
        }
        Relationships: []
      }
      network_alert_acks: {
        Row: {
          acknowledged_at: string
          alert_id: string
          restaurant_id: string
          user_id: string | null
        }
        Insert: {
          acknowledged_at?: string
          alert_id: string
          restaurant_id: string
          user_id?: string | null
        }
        Update: {
          acknowledged_at?: string
          alert_id?: string
          restaurant_id?: string
          user_id?: string | null
        }
        Relationships: []
      }
      network_alerts: {
        Row: {
          barcode: string | null
          base_ingredient: string
          created_at: string
          distributor_route: string
          from_restaurant_id: string
          id: string
          new_allergens: string[]
          product_name: string
          resolved_at: string | null
          substitution_log_id: string
        }
        Insert: {
          barcode?: string | null
          base_ingredient: string
          created_at?: string
          distributor_route: string
          from_restaurant_id: string
          id?: string
          new_allergens: string[]
          product_name: string
          resolved_at?: string | null
          substitution_log_id: string
        }
        Update: {
          barcode?: string | null
          base_ingredient?: string
          created_at?: string
          distributor_route?: string
          from_restaurant_id?: string
          id?: string
          new_allergens?: string[]
          product_name?: string
          resolved_at?: string | null
          substitution_log_id?: string
        }
        Relationships: []
      }
      product_observations: {
        Row: {
          created_at: string
          detected_allergens: string[]
          id: string
          may_contain_allergens: string[]
          product_id: string
          restaurant_id: string | null
          user_id: string | null
        }
        Insert: {
          created_at?: string
          detected_allergens: string[]
          id?: string
          may_contain_allergens: string[]
          product_id: string
          restaurant_id?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          detected_allergens?: string[]
          id?: string
          may_contain_allergens?: string[]
          product_id?: string
          restaurant_id?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      recipe_ingredients: {
        Row: {
          ingredient_id: string
          menu_item_id: string
          restaurant_id: string
        }
        Insert: {
          ingredient_id: string
          menu_item_id: string
          restaurant_id: string
        }
        Update: {
          ingredient_id?: string
          menu_item_id?: string
          restaurant_id?: string
        }
        Relationships: []
      }
      restaurant_invites: {
        Row: {
          accepted_at: string | null
          created_at: string
          email: string
          id: string
          invited_by: string | null
          restaurant_id: string
          role: string
        }
        Insert: {
          accepted_at?: string | null
          created_at?: string
          email: string
          id?: string
          invited_by?: string | null
          restaurant_id: string
          role: string
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          email?: string
          id?: string
          invited_by?: string | null
          restaurant_id?: string
          role?: string
        }
        Relationships: []
      }
      restaurant_members: {
        Row: {
          created_at: string
          email: string
          restaurant_id: string
          role: string
          user_id: string
        }
        Insert: {
          created_at?: string
          email?: string
          restaurant_id: string
          role: string
          user_id: string
        }
        Update: {
          created_at?: string
          email?: string
          restaurant_id?: string
          role?: string
          user_id?: string
        }
        Relationships: []
      }
      restaurants: {
        Row: {
          city: string
          created_at: string
          distributor_route: string
          id: string
          is_demo: boolean
          name: string
          slug: string
          timezone: string
        }
        Insert: {
          city?: string
          created_at?: string
          distributor_route?: string
          id?: string
          is_demo?: boolean
          name: string
          slug: string
          timezone?: string
        }
        Update: {
          city?: string
          created_at?: string
          distributor_route?: string
          id?: string
          is_demo?: boolean
          name?: string
          slug?: string
          timezone?: string
        }
        Relationships: []
      }
      scan_events: {
        Row: {
          created_at: string
          id: string
          kind: string
          product_id: string | null
          restaurant_id: string
          user_id: string | null
        }
        Insert: {
          created_at?: string
          id: string
          kind: string
          product_id?: string | null
          restaurant_id: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          product_id?: string | null
          restaurant_id?: string
          user_id?: string | null
        }
        Relationships: []
      }
      substitution_logs: {
        Row: {
          affected_menu_items: string[]
          barcode: string | null
          created_at: string
          detected_allergens: string[]
          ended_at: string | null
          ended_reason: string | null
          expected_end_date: string | null
          extracted_ingredients: string | null
          id: string
          ingredient_id: string
          known_product_id: string | null
          last_confirmed_at: string
          may_contain_allergens: string[]
          newly_added_allergens: string[]
          photo_url: string | null
          published_by: string | null
          restaurant_id: string
          scanned_brand: string
          source: string
          status: string
        }
        Insert: {
          affected_menu_items?: string[]
          barcode?: string | null
          created_at?: string
          detected_allergens?: string[]
          ended_at?: string | null
          ended_reason?: string | null
          expected_end_date?: string | null
          extracted_ingredients?: string | null
          id?: string
          ingredient_id: string
          known_product_id?: string | null
          last_confirmed_at?: string
          may_contain_allergens?: string[]
          newly_added_allergens?: string[]
          photo_url?: string | null
          published_by?: string | null
          restaurant_id: string
          scanned_brand: string
          source: string
          status?: string
        }
        Update: {
          affected_menu_items?: string[]
          barcode?: string | null
          created_at?: string
          detected_allergens?: string[]
          ended_at?: string | null
          ended_reason?: string | null
          expected_end_date?: string | null
          extracted_ingredients?: string | null
          id?: string
          ingredient_id?: string
          known_product_id?: string | null
          last_confirmed_at?: string
          may_contain_allergens?: string[]
          newly_added_allergens?: string[]
          photo_url?: string | null
          published_by?: string | null
          restaurant_id?: string
          scanned_brand?: string
          source?: string
          status?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accept_my_invites: {
        Args: never
        Returns: number
      }
      acknowledge_network_alert: {
        Args: { p_alert_id: string; p_restaurant_id: string }
        Returns: undefined
      }
      allergen_list: {
        Args: never
        Returns: string[]
      }
      can_manage: {
        Args: { p_restaurant_id: string }
        Returns: boolean
      }
      can_see_alert: {
        Args: { p_alert: unknown }
        Returns: boolean
      }
      can_see_restaurant: {
        Args: { p_restaurant_id: string }
        Returns: boolean
      }
      cancel_invite: {
        Args: { p_invite_id: string }
        Returns: undefined
      }
      claim_ai_scan: {
        Args: { p_restaurant_id: string; p_user_id: string; p_event_id: string; p_kind?: string; p_daily_limit?: number }
        Returns: boolean
      }
      confirm_still_using: {
        Args: { p_log_id: string; p_new_end_date?: string }
        Returns: undefined
      }
      create_restaurant: {
        Args: { p_name: string; p_slug: string; p_city?: string; p_distributor_route?: string; p_timezone?: string }
        Returns: string
      }
      delete_ingredient: {
        Args: { p_restaurant_id: string; p_ingredient_id: string }
        Returns: undefined
      }
      delete_menu_item: {
        Args: { p_restaurant_id: string; p_item_id: string }
        Returns: undefined
      }
      end_swap: {
        Args: { p_log_id: string; p_reason: string }
        Returns: undefined
      }
      expire_due_swaps: {
        Args: never
        Returns: Json
      }
      guest_menu_live: {
        Args: { p_slug: string }
        Returns: {
          id: string
          name: string
          category: string
          description: string
          price: number
          current_allergens: string[]
          has_substitution: boolean
          added_allergens: string[]
          may_contain_allergens: string[]
          changed_at: string
          last_updated: string
        }[]
      }
      has_any_membership: {
        Args: never
        Returns: boolean
      }
      import_menu: {
        Args: { p_restaurant_id: string; p_menu: Json }
        Returns: Json
      }
      invite_member: {
        Args: { p_restaurant_id: string; p_email: string; p_role: string }
        Returns: undefined
      }
      is_allergen_list: {
        Args: { a: string[] }
        Returns: boolean
      }
      is_member: {
        Args: { p_restaurant_id: string }
        Returns: boolean
      }
      jsonb_text_array: {
        Args: { j: Json }
        Returns: string[]
      }
      lookup_barcode: {
        Args: { p_restaurant_id: string; p_barcode: string; p_event_id: string }
        Returns: {
          barcode: string | null
          brand: string
          confirmed_kitchens: number
          detected_allergens: string[]
          first_seen_at: string
          id: string
          ingredient_text: string
          label_changed_at: string | null
          last_confirmed_at: string
          may_contain_allergens: string[]
          normalized_key: string
          previous_detected_allergens: string[] | null
          product: string
        }
        SetofOptions: {
          from: "*"
          to: "known_products"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      member_role: {
        Args: { p_restaurant_id: string }
        Returns: string
      }
      normalize_product_key: {
        Args: { p_brand: string; p_product: string }
        Returns: string
      }
      pick_known_product: {
        Args: { p_restaurant_id: string; p_product_id: string; p_event_id: string }
        Returns: {
          barcode: string | null
          brand: string
          confirmed_kitchens: number
          detected_allergens: string[]
          first_seen_at: string
          id: string
          ingredient_text: string
          label_changed_at: string | null
          last_confirmed_at: string
          may_contain_allergens: string[]
          normalized_key: string
          previous_detected_allergens: string[] | null
          product: string
        }
        SetofOptions: {
          from: "*"
          to: "known_products"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      product_library_stats: {
        Args: { p_restaurant_id: string }
        Returns: Json
      }
      publish_substitution: {
        Args: { p_review: Json }
        Returns: string
      }
      recent_products: {
        Args: { p_restaurant_id: string; p_limit?: number }
        Returns: {
          barcode: string | null
          brand: string
          confirmed_kitchens: number
          detected_allergens: string[]
          first_seen_at: string
          id: string
          ingredient_text: string
          label_changed_at: string | null
          last_confirmed_at: string
          may_contain_allergens: string[]
          normalized_key: string
          previous_detected_allergens: string[] | null
          product: string
        }[]
        SetofOptions: {
          from: "*"
          to: "known_products"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      record_confirmed_product: {
        Args: { p_restaurant_id: string; p_barcode: string; p_brand: string; p_product: string; p_text: string; p_detected: string[]; p_may_contain: string[] }
        Returns: string
      }
      remove_member: {
        Args: { p_restaurant_id: string; p_user_id: string }
        Returns: undefined
      }
      require_role: {
        Args: { p_restaurant_id: string; p_roles: string[] }
        Returns: string
      }
      reset_demo_restaurants: {
        Args: never
        Returns: number
      }
      restaurant_public: {
        Args: { p_slug: string }
        Returns: {
          id: string
          slug: string
          name: string
          city: string
          is_demo: boolean
        }[]
      }
      restaurant_today: {
        Args: { p_restaurant_id: string }
        Returns: string
      }
      save_ingredient: {
        Args: { p_restaurant_id: string; p_ingredient_id: string; p_name: string; p_category: string; p_brand: string; p_allergens: string[]; p_barcode: string }
        Returns: string
      }
      save_menu_item: {
        Args: { p_restaurant_id: string; p_item_id: string; p_name: string; p_category: string; p_description: string; p_price: number; p_static_allergens: string[]; p_ingredient_ids: string[] }
        Returns: string
      }
      setup_demo_user: {
        Args: { p_user_id: string }
        Returns: number
      }
      sorted_allergens: {
        Args: { a: string[] }
        Returns: string[]
      }
      try_uuid: {
        Args: { p: string }
        Returns: string
      }
      update_restaurant: {
        Args: { p_restaurant_id: string; p_name: string; p_city: string; p_distributor_route: string; p_timezone: string }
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

export type Tables<T extends keyof DefaultSchema["Tables"]> = DefaultSchema["Tables"][T]["Row"]
export type TablesInsert<T extends keyof DefaultSchema["Tables"]> = DefaultSchema["Tables"][T]["Insert"]
export type TablesUpdate<T extends keyof DefaultSchema["Tables"]> = DefaultSchema["Tables"][T]["Update"]

