export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type CommissionStatus =
  | "pending"
  | "under_review"
  | "clarification_requested"
  | "quote_sent"
  | "quote_accepted"
  | "approved"
  | "payment_pending"
  | "paid"
  | "in_progress"
  | "revision_requested"
  | "ready_for_delivery"
  | "delivered"
  | "completed"
  | "fulfilled"
  | "rejected"
  | "expired"
  | "cancelled";

export type PaymentStatus =
  | "created"
  | "attempted"
  | "captured"
  | "failed"
  | "refunded";

export type ArtistApplicationStatus = "submitted" | "approved" | "rejected" | "withdrawn";
export type ArtistAccessStatus = "active" | "suspended" | "revoked";

type CommissionFileRow = {
  id: string; commission_id: string | null; kind: "reference" | "deliverable";
  storage_path: string; file_name: string; content_type: string; size_bytes: number;
  claim_hash: string | null; created_at: string; delivered_at: string | null; accessed_at: string | null;
};
type CommissionEventRow = {
  id: string; commission_id: string; actor_type: "customer" | "owner" | "system" | "gateway";
  event_type: string; body: string | null; metadata: Json; created_at: string;
};
type PaymentEventRow = {
  provider_event_id: string | null;
  event_id: string; event_type: string; commission_id: string | null; payment_id: string | null;
  amount: number | null; currency: string | null; state: "received" | "processed" | "ignored" | "failed";
  error_code: string | null; received_at: string; processed_at: string | null;
};
type CommissionRefundRow = {
  id: string; commission_id: string; razorpay_payment_id: string; razorpay_refund_id: string | null;
  amount: number; status: "requested" | "approved" | "initiated" | "processed" | "failed";
  reason: string | null; created_at: string; updated_at: string;
};
type NotificationJobRow = {
  id: string; commission_id: string; dedupe_key: string; recipient: string; template: string;
  state: "pending" | "sending" | "sent" | "failed"; attempts: number;
  next_attempt_at: string; last_error: string | null; created_at: string; sent_at: string | null;
};

export interface Database {
  public: {
    Tables: {
      artwork_comments: {
        Row: { id:string; author_id:string; artwork_id:string; body:string; status:string; created_at:string; reviewed_at:string|null; reviewed_by:string|null };
        Insert: { id:string; author_id:string; artwork_id:string; body:string };
        Update: { status:string; reviewed_at?:string; reviewed_by?:string };
        Relationships: [];
      };
      studio_messages: {
        Row: { id: string; member_id: string; application_id: string | null; sender: string; body: string; seen_at: string | null; created_at: string };
        Insert: Omit<Database["public"]["Tables"]["studio_messages"]["Row"], "created_at" | "seen_at">;
        Update: { seen_at: string };
        Relationships: [];
      };
      member_profiles: {
        Row: { user_id: string; display_name: string; sticker: string; created_at: string; updated_at: string };
        Insert: { user_id: string; display_name: string; sticker?: string; created_at?: string; updated_at?: string };
        Update: { display_name?: string; sticker?: string; updated_at?: string };
        Relationships: [];
      };
      artist_profiles: {
        Row: { user_id: string; slug: string; display_name: string; bio: string; website_url: string | null;
          instagram_handle: string | null; is_public: boolean; moderation_hidden: boolean; created_at: string; updated_at: string };
        Insert: { user_id: string; slug: string; display_name: string; bio?: string; website_url?: string | null;
          instagram_handle?: string | null; is_public?: boolean; created_at?: string; updated_at?: string };
        Update: { slug?: string; display_name?: string; bio?: string; website_url?: string | null;
          instagram_handle?: string | null; is_public?: boolean; updated_at?: string };
        Relationships: [];
      };
      artist_profile_reports: {
        Row: { id: string; reporter_user_id: string; artist_user_id: string; reason: string; details: string;
          status: string; created_at: string; reviewed_at: string | null; reviewed_by: string | null; review_reason: string | null };
        Insert: { id?: string; reporter_user_id: string; artist_user_id: string; reason: string; details?: string;
          status?: string; created_at?: string; reviewed_at?: string | null; reviewed_by?: string | null; review_reason?: string | null };
        Update: Partial<Database["public"]["Tables"]["artist_profile_reports"]["Row"]>;
        Relationships: [];
      };
      artist_artwork_media: {
        Row: { artwork_id: string; owner_user_id: string; private_path: string; public_path: string | null; updated_at: string };
        Insert: { artwork_id: string; owner_user_id: string; private_path: string; public_path?: string | null; updated_at?: string };
        Update: { private_path?: string; public_path?: string | null; updated_at?: string };
        Relationships: [];
      };
      artist_applications: {
        Row: { id: string; user_id: string; display_name: string; portfolio_url: string; statement: string;
          status: ArtistApplicationStatus; submitted_at: string; reviewed_at: string | null;
          reviewed_by: string | null; decision_reason: string | null };
        Insert: { id?: string; user_id: string; display_name: string; portfolio_url: string; statement: string;
          status?: ArtistApplicationStatus; submitted_at?: string; reviewed_at?: string | null;
          reviewed_by?: string | null; decision_reason?: string | null };
        Update: Partial<Database["public"]["Tables"]["artist_applications"]["Row"]>;
        Relationships: [];
      };
      artist_access: {
        Row: { user_id: string; status: ArtistAccessStatus; granted_by: string; granted_at: string;
          updated_by: string; updated_at: string; status_reason: string };
        Insert: { user_id: string; status: ArtistAccessStatus; granted_by: string; updated_by: string;
          status_reason: string; granted_at?: string; updated_at?: string };
        Update: Partial<Database["public"]["Tables"]["artist_access"]["Row"]>;
        Relationships: [];
      };
      platform_admin_grants: {
        Row: { user_id: string; role: "super_admin"; active: boolean; granted_at: string; granted_by: string | null };
        Insert: { user_id: string; role: "super_admin"; active?: boolean; granted_at?: string; granted_by?: string | null };
        Update: { active?: boolean };
        Relationships: [];
      };
      artist_access_events: {
        Row: { id: string; user_id: string; application_id: string | null; actor_id: string;
          action: "approved" | "rejected" | "suspended" | "reactivated" | "revoked";
          reason: string; created_at: string };
        Insert: { id?: string; user_id: string; application_id?: string | null; actor_id: string;
          action: "approved" | "rejected" | "suspended" | "reactivated" | "revoked";
          reason: string; created_at?: string };
        Update: never;
        Relationships: [];
      };
      owner_login_alerts: {
        Row: { session_id: string; user_id: string; notified_at: string };
        Insert: { session_id: string; user_id: string; notified_at?: string };
        Update: never;
        Relationships: [];
      };
      commission_intake_settings: {
        Row: { id: number; accepting_requests: boolean; updated_at: string; updated_by: string };
        Insert: Partial<Database["public"]["Tables"]["commission_intake_settings"]["Row"]>;
        Update: Partial<Database["public"]["Tables"]["commission_intake_settings"]["Row"]>;
        Relationships: [];
      };
      commission_intake_events: {
        Row: { id: string; accepting_requests: boolean; actor: string; changed_at: string };
        Insert: Partial<Database["public"]["Tables"]["commission_intake_events"]["Row"]>;
        Update: never;
        Relationships: [];
      };
      notification_jobs: {
        Row: NotificationJobRow;
        Insert: Pick<NotificationJobRow, "commission_id" | "dedupe_key" | "recipient" | "template"> & Partial<NotificationJobRow>;
        Update: Partial<NotificationJobRow>;
        Relationships: [];
      };
      commission_files: {
        Row: CommissionFileRow;
        Insert: Pick<CommissionFileRow, "kind" | "storage_path" | "file_name" | "content_type" | "size_bytes"> & Partial<CommissionFileRow>;
        Update: Partial<CommissionFileRow>;
        Relationships: [];
      };
      commission_events: {
        Row: CommissionEventRow;
        Insert: Pick<CommissionEventRow, "commission_id" | "actor_type" | "event_type"> & Partial<CommissionEventRow>;
        Update: Partial<CommissionEventRow>;
        Relationships: [];
      };
      payment_events: {
        Row: PaymentEventRow;
        Insert: Pick<PaymentEventRow, "event_id" | "event_type"> & Partial<PaymentEventRow>;
        Update: Partial<PaymentEventRow>;
        Relationships: [];
      };
      commission_refunds: {
        Row: CommissionRefundRow;
        Insert: Pick<CommissionRefundRow, "commission_id" | "razorpay_payment_id" | "amount" | "status"> & Partial<CommissionRefundRow>;
        Update: Partial<CommissionRefundRow>;
        Relationships: [];
      };
      artworks: {
        Row: {
          id: string;
          owner_user_id: string | null;
          title: string;
          artist: string;
          year: number;
          description: string | null;
          medium: string | null;
          dimensions: string | null;
          price: number | null; // Stored in integer paise (INR)
          category: string | null;
          image_url: string;
          image_urls: string[];
          publication_status: "draft" | "published" | "archived";
          sale_status: "available" | "reserved" | "sold" | "not_for_sale";
          thumbnail_url: string | null;
          texture_url: string | null;
          position_3d: Json | null;
          rotation_3d: Json | null;
          wall_identifier: string | null;
          draft_wall_identifier: string | null;
          display_order: number;
          is_available: boolean;
          is_featured: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          owner_user_id?: string | null;
          title: string;
          artist?: string;
          year?: number;
          description?: string | null;
          medium?: string | null;
          dimensions?: string | null;
          price?: number | null;
          category?: string | null;
          image_url: string;
          image_urls?: string[];
          publication_status?: "draft" | "published" | "archived";
          sale_status?: "available" | "reserved" | "sold" | "not_for_sale";
          thumbnail_url?: string | null;
          texture_url?: string | null;
          position_3d?: Json | null;
          rotation_3d?: Json | null;
          wall_identifier?: string | null;
          draft_wall_identifier?: string | null;
          display_order?: number;
          is_available?: boolean;
          is_featured?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          owner_user_id?: string | null;
          title?: string;
          artist?: string;
          year?: number;
          description?: string | null;
          medium?: string | null;
          dimensions?: string | null;
          price?: number | null;
          category?: string | null;
          image_url?: string;
          image_urls?: string[];
          publication_status?: "draft" | "published" | "archived";
          sale_status?: "available" | "reserved" | "sold" | "not_for_sale";
          thumbnail_url?: string | null;
          texture_url?: string | null;
          position_3d?: Json | null;
          rotation_3d?: Json | null;
          wall_identifier?: string | null;
          draft_wall_identifier?: string | null;
          display_order?: number;
          is_available?: boolean;
          is_featured?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      exhibition_settings: {
        Row: { id: string; is_published: boolean; updated_at: string };
        Insert: { id: string; is_published?: boolean; updated_at?: string };
        Update: { id?: string; is_published?: boolean; updated_at?: string };
        Relationships: [];
      };
      quote_templates: {
        Row: { id: string; title: string; scope: string; terms: string; revision_allowance: number; created_at: string; updated_at: string };
        Insert: { id?: string; title: string; scope: string; terms: string; revision_allowance?: number; created_at?: string; updated_at?: string };
        Update: { id?: string; title?: string; scope?: string; terms?: string; revision_allowance?: number; created_at?: string; updated_at?: string };
        Relationships: [];
      };
      commissions: {
        Row: {
          customer_user_id: string | null;
          id: string;
          idempotency_key: string;
          reference_artwork_id: string | null;
          name: string;
          email: string;
          image_url: string | null;
          public_id: string | null;
          request_reference: string | null;
          tracking_token_hash: string | null;
          tracking_nonce: string | null;
          tracking_token_rotated_at: string | null;
          reference_claim_ids: string[];
          accepted_quote_version: number | null;
          quote_version: number;
          quote_scope: string | null;
          quote_terms: string | null;
          estimated_delivery_at: string | null;
          revision_allowance: number;
          owner_last_seen_at: string | null;
          size: string;
          budget: string;
          deadline: string | null;
          message: string;
          status: CommissionStatus;
          price: number | null; // Stored in integer paise (INR)
          currency: string;
          admin_notes: string | null;
          checkout_token_hash: string | null;
          razorpay_order_id: string | null;
          razorpay_payment_id: string | null;
          expires_at: string | null;
          paid_at: string | null;
          fulfilled_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          customer_user_id?: string | null;
          id?: string;
          idempotency_key: string;
          reference_artwork_id?: string | null;
          name: string;
          email: string;
          image_url?: string | null;
          public_id?: string | null;
          request_reference?: string | null;
          tracking_token_hash?: string | null;
          tracking_nonce?: string | null;
          tracking_token_rotated_at?: string | null;
          reference_claim_ids?: string[];
          accepted_quote_version?: number | null;
          quote_version?: number;
          quote_scope?: string | null;
          quote_terms?: string | null;
          estimated_delivery_at?: string | null;
          revision_allowance?: number;
          owner_last_seen_at?: string | null;
          size: string;
          budget: string;
          deadline?: string | null;
          message: string;
          status?: CommissionStatus;
          price?: number | null;
          currency?: string;
          admin_notes?: string | null;
          checkout_token_hash?: string | null;
          razorpay_order_id?: string | null;
          razorpay_payment_id?: string | null;
          expires_at?: string | null;
          paid_at?: string | null;
          fulfilled_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          idempotency_key?: string;
          reference_artwork_id?: string | null;
          name?: string;
          email?: string;
          image_url?: string | null;
          public_id?: string | null;
          request_reference?: string | null;
          tracking_token_hash?: string | null;
          tracking_nonce?: string | null;
          tracking_token_rotated_at?: string | null;
          reference_claim_ids?: string[];
          accepted_quote_version?: number | null;
          quote_version?: number;
          quote_scope?: string | null;
          quote_terms?: string | null;
          estimated_delivery_at?: string | null;
          revision_allowance?: number;
          owner_last_seen_at?: string | null;
          size?: string;
          budget?: string;
          deadline?: string | null;
          message?: string;
          status?: CommissionStatus;
          price?: number | null;
          currency?: string;
          admin_notes?: string | null;
          checkout_token_hash?: string | null;
          razorpay_order_id?: string | null;
          razorpay_payment_id?: string | null;
          expires_at?: string | null;
          paid_at?: string | null;
          fulfilled_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "commissions_reference_artwork_id_fkey";
            columns: ["reference_artwork_id"];
            isOneToOne: false;
            referencedRelation: "artworks";
            referencedColumns: ["id"];
          }
        ];
      };
      payments: {
        Row: {
          id: string;
          commission_id: string;
          razorpay_order_id: string;
          razorpay_payment_id: string | null;
          amount: number; // Stored in integer paise (INR)
          currency: string;
          status: PaymentStatus;
          method: string | null;
          error_code: string | null;
          error_description: string | null;
          event_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          commission_id: string;
          razorpay_order_id: string;
          razorpay_payment_id?: string | null;
          amount: number;
          currency?: string;
          status: PaymentStatus;
          method?: string | null;
          error_code?: string | null;
          error_description?: string | null;
          event_id?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          commission_id?: string;
          razorpay_order_id?: string;
          razorpay_payment_id?: string | null;
          amount?: number;
          currency?: string;
          status?: PaymentStatus;
          method?: string | null;
          error_code?: string | null;
          error_description?: string | null;
          event_id?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "payments_commission_id_fkey";
            columns: ["commission_id"];
            isOneToOne: false;
            referencedRelation: "commissions";
            referencedColumns: ["id"];
          }
        ];
      };
      audit_logs: {
        Row: {
          id: string;
          actor: string;
          action: string;
          target_type: string;
          target_id: string;
          metadata: Json | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          actor: string;
          action: string;
          target_type: string;
          target_id: string;
          metadata?: Json | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          actor?: string;
          action?: string;
          target_type?: string;
          target_id?: string;
          metadata?: Json | null;
          created_at?: string;
        };
        Relationships: [];
      };
      artwork_views: {
        Row: {
          id: number;
          artwork_id: string;
          ip_hash: string;
          viewed_at: string;
        };
        Insert: {
          id?: number;
          artwork_id: string;
          ip_hash: string;
          viewed_at?: string;
        };
        Update: {
          id?: number;
          artwork_id?: string;
          ip_hash?: string;
          viewed_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "artwork_views_artwork_id_fkey";
            columns: ["artwork_id"];
            isOneToOne: false;
            referencedRelation: "artworks";
            referencedColumns: ["id"];
          }
        ];
      };
    };
    Views: {
      support_inbox: { Row: { unread: number; display_name: string | null; member_id: string; sender: string; created_at: string }; Relationships: [] };
    };
    Functions: {
      my_member_activity: { Args: { p_before?: string; p_key?: string }; Returns: {
        activity_key: string; kind: string; target: string; label: string | null; occurred_at: string; read: boolean
      }[] };
      read_member_activity: { Args: { p_key: string }; Returns: boolean };
      read_artwork_comments: { Args: { p_artwork: string }; Returns: { id:string; body:string; created_at:string; mine:boolean; status:string }[] };
      set_member_marks: { Args: { p_member: string; p_ids: string[]; p_kind: string; p_add: boolean }; Returns: number };
      my_collection: { Args: Record<never, never>; Returns: { id: string; title: string; image_url: string; artist: string | null; saved_at: string }[] };
      my_artwork_marks: { Args: { p_id: string }; Returns: { liked: boolean; saved: boolean; likes: number }[] };
      set_artist_follow: { Args: { p_member: string; p_artist: string; p_follow: boolean }; Returns: boolean };
      followed_artists: { Args: Record<never, never>; Returns: { artist_id: string; slug: string | null; display_name: string | null; followed_at: string }[] };
      following_feed: { Args: { p_before?: string; p_id?: string }; Returns: { id: string; title: string; image_url: string; medium: string | null; published_at: string; slug: string; display_name: string }[] };
      release_artist_profile_hold: { Args: { p_artist: string; p_actor: string; p_reason: string; p_revision: string }; Returns: undefined };
      attach_artist_image: { Args: { p_user_id: string; p_artwork_id: string; p_revision: string; p_path: string }; Returns: string };
      publish_artist_draft: { Args: { p_user_id: string; p_artwork_id: string; p_revision: string; p_private_path: string; p_public_path: string; p_public_url: string }; Returns: string };
      review_artist_profile_report: { Args: { p_report_id: string; p_decision: string; p_reason: string; p_actor: string }; Returns: string };
      get_artist_published_artworks: { Args: { p_artist_user_id: string }; Returns: { id: string; title: string; description: string | null; image_url: string; category: string | null; medium: string | null; created_at: string }[] };
      can_manage_artist_media: { Args: { p_user_id: string; p_artwork_id: string }; Returns: boolean };
      create_artist_artwork_draft: {
        Args: { p_title: string; p_description: string | null; p_medium: string | null; p_dimensions: string | null; p_category: string | null };
        Returns: Pick<Database["public"]["Tables"]["artworks"]["Row"],
          "id" | "title" | "description" | "artist" | "medium" | "dimensions" | "category" | "publication_status" | "updated_at">[];
      };
      withdraw_artist_application: { Args: { p_application_id: string }; Returns: boolean };
      review_artist_application: { Args: { p_application_id: string; p_decision: "approved" | "rejected";
        p_reason: string; p_actor: string }; Returns: string };
      set_artist_access_state: { Args: { p_user_id: string; p_state: ArtistAccessStatus;
        p_reason: string; p_actor: string }; Returns: ArtistAccessStatus };
      set_commission_intake_enabled: {
        Args: { p_enabled: boolean; p_actor: string };
        Returns: boolean;
      };
      commission_unread_counts: { Args: Record<string, never>; Returns: { commission_id: string; unread_count: number }[] };
      mark_commission_owner_read: { Args: { p_commission_id: string; p_seen_through: string }; Returns: string | null };
      set_exhibition_publication: {
        Args: { p_publish: boolean; p_actor: string };
        Returns: boolean;
      };
      is_owner_session_active: { Args: { p_session_id: string; p_user_id: string }; Returns: boolean };
      owner_session_expires_at: { Args: { p_session_id: string; p_user_id: string }; Returns: string | null };
      commission_business_metrics: { Args: Record<string, never>; Returns: Json };
      attach_commission_order: {
        Args: { p_commission_id: string; p_order_id: string; p_amount: number; p_currency: string };
        Returns: string;
      };
      record_commission_capture: {
        Args: { p_commission_id: string; p_order_id: string; p_payment_id: string;
          p_amount: number; p_currency: string; p_method?: string | null; p_event_id?: string | null };
        Returns: string;
      };
      record_commission_refund: {
        Args: { p_event_id: string; p_refund_id: string; p_payment_id: string;
          p_amount: number; p_processed: boolean };
        Returns: string;
      };
      accept_commission_quote: {
        Args: { p_commission_id: string; p_quote_version: number;
          p_checkout_token_hash: string; p_expires_at: string };
        Returns: string;
      };
      attach_commission_references: {
        Args: { p_commission_id: string; p_claims: Json };
        Returns: number;
      };
      release_commission_deliverables: {
        Args: { p_commission_id: string; p_actor: string; p_body?: string | null };
        Returns: string;
      };
      apply_commission_transition: {
        Args: { p_commission_id: string; p_expected_status: string; p_quote_version: number;
          p_next_status: string | null; p_action: string; p_actor_type: string; p_actor: string;
          p_body: string | null; p_metadata: Json; p_changes?: Json;
          p_notify_recipient?: string | null; p_notify_audience?: string | null };
        Returns: string;
      };
      ensure_commission_submission_events: {
        Args: { p_commission_id: string; p_owner_recipient?: string | null };
        Returns: string;
      };
      accept_commission_quote_with_notice: {
        Args: { p_commission_id: string; p_quote_version: number; p_checkout_token_hash: string;
          p_expires_at: string; p_owner_recipient?: string | null };
        Returns: string;
      };
    };
    Enums: {
      commission_status: CommissionStatus;
      payment_status: PaymentStatus;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
}
