export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      auctions: {
        Row: {
          bid_count: number;
          bid_increment: number;
          buy_now_price: number | null;
          current_price: number;
          ends_at: string;
          finalized_at: string | null;
          highest_bidder_id: string | null;
          highest_max_bid: number | null;
          listing_id: string;
          original_ends_at: string;
          reserve_met: boolean;
          reserve_price: number | null;
          start_price: number;
          starts_at: string;
        };
        ComputedFields: never;
        Insert: {
          bid_count?: number;
          bid_increment: number;
          buy_now_price?: number | null;
          current_price: number;
          ends_at: string;
          finalized_at?: string | null;
          highest_bidder_id?: string | null;
          highest_max_bid?: number | null;
          listing_id: string;
          original_ends_at: string;
          reserve_met?: boolean;
          reserve_price?: number | null;
          start_price: number;
          starts_at: string;
        };
        Update: {
          bid_count?: number;
          bid_increment?: number;
          buy_now_price?: number | null;
          current_price?: number;
          ends_at?: string;
          finalized_at?: string | null;
          highest_bidder_id?: string | null;
          highest_max_bid?: number | null;
          listing_id?: string;
          original_ends_at?: string;
          reserve_met?: boolean;
          reserve_price?: number | null;
          start_price?: number;
          starts_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "auctions_highest_bidder_id_fkey";
            columns: ["highest_bidder_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["user_id"];
          },
          {
            foreignKeyName: "auctions_listing_id_fkey";
            columns: ["listing_id"];
            isOneToOne: true;
            referencedRelation: "listings";
            referencedColumns: ["id"];
          },
        ];
      };
      bids: {
        Row: {
          bidder_id: string;
          created_at: string;
          displayed_amount: number;
          id: string;
          listing_id: string;
          maximum_amount: number;
          was_leading: boolean;
        };
        ComputedFields: never;
        Insert: {
          bidder_id: string;
          created_at?: string;
          displayed_amount: number;
          id?: string;
          listing_id: string;
          maximum_amount: number;
          was_leading: boolean;
        };
        Update: {
          bidder_id?: string;
          created_at?: string;
          displayed_amount?: number;
          id?: string;
          listing_id?: string;
          maximum_amount?: number;
          was_leading?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "bids_bidder_id_fkey";
            columns: ["bidder_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["user_id"];
          },
          {
            foreignKeyName: "bids_listing_id_fkey";
            columns: ["listing_id"];
            isOneToOne: false;
            referencedRelation: "auctions";
            referencedColumns: ["listing_id"];
          },
        ];
      };
      categories: {
        Row: {
          id: string;
          institution_id: string | null;
          is_active: boolean;
          name: string;
          slug: string;
          sort_order: number;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          institution_id?: string | null;
          is_active?: boolean;
          name: string;
          slug: string;
          sort_order?: number;
        };
        Update: {
          id?: string;
          institution_id?: string | null;
          is_active?: boolean;
          name?: string;
          slug?: string;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: "categories_institution_id_fkey";
            columns: ["institution_id"];
            isOneToOne: false;
            referencedRelation: "institutions";
            referencedColumns: ["id"];
          },
        ];
      };
      conversations: {
        Row: {
          buyer_id: string;
          buyer_read_at: string | null;
          created_at: string;
          id: string;
          last_message_at: string | null;
          listing_id: string;
          seller_id: string;
          seller_read_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          buyer_id: string;
          buyer_read_at?: string | null;
          created_at?: string;
          id?: string;
          last_message_at?: string | null;
          listing_id: string;
          seller_id: string;
          seller_read_at?: string | null;
        };
        Update: {
          buyer_id?: string;
          buyer_read_at?: string | null;
          created_at?: string;
          id?: string;
          last_message_at?: string | null;
          listing_id?: string;
          seller_id?: string;
          seller_read_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "conversations_buyer_id_fkey";
            columns: ["buyer_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["user_id"];
          },
          {
            foreignKeyName: "conversations_listing_id_fkey";
            columns: ["listing_id"];
            isOneToOne: false;
            referencedRelation: "listings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "conversations_seller_id_fkey";
            columns: ["seller_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["user_id"];
          },
        ];
      };
      favorites: {
        Row: {
          created_at: string;
          listing_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          listing_id: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          listing_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "favorites_listing_id_fkey";
            columns: ["listing_id"];
            isOneToOne: false;
            referencedRelation: "listings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "favorites_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["user_id"];
          },
        ];
      };
      handoff_confirmations: {
        Row: {
          confirmed_at: string;
          transaction_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          confirmed_at?: string;
          transaction_id: string;
          user_id: string;
        };
        Update: {
          confirmed_at?: string;
          transaction_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "handoff_confirmations_transaction_id_fkey";
            columns: ["transaction_id"];
            isOneToOne: false;
            referencedRelation: "transactions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "handoff_confirmations_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["user_id"];
          },
        ];
      };
      institutions: {
        Row: {
          allowed_email_domain: string;
          created_at: string;
          id: string;
          is_active: boolean;
          name: string;
          slug: string;
        };
        ComputedFields: never;
        Insert: {
          allowed_email_domain: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name: string;
          slug: string;
        };
        Update: {
          allowed_email_domain?: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name?: string;
          slug?: string;
        };
        Relationships: [];
      };
      listing_images: {
        Row: {
          alt_text: string;
          created_at: string;
          height: number;
          id: string;
          listing_id: string;
          sort_order: number;
          storage_path: string;
          width: number;
        };
        ComputedFields: never;
        Insert: {
          alt_text: string;
          created_at?: string;
          height: number;
          id?: string;
          listing_id: string;
          sort_order: number;
          storage_path: string;
          width: number;
        };
        Update: {
          alt_text?: string;
          created_at?: string;
          height?: number;
          id?: string;
          listing_id?: string;
          sort_order?: number;
          storage_path?: string;
          width?: number;
        };
        Relationships: [
          {
            foreignKeyName: "listing_images_listing_id_fkey";
            columns: ["listing_id"];
            isOneToOne: false;
            referencedRelation: "listings";
            referencedColumns: ["id"];
          },
        ];
      };
      listings: {
        Row: {
          accepts_offers: boolean;
          category_id: string | null;
          condition: Database["public"]["Enums"]["item_condition"];
          created_at: string;
          description: string;
          format: Database["public"]["Enums"]["listing_format"];
          handoff_location: string | null;
          id: string;
          institution_id: string;
          price: number | null;
          published_at: string | null;
          search_vector: unknown;
          seller_id: string;
          status: Database["public"]["Enums"]["listing_status"];
          title: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          accepts_offers?: boolean;
          category_id?: string | null;
          condition: Database["public"]["Enums"]["item_condition"];
          created_at?: string;
          description: string;
          format: Database["public"]["Enums"]["listing_format"];
          handoff_location?: string | null;
          id?: string;
          institution_id: string;
          price?: number | null;
          published_at?: string | null;
          search_vector?: never;
          seller_id: string;
          status?: Database["public"]["Enums"]["listing_status"];
          title: string;
          updated_at?: string;
        };
        Update: {
          accepts_offers?: boolean;
          category_id?: string | null;
          condition?: Database["public"]["Enums"]["item_condition"];
          created_at?: string;
          description?: string;
          format?: Database["public"]["Enums"]["listing_format"];
          handoff_location?: string | null;
          id?: string;
          institution_id?: string;
          price?: number | null;
          published_at?: string | null;
          search_vector?: never;
          seller_id?: string;
          status?: Database["public"]["Enums"]["listing_status"];
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "listings_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "listings_institution_id_fkey";
            columns: ["institution_id"];
            isOneToOne: false;
            referencedRelation: "institutions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "listings_seller_id_fkey";
            columns: ["seller_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["user_id"];
          },
        ];
      };
      messages: {
        Row: {
          body: string;
          conversation_id: string;
          created_at: string;
          id: string;
          sender_id: string;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          conversation_id: string;
          created_at?: string;
          id?: string;
          sender_id: string;
        };
        Update: {
          body?: string;
          conversation_id?: string;
          created_at?: string;
          id?: string;
          sender_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_fkey";
            columns: ["conversation_id"];
            isOneToOne: false;
            referencedRelation: "conversations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "messages_sender_id_fkey";
            columns: ["sender_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["user_id"];
          },
        ];
      };
      notifications: {
        Row: {
          amount: number | null;
          created_at: string;
          deal_id: string | null;
          id: string;
          kind: Database["public"]["Enums"]["notification_kind"];
          listing_id: string | null;
          offer_id: string | null;
          read_at: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount?: number | null;
          created_at?: string;
          deal_id?: string | null;
          id?: string;
          kind: Database["public"]["Enums"]["notification_kind"];
          listing_id?: string | null;
          offer_id?: string | null;
          read_at?: string | null;
          user_id: string;
        };
        Update: {
          amount?: number | null;
          created_at?: string;
          deal_id?: string | null;
          id?: string;
          kind?: Database["public"]["Enums"]["notification_kind"];
          listing_id?: string | null;
          offer_id?: string | null;
          read_at?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notifications_deal_id_fkey";
            columns: ["deal_id"];
            isOneToOne: false;
            referencedRelation: "transactions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_listing_id_fkey";
            columns: ["listing_id"];
            isOneToOne: false;
            referencedRelation: "listings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_offer_id_fkey";
            columns: ["offer_id"];
            isOneToOne: false;
            referencedRelation: "offers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["user_id"];
          },
        ];
      };
      offers: {
        Row: {
          amount: number;
          buyer_id: string;
          created_at: string;
          expires_at: string;
          id: string;
          listing_id: string;
          made_by: string;
          parent_offer_id: string | null;
          responded_at: string | null;
          status: Database["public"]["Enums"]["offer_status"];
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          buyer_id: string;
          created_at?: string;
          expires_at?: string;
          id?: string;
          listing_id: string;
          made_by: string;
          parent_offer_id?: string | null;
          responded_at?: string | null;
          status?: Database["public"]["Enums"]["offer_status"];
        };
        Update: {
          amount?: number;
          buyer_id?: string;
          created_at?: string;
          expires_at?: string;
          id?: string;
          listing_id?: string;
          made_by?: string;
          parent_offer_id?: string | null;
          responded_at?: string | null;
          status?: Database["public"]["Enums"]["offer_status"];
        };
        Relationships: [
          {
            foreignKeyName: "offers_buyer_id_fkey";
            columns: ["buyer_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["user_id"];
          },
          {
            foreignKeyName: "offers_listing_id_fkey";
            columns: ["listing_id"];
            isOneToOne: false;
            referencedRelation: "listings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "offers_made_by_fkey";
            columns: ["made_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["user_id"];
          },
          {
            foreignKeyName: "offers_parent_offer_id_fkey";
            columns: ["parent_offer_id"];
            isOneToOne: false;
            referencedRelation: "offers";
            referencedColumns: ["id"];
          },
        ];
      };
      photo_uploads: {
        Row: {
          byte_size: number;
          cleanup_started_at: string | null;
          content_type: string;
          created_at: string;
          owner_id: string | null;
          storage_path: string;
        };
        ComputedFields: never;
        Insert: {
          byte_size: number;
          cleanup_started_at?: string | null;
          content_type: string;
          created_at?: string;
          owner_id?: string | null;
          storage_path: string;
        };
        Update: {
          byte_size?: number;
          cleanup_started_at?: string | null;
          content_type?: string;
          created_at?: string;
          owner_id?: string | null;
          storage_path?: string;
        };
        Relationships: [
          {
            foreignKeyName: "photo_uploads_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["user_id"];
          },
        ];
      };
      profiles: {
        Row: {
          avatar_path: string | null;
          average_rating: number | null;
          bio: string | null;
          completed_sales: number;
          created_at: string;
          display_name: string;
          institution_id: string;
          rating_count: number;
          role: Database["public"]["Enums"]["member_role"];
          status: Database["public"]["Enums"]["member_status"];
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          avatar_path?: string | null;
          average_rating?: number | null;
          bio?: string | null;
          completed_sales?: number;
          created_at?: string;
          display_name: string;
          institution_id: string;
          rating_count?: number;
          role?: Database["public"]["Enums"]["member_role"];
          status?: Database["public"]["Enums"]["member_status"];
          updated_at?: string;
          user_id: string;
        };
        Update: {
          avatar_path?: string | null;
          average_rating?: number | null;
          bio?: string | null;
          completed_sales?: number;
          created_at?: string;
          display_name?: string;
          institution_id?: string;
          rating_count?: number;
          role?: Database["public"]["Enums"]["member_role"];
          status?: Database["public"]["Enums"]["member_status"];
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "profiles_institution_id_fkey";
            columns: ["institution_id"];
            isOneToOne: false;
            referencedRelation: "institutions";
            referencedColumns: ["id"];
          },
        ];
      };
      reports: {
        Row: {
          created_at: string;
          deal_id: string | null;
          details: string | null;
          id: string;
          institution_id: string;
          listing_id: string | null;
          person_id: string | null;
          reason: Database["public"]["Enums"]["report_reason"];
          reporter_id: string;
          resolved_at: string | null;
          resolved_by: string | null;
          status: Database["public"]["Enums"]["report_status"];
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          deal_id?: string | null;
          details?: string | null;
          id?: string;
          institution_id: string;
          listing_id?: string | null;
          person_id?: string | null;
          reason: Database["public"]["Enums"]["report_reason"];
          reporter_id: string;
          resolved_at?: string | null;
          resolved_by?: string | null;
          status?: Database["public"]["Enums"]["report_status"];
        };
        Update: {
          created_at?: string;
          deal_id?: string | null;
          details?: string | null;
          id?: string;
          institution_id?: string;
          listing_id?: string | null;
          person_id?: string | null;
          reason?: Database["public"]["Enums"]["report_reason"];
          reporter_id?: string;
          resolved_at?: string | null;
          resolved_by?: string | null;
          status?: Database["public"]["Enums"]["report_status"];
        };
        Relationships: [
          {
            foreignKeyName: "reports_deal_id_fkey";
            columns: ["deal_id"];
            isOneToOne: false;
            referencedRelation: "transactions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reports_institution_id_fkey";
            columns: ["institution_id"];
            isOneToOne: false;
            referencedRelation: "institutions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reports_listing_id_fkey";
            columns: ["listing_id"];
            isOneToOne: false;
            referencedRelation: "listings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reports_person_id_fkey";
            columns: ["person_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["user_id"];
          },
          {
            foreignKeyName: "reports_reporter_id_fkey";
            columns: ["reporter_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["user_id"];
          },
          {
            foreignKeyName: "reports_resolved_by_fkey";
            columns: ["resolved_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["user_id"];
          },
        ];
      };
      reviews: {
        Row: {
          author_id: string;
          comment: string | null;
          created_at: string;
          deal_id: string;
          id: string;
          rating: number;
          subject_id: string;
        };
        ComputedFields: never;
        Insert: {
          author_id: string;
          comment?: string | null;
          created_at?: string;
          deal_id: string;
          id?: string;
          rating: number;
          subject_id: string;
        };
        Update: {
          author_id?: string;
          comment?: string | null;
          created_at?: string;
          deal_id?: string;
          id?: string;
          rating?: number;
          subject_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reviews_author_id_fkey";
            columns: ["author_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["user_id"];
          },
          {
            foreignKeyName: "reviews_deal_id_fkey";
            columns: ["deal_id"];
            isOneToOne: false;
            referencedRelation: "transactions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reviews_subject_id_fkey";
            columns: ["subject_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["user_id"];
          },
        ];
      };
      transactions: {
        Row: {
          agreed_price: number;
          buyer_id: string;
          cancellation_reason: string | null;
          cancelled_at: string | null;
          completed_at: string | null;
          created_at: string;
          handoff_due_at: string;
          id: string;
          institution_id: string;
          listing_id: string;
          seller_id: string;
          source: Database["public"]["Enums"]["transaction_source"];
          status: Database["public"]["Enums"]["transaction_status"];
        };
        ComputedFields: never;
        Insert: {
          agreed_price: number;
          buyer_id: string;
          cancellation_reason?: string | null;
          cancelled_at?: string | null;
          completed_at?: string | null;
          created_at?: string;
          handoff_due_at?: string;
          id?: string;
          institution_id: string;
          listing_id: string;
          seller_id: string;
          source: Database["public"]["Enums"]["transaction_source"];
          status?: Database["public"]["Enums"]["transaction_status"];
        };
        Update: {
          agreed_price?: number;
          buyer_id?: string;
          cancellation_reason?: string | null;
          cancelled_at?: string | null;
          completed_at?: string | null;
          created_at?: string;
          handoff_due_at?: string;
          id?: string;
          institution_id?: string;
          listing_id?: string;
          seller_id?: string;
          source?: Database["public"]["Enums"]["transaction_source"];
          status?: Database["public"]["Enums"]["transaction_status"];
        };
        Relationships: [
          {
            foreignKeyName: "transactions_buyer_id_fkey";
            columns: ["buyer_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["user_id"];
          },
          {
            foreignKeyName: "transactions_institution_id_fkey";
            columns: ["institution_id"];
            isOneToOne: false;
            referencedRelation: "institutions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "transactions_listing_id_fkey";
            columns: ["listing_id"];
            isOneToOne: false;
            referencedRelation: "listings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "transactions_seller_id_fkey";
            columns: ["seller_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["user_id"];
          },
        ];
      };
      user_blocks: {
        Row: {
          blocked_id: string;
          blocker_id: string;
          created_at: string;
        };
        ComputedFields: never;
        Insert: {
          blocked_id: string;
          blocker_id: string;
          created_at?: string;
        };
        Update: {
          blocked_id?: string;
          blocker_id?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_blocks_blocked_id_fkey";
            columns: ["blocked_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["user_id"];
          },
          {
            foreignKeyName: "user_blocks_blocker_id_fkey";
            columns: ["blocker_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["user_id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      answer_offer: {
        Args: { p_action: string; p_amount?: number; p_offer_id: string };
        Returns: Json;
      };
      buy_now: { Args: { p_listing_id: string }; Returns: Json };
      cancel_deal: { Args: { p_deal_id: string; p_reason: string }; Returns: Json };
      confirm_handoff: { Args: { p_deal_id: string }; Returns: Json };
      create_listing: { Args: { p_listing: Json }; Returns: Json };
      get_conversation: { Args: { p_conversation_id: string }; Returns: Json };
      get_deal: { Args: { p_deal_id: string }; Returns: Json };
      get_listing: { Args: { p_listing_id: string }; Returns: Json };
      get_me: { Args: Record<PropertyKey, never>; Returns: Json };
      get_my_auction_terms: { Args: { p_listing_id: string }; Returns: Json };
      get_profile: { Args: { p_user_id: string }; Returns: Json };
      list_blocked: { Args: Record<PropertyKey, never>; Returns: Json };
      list_categories: { Args: Record<PropertyKey, never>; Returns: Json };
      list_conversations: { Args: { p_cursor: string; p_limit: number }; Returns: Json };
      list_deals: { Args: { p_cursor: string; p_limit: number }; Returns: Json };
      list_favorites: { Args: { p_cursor: string; p_limit: number }; Returns: Json };
      list_messages: {
        Args: { p_conversation_id: string; p_cursor: string; p_limit: number };
        Returns: Json;
      };
      list_my_bids: { Args: { p_cursor: string; p_limit: number }; Returns: Json };
      list_my_listings: {
        Args: {
          p_cursor: string;
          p_limit: number;
          p_status: Database["public"]["Enums"]["listing_status"];
        };
        Returns: Json;
      };
      list_notifications: { Args: { p_cursor: string; p_limit: number }; Returns: Json };
      list_offers: {
        Args: { p_cursor: string; p_limit: number; p_listing_id: string; p_role: string };
        Returns: Json;
      };
      list_person_listings: {
        Args: { p_cursor: string; p_limit: number; p_user_id: string };
        Returns: Json;
      };
      list_reports: {
        Args: {
          p_cursor: string;
          p_limit: number;
          p_status: Database["public"]["Enums"]["report_status"];
        };
        Returns: Json;
      };
      list_reviews: {
        Args: { p_cursor: string; p_limit: number; p_user_id: string };
        Returns: Json;
      };
      list_unused_photos: {
        Args: { p_limit: number };
        Returns: {
          storage_path: string;
        }[];
      };
      make_offer: { Args: { p_amount: number; p_listing_id: string }; Returns: Json };
      mark_conversation_read: { Args: { p_conversation_id: string }; Returns: undefined };
      mark_notifications_read: { Args: { p_ids?: string[] }; Returns: undefined };
      mark_photos_deleted: { Args: { p_paths: string[] }; Returns: undefined };
      place_bid: { Args: { p_listing_id: string; p_maximum_amount: number }; Returns: Json };
      publish_listing: { Args: { p_listing_id: string }; Returns: Json };
      remove_listing: { Args: { p_listing_id: string }; Returns: undefined };
      reserve_photo_upload: {
        Args: { p_byte_size: number; p_content_type: string };
        Returns: Json;
      };
      resolve_report: { Args: { p_decision: string; p_report_id: string }; Returns: Json };
      search_listings: {
        Args: { p_cursor: string; p_filters: Json; p_limit: number };
        Returns: Json;
      };
      send_message: { Args: { p_body: string; p_conversation_id: string }; Returns: Json };
      set_blocked: { Args: { p_blocked: boolean; p_user_id: string }; Returns: undefined };
      set_favorite: { Args: { p_favorite: boolean; p_listing_id: string }; Returns: undefined };
      set_listing_images: { Args: { p_images: Json; p_listing_id: string }; Returns: Json };
      start_conversation: { Args: { p_buyer_id?: string; p_listing_id: string }; Returns: Json };
      submit_report: {
        Args: {
          p_details?: string;
          p_reason: Database["public"]["Enums"]["report_reason"];
          p_target: Json;
        };
        Returns: undefined;
      };
      submit_review: {
        Args: { p_comment?: string; p_deal_id: string; p_rating: number };
        Returns: Json;
      };
      update_listing: { Args: { p_changes: Json; p_listing_id: string }; Returns: Json };
      update_my_profile: { Args: { p_changes: Json }; Returns: Json };
      withdraw_offer: { Args: { p_offer_id: string }; Returns: Json };
    };
    Enums: {
      item_condition: "new" | "like_new" | "good" | "fair" | "poor";
      listing_format: "fixed_price" | "auction";
      listing_status: "draft" | "published" | "reserved" | "sold" | "expired" | "removed";
      member_role: "student" | "admin";
      member_status: "active" | "suspended" | "banned";
      notification_kind:
        | "outbid"
        | "auction_won"
        | "auction_sold"
        | "auction_unsold"
        | "offer_received"
        | "offer_countered"
        | "offer_accepted"
        | "offer_declined"
        | "listing_bought"
        | "listing_removed"
        | "handoff_confirmed"
        | "deal_completed"
        | "deal_cancelled"
        | "review_received";
      offer_status: "pending" | "countered" | "accepted" | "declined" | "withdrawn" | "expired";
      report_reason: "prohibited_item" | "scam" | "harassment" | "no_show" | "misleading" | "other";
      report_status: "open" | "resolved" | "dismissed";
      transaction_source: "fixed_price" | "offer" | "auction" | "buy_now";
      transaction_status: "pending_handoff" | "completed" | "cancelled" | "disputed";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      item_condition: ["new", "like_new", "good", "fair", "poor"],
      listing_format: ["fixed_price", "auction"],
      listing_status: ["draft", "published", "reserved", "sold", "expired", "removed"],
      member_role: ["student", "admin"],
      member_status: ["active", "suspended", "banned"],
      notification_kind: [
        "outbid",
        "auction_won",
        "auction_sold",
        "auction_unsold",
        "offer_received",
        "offer_countered",
        "offer_accepted",
        "offer_declined",
        "listing_bought",
        "listing_removed",
        "handoff_confirmed",
        "deal_completed",
        "deal_cancelled",
        "review_received",
      ],
      offer_status: ["pending", "countered", "accepted", "declined", "withdrawn", "expired"],
      report_reason: ["prohibited_item", "scam", "harassment", "no_show", "misleading", "other"],
      report_status: ["open", "resolved", "dismissed"],
      transaction_source: ["fixed_price", "offer", "auction", "buy_now"],
      transaction_status: ["pending_handoff", "completed", "cancelled", "disputed"],
    },
  },
} as const;
