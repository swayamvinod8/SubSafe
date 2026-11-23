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
      ingredients: {
        Row: {
          active_allergens: string[]
          active_brand: string
          category: string
          default_allergens: string[]
          default_brand: string
          id: string
          is_substituted: boolean
          name: string
          updated_at: string
        }
        Insert: {
          active_allergens?: string[]
          active_brand: string
          category: string
          default_allergens?: string[]
          default_brand: string
          id?: string
          is_substituted?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          active_allergens?: string[]
          active_brand?: string
          category?: string
          default_allergens?: string[]
          default_brand?: string
          id?: string
          is_substituted?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      known_products: {
        Row: {
          brand: string
          brand_and_product: string
          detected_allergens: string[]
          extracted_ingredients: string
          first_seen_at: string
          id: string
          last_photo_url: string | null
          last_seen_at: string
          may_contain_allergens: string[]
          normalized_key: string
          product: string
          times_seen: number
        }
        Insert: {
          brand: string
          brand_and_product: string
          detected_allergens?: string[]
          extracted_ingredients: string
          first_seen_at?: string
          id?: string
          last_photo_url?: string | null
          last_seen_at?: string
          may_contain_allergens?: string[]
          normalized_key: string
          product: string
          times_seen?: number
        }
        Update: {
          brand?: string
          brand_and_product?: string
          detected_allergens?: string[]
          extracted_ingredients?: string
          first_seen_at?: string
          id?: string
          last_photo_url?: string | null
          last_seen_at?: string
          may_contain_allergens?: string[]
          normalized_key?: string
          product?: string
          times_seen?: number
        }
        Relationships: []
      }
      locations: {
        Row: {
          city: string
          distributor_route: string
          id: string
          is_live: boolean
          name: string
        }
        Insert: {
          city: string
          distributor_route: string
          id?: string
          is_live?: boolean
          name: string
        }
        Update: {
          city?: string
          distributor_route?: string
          id?: string
          is_live?: boolean
          name?: string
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
          static_allergens: string[]
        }
        Insert: {
          category: string
          description: string
          id?: string
          name: string
          price?: number | null
          static_allergens?: string[]
        }
        Update: {
          category?: string
          description?: string
          id?: string
          name?: string
          price?: number | null
          static_allergens?: string[]
        }
        Relationships: []
      }
      network_alerts: {
        Row: {
          acknowledged_location_ids: string[]
          base_ingredient: string
          created_at: string
          from_location_id: string
          id: string
          new_allergens: string[]
          product_name: string
          resolved_at: string | null
          substitution_log_id: string
        }
        Insert: {
          acknowledged_location_ids?: string[]
          base_ingredient: string
          created_at?: string
          from_location_id: string
          id?: string
          new_allergens?: string[]
          product_name: string
          resolved_at?: string | null
          substitution_log_id: string
        }
        Update: {
          acknowledged_location_ids?: string[]
          base_ingredient?: string
          created_at?: string
          from_location_id?: string
          id?: string
          new_allergens?: string[]
          product_name?: string
          resolved_at?: string | null
          substitution_log_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "network_alerts_from_location_id_fkey"
            columns: ["from_location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "network_alerts_substitution_log_id_fkey"
            columns: ["substitution_log_id"]
            isOneToOne: true
            referencedRelation: "substitution_logs"
            referencedColumns: ["id"]
          },
        ]
      }
      product_library_events: {
        Row: {
          created_at: string
          id: string
          kind: string
          product_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id: string
          kind: string
          product_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          product_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_library_events_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "known_products"
            referencedColumns: ["id"]
          },
        ]
      }
      recipe_ingredients: {
        Row: {
          ingredient_id: string
          menu_item_id: string
        }
        Insert: {
          ingredient_id: string
          menu_item_id: string
        }
        Update: {
          ingredient_id?: string
          menu_item_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recipe_ingredients_ingredient_id_fkey"
            columns: ["ingredient_id"]
            isOneToOne: false
            referencedRelation: "ingredients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipe_ingredients_menu_item_id_fkey"
            columns: ["menu_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
        ]
      }
      substitution_logs: {
        Row: {
          affected_menu_items: string[]
          created_at: string
          detected_allergens: string[]
          extracted_ingredients: string | null
          id: string
          ingredient_id: string
          may_contain_allergens: string[]
          newly_added_allergens: string[]
          photo_url: string | null
          reverted_at: string | null
          scanned_brand: string
          source: string
          status: string
        }
        Insert: {
          affected_menu_items?: string[]
          created_at?: string
          detected_allergens?: string[]
          extracted_ingredients?: string | null
          id?: string
          ingredient_id: string
          may_contain_allergens?: string[]
          newly_added_allergens?: string[]
          photo_url?: string | null
          reverted_at?: string | null
          scanned_brand: string
          source: string
          status?: string
        }
        Update: {
          affected_menu_items?: string[]
          created_at?: string
          detected_allergens?: string[]
          extracted_ingredients?: string | null
          id?: string
          ingredient_id?: string
          may_contain_allergens?: string[]
          newly_added_allergens?: string[]
          photo_url?: string | null
          reverted_at?: string | null
          scanned_brand?: string
          source?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "substitution_logs_ingredient_id_fkey"
            columns: ["ingredient_id"]
            isOneToOne: false
            referencedRelation: "ingredients"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          role: string
          user_id: string
        }
        Insert: {
          role: string
          user_id: string
        }
        Update: {
          role?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      acknowledge_network_alert: {
        Args: { p_alert_id: string; p_location_id: string }
        Returns: undefined
      }
      guest_menu: {
        Args: never
        Returns: {
          category: string
          current_allergens: string[]
          description: string
          has_substitution: boolean
          id: string
          name: string
          price: number
        }[]
      }
      guest_menu_live: {
        Args: never
        Returns: {
          added_allergens: string[]
          category: string
          current_allergens: string[]
          description: string
          has_substitution: boolean
          id: string
          last_updated: string
          may_contain_allergens: string[]
          name: string
          price: number
        }[]
      }
      has_staff_access: { Args: never; Returns: boolean }
      pick_known_product: {
        Args: { p_event_id: string; p_product_id: string }
        Returns: {
          brand: string
          brand_and_product: string
          detected_allergens: string[]
          extracted_ingredients: string
          first_seen_at: string
          id: string
          last_photo_url: string | null
          last_seen_at: string
          may_contain_allergens: string[]
          normalized_key: string
          product: string
          times_seen: number
        }
        SetofOptions: {
          from: "*"
          to: "known_products"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      product_library_stats: { Args: never; Returns: Json }
      publish_known_review: { Args: { p_review: Json }; Returns: string }
      publish_review: { Args: { p_review: Json }; Returns: string }
      publish_substitution: {
        Args: {
          p_allergens: string[]
          p_brand: string
          p_checked: boolean
          p_ingredient_id: string
          p_log_id: string
          p_may_contain: string[]
          p_photo_path: string
          p_source: string
          p_text: string
        }
        Returns: string
      }
      record_known_product: {
        Args: {
          p_event_id: string
          p_photo_path: string
          p_result: Json
          p_user_id: string
        }
        Returns: Json
      }
      revert_substitution: {
        Args: { p_ingredient_id: string }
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
