export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

// Enums do banco — gerados de pg_enum em 2025-05-01
export type AppRole = 'admin' | 'user'
export type ConnectionStatus = 'connected' | 'disconnected' | 'pending' | 'error'
export type HealthCheckType = 'whatsapp_token' | 'whatsapp_webhook' | 'google_token' | 'google_api' | 'media_processing'
export type HealthStatus = 'healthy' | 'warning' | 'critical' | 'unknown'
export type MediaType = 'image' | 'video' | 'audio' | 'document'
export type PlanType = 'free' | 'starter' | 'pro' | 'business' | 'professional' | 'scale'
export type SyncStatus = 'pending' | 'processing' | 'completed' | 'failed' | 'skipped'
export type ContactSyncRule = 'block' | 'allow'
export type DocumentCategory =
  | 'identification'
  | 'financial_receipt'
  | 'proof_of_residence'
  | 'contract'
  | 'invoice'
  | 'other'
export type ExtractionStatus =
  | 'pending'
  | 'processing'
  | 'completed'
  | 'failed'
  | 'low_confidence'
  | 'not_applicable'

export interface Database {
  public: {
    Tables: {
      user_roles: {
        Row: {
          id: string
          user_id: string
          role: AppRole
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          role: AppRole
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          role?: AppRole
          created_at?: string
        }
      }
      connections: {
        Row: {
          id: string
          user_id: string
          whatsapp_phone_number_id: string | null
          whatsapp_business_account_id: string | null
          whatsapp_access_token: string | null
          whatsapp_webhook_verify_token: string | null
          whatsapp_status: string
          whatsapp_connected_at: string | null
          google_client_id: string | null
          google_client_secret: string | null
          google_redirect_uri: string | null
          google_access_token: string | null
          google_refresh_token: string | null
          google_token_expires_at: string | null
          google_status: string
          google_connected_at: string | null
          google_root_folder: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          whatsapp_phone_number_id?: string | null
          whatsapp_business_account_id?: string | null
          whatsapp_access_token?: string | null
          whatsapp_webhook_verify_token?: string | null
          whatsapp_status?: string
          whatsapp_connected_at?: string | null
          google_client_id?: string | null
          google_client_secret?: string | null
          google_redirect_uri?: string | null
          google_access_token?: string | null
          google_refresh_token?: string | null
          google_token_expires_at?: string | null
          google_status?: string
          google_connected_at?: string | null
          google_root_folder?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          whatsapp_phone_number_id?: string | null
          whatsapp_business_account_id?: string | null
          whatsapp_access_token?: string | null
          whatsapp_webhook_verify_token?: string | null
          whatsapp_status?: string
          whatsapp_connected_at?: string | null
          google_client_id?: string | null
          google_client_secret?: string | null
          google_redirect_uri?: string | null
          google_access_token?: string | null
          google_refresh_token?: string | null
          google_token_expires_at?: string | null
          google_status?: string
          google_connected_at?: string | null
          google_root_folder?: string | null
          created_at?: string
          updated_at?: string
        }
      }
      user_settings: {
        Row: {
          id: string
          user_id: string
          auto_sync_enabled: boolean
          sync_images: boolean
          sync_videos: boolean
          sync_audio: boolean
          sync_documents: boolean
          folder_structure: string
          notification_email: string | null
          notification_on_error: boolean
          notification_on_success: boolean
          ai_extraction_enabled: boolean
          organizer_enabled: boolean
          client_pages_enabled: boolean
          missing_docs_enabled: boolean
          push_notifications_enabled: boolean
          push_pref_new_documents: boolean
          push_pref_review_queue: boolean
          push_pref_checklist_completed: boolean
          push_pref_missing_docs_daily: boolean
          pacote_escritorio_enabled: boolean
          push_pref_billing: boolean
          organizer_name_pattern: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          auto_sync_enabled?: boolean
          sync_images?: boolean
          sync_videos?: boolean
          sync_audio?: boolean
          sync_documents?: boolean
          folder_structure?: string
          notification_email?: string | null
          notification_on_error?: boolean
          notification_on_success?: boolean
          ai_extraction_enabled?: boolean
          organizer_enabled?: boolean
          client_pages_enabled?: boolean
          missing_docs_enabled?: boolean
          push_notifications_enabled?: boolean
          push_pref_new_documents?: boolean
          push_pref_review_queue?: boolean
          push_pref_checklist_completed?: boolean
          push_pref_missing_docs_daily?: boolean
          pacote_escritorio_enabled?: boolean
          push_pref_billing?: boolean
          organizer_name_pattern?: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          auto_sync_enabled?: boolean
          sync_images?: boolean
          sync_videos?: boolean
          sync_audio?: boolean
          sync_documents?: boolean
          folder_structure?: string
          notification_email?: string | null
          notification_on_error?: boolean
          notification_on_success?: boolean
          ai_extraction_enabled?: boolean
          organizer_enabled?: boolean
          client_pages_enabled?: boolean
          missing_docs_enabled?: boolean
          push_notifications_enabled?: boolean
          push_pref_new_documents?: boolean
          push_pref_review_queue?: boolean
          push_pref_checklist_completed?: boolean
          push_pref_missing_docs_daily?: boolean
          pacote_escritorio_enabled?: boolean
          push_pref_billing?: boolean
          organizer_name_pattern?: string
          created_at?: string
          updated_at?: string
        }
      }
      media_files: {
        Row: {
          id: string
          user_id: string
          whatsapp_media_id: string
          whatsapp_message_id: string | null
          whatsapp_connection_id: string | null
          sender_phone: string | null
          sender_name: string | null
          file_name: string | null
          file_type: MediaType
          file_size_bytes: number | null
          mime_type: string
          google_drive_file_id: string | null
          google_drive_folder_id: string | null
          google_drive_url: string | null
          google_drive_account_id: string | null
          status: SyncStatus
          error_message: string | null
          retry_count: number
          is_permanent_failure: boolean
          last_attempt_at: string | null
          received_at: string
          processed_at: string | null
          uploaded_at: string | null
          document_category: DocumentCategory | null
          extraction_status: ExtractionStatus | null
          organizer_status: string | null
          organized_at: string | null
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          whatsapp_media_id: string
          whatsapp_message_id?: string | null
          whatsapp_connection_id?: string | null
          sender_phone?: string | null
          sender_name?: string | null
          file_name?: string | null
          file_type: MediaType
          file_size_bytes?: number | null
          mime_type: string
          google_drive_file_id?: string | null
          google_drive_folder_id?: string | null
          google_drive_url?: string | null
          google_drive_account_id?: string | null
          status?: SyncStatus
          error_message?: string | null
          retry_count?: number
          is_permanent_failure?: boolean
          last_attempt_at?: string | null
          received_at?: string
          processed_at?: string | null
          uploaded_at?: string | null
          document_category?: DocumentCategory | null
          extraction_status?: ExtractionStatus | null
          organizer_status?: string | null
          organized_at?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          whatsapp_media_id?: string
          whatsapp_message_id?: string | null
          whatsapp_connection_id?: string | null
          sender_phone?: string | null
          sender_name?: string | null
          file_name?: string | null
          file_type?: MediaType
          file_size_bytes?: number | null
          mime_type?: string
          google_drive_file_id?: string | null
          google_drive_folder_id?: string | null
          google_drive_url?: string | null
          google_drive_account_id?: string | null
          status?: SyncStatus
          error_message?: string | null
          retry_count?: number
          is_permanent_failure?: boolean
          last_attempt_at?: string | null
          received_at?: string
          processed_at?: string | null
          uploaded_at?: string | null
          document_category?: DocumentCategory | null
          extraction_status?: ExtractionStatus | null
          organizer_status?: string | null
          organized_at?: string | null
          created_at?: string
        }
      }
      media_extractions: {
        Row: {
          id: string
          media_file_id: string
          user_id: string
          document_category: DocumentCategory | null
          confidence_score: number | null
          extracted_fields: Json
          extraction_status: ExtractionStatus
          error_message: string | null
          model_used: string | null
          ai_input_tokens: number | null
          ai_output_tokens: number | null
          processed_at: string | null
          created_at: string
        }
        Insert: {
          id?: string
          media_file_id: string
          user_id: string
          document_category?: DocumentCategory | null
          confidence_score?: number | null
          extracted_fields?: Json
          extraction_status?: ExtractionStatus
          error_message?: string | null
          model_used?: string | null
          ai_input_tokens?: number | null
          ai_output_tokens?: number | null
          processed_at?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          media_file_id?: string
          user_id?: string
          document_category?: DocumentCategory | null
          confidence_score?: number | null
          extracted_fields?: Json
          extraction_status?: ExtractionStatus
          error_message?: string | null
          model_used?: string | null
          ai_input_tokens?: number | null
          ai_output_tokens?: number | null
          processed_at?: string | null
          created_at?: string
        }
      }
      contacts: {
        Row: { id: string; user_id: string; sender_phone_normalized: string; display_name: string; created_at: string; updated_at: string }
        Insert: { id?: string; user_id: string; sender_phone_normalized: string; display_name: string; created_at?: string; updated_at?: string }
        Update: { id?: string; user_id?: string; sender_phone_normalized?: string; display_name?: string; created_at?: string; updated_at?: string }
      }
      media_organization_log: {
        Row: { id: string; media_file_id: string; user_id: string; status: string; document_category: string | null; confidence_score: number | null; old_file_name: string | null; new_file_name: string | null; old_folder_id: string | null; new_folder_id: string | null; error_message: string | null; created_at: string }
        Insert: { id?: string; media_file_id: string; user_id: string; status: string; document_category?: string | null; confidence_score?: number | null; old_file_name?: string | null; new_file_name?: string | null; old_folder_id?: string | null; new_folder_id?: string | null; error_message?: string | null; created_at?: string }
        Update: { id?: string; media_file_id?: string; user_id?: string; status?: string; document_category?: string | null; confidence_score?: number | null; old_file_name?: string | null; new_file_name?: string | null; old_folder_id?: string | null; new_folder_id?: string | null; error_message?: string | null; created_at?: string }
      }
      sync_logs: {
        Row: {
          id: string
          user_id: string
          media_file_id: string | null
          action: string
          status: SyncStatus
          message: string | null
          metadata: Json | null
          source: string | null
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          media_file_id?: string | null
          action: string
          status: SyncStatus
          message?: string | null
          metadata?: Json | null
          source?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          media_file_id?: string | null
          action?: string
          status?: SyncStatus
          message?: string | null
          metadata?: Json | null
          source?: string | null
          created_at?: string
        }
      }
      whatsapp_connections: {
        Row: {
          id: string
          user_id: string
          label: string | null
          phone_number_id: string
          customer_phone_number: string | null
          meta_phone_number_id: string | null
          meta_waba_id: string | null
          status: ConnectionStatus
          connected_at: string | null
          provider: string | null
          automation_paused: boolean
          automation_paused_at: string | null
          automation_pause_reason: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          label?: string | null
          phone_number_id: string
          customer_phone_number?: string | null
          meta_phone_number_id?: string | null
          meta_waba_id?: string | null
          status?: ConnectionStatus
          connected_at?: string | null
          provider?: string | null
          automation_paused?: boolean
          automation_paused_at?: string | null
          automation_pause_reason?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          label?: string | null
          phone_number_id?: string
          customer_phone_number?: string | null
          meta_phone_number_id?: string | null
          meta_waba_id?: string | null
          status?: ConnectionStatus
          connected_at?: string | null
          provider?: string | null
          automation_paused?: boolean
          automation_paused_at?: string | null
          automation_pause_reason?: string | null
          created_at?: string
          updated_at?: string
        }
      }
      /** Somente service_role. O frontend não deve consultar esta tabela. */
      whatsapp_connection_secrets: {
        Row: {
          id: string
          connection_id: string
          meta_access_token: string | null
          twilio_account_sid: string | null
          twilio_auth_token: string | null
          twilio_subaccount_auth_token: string | null
          updated_at: string
        }
        Insert: {
          id?: string
          connection_id: string
          meta_access_token?: string | null
          twilio_account_sid?: string | null
          twilio_auth_token?: string | null
          twilio_subaccount_auth_token?: string | null
          updated_at?: string
        }
        Update: {
          id?: string
          connection_id?: string
          meta_access_token?: string | null
          twilio_account_sid?: string | null
          twilio_auth_token?: string | null
          twilio_subaccount_auth_token?: string | null
          updated_at?: string
        }
      }
      /** Somente service_role. O frontend não deve consultar esta tabela. */
      rate_limit_events: {
        Row: {
          id: string
          user_id: string
          action: string
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          action: string
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          action?: string
          created_at?: string
        }
      }
      contact_sync_blocks: {
        Row: {
          id: string
          user_id: string
          whatsapp_connection_id: string | null
          sender_phone_normalized: string
          sender_display_name: string | null
          rule: ContactSyncRule
          reason: string | null
          blocked_until: string | null
          source: string
          created_at: string
          updated_at: string
          created_by: string | null
        }
        Insert: {
          id?: string
          user_id: string
          whatsapp_connection_id?: string | null
          sender_phone_normalized: string
          sender_display_name?: string | null
          rule?: ContactSyncRule
          reason?: string | null
          blocked_until?: string | null
          source?: string
          created_at?: string
          updated_at?: string
          created_by?: string | null
        }
        Update: {
          id?: string
          user_id?: string
          whatsapp_connection_id?: string | null
          sender_phone_normalized?: string
          sender_display_name?: string | null
          rule?: ContactSyncRule
          reason?: string | null
          blocked_until?: string | null
          source?: string
          created_at?: string
          updated_at?: string
          created_by?: string | null
        }
      }
      contact_document_checklists: {
        Row: {
          id: string
          user_id: string
          sender_phone_normalized: string
          sender_display_name: string | null
          case_label: string
          required_categories: DocumentCategory[]
          whatsapp_reminder_enabled: boolean
          last_reminder_at: string | null
          template_key: string | null
          items: Json
          completed_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          sender_phone_normalized: string
          sender_display_name?: string | null
          case_label?: string
          required_categories: DocumentCategory[]
          whatsapp_reminder_enabled?: boolean
          last_reminder_at?: string | null
          template_key?: string | null
          items?: Json
          completed_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          sender_phone_normalized?: string
          sender_display_name?: string | null
          case_label?: string
          required_categories?: DocumentCategory[]
          whatsapp_reminder_enabled?: boolean
          last_reminder_at?: string | null
          template_key?: string | null
          items?: Json
          completed_at?: string | null
          created_at?: string
          updated_at?: string
        }
      }
      checklist_templates: {
        Row: {
          id: string
          user_id: string
          name: string
          items: Json
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          name: string
          items?: Json
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          name?: string
          items?: Json
          created_at?: string
          updated_at?: string
        }
      }
      whatsapp_contact_activity: {
        Row: {
          user_id: string
          sender_phone_normalized: string
          last_inbound_at: string
        }
        Insert: {
          user_id: string
          sender_phone_normalized: string
          last_inbound_at?: string
        }
        Update: {
          user_id?: string
          sender_phone_normalized?: string
          last_inbound_at?: string
        }
      }
      checklist_reminder_log: {
        Row: {
          id: string
          user_id: string
          checklist_id: string | null
          channel: string
          status: string
          sent_by: string
          missing_items: Json
          message_text: string | null
          error_message: string | null
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          checklist_id?: string | null
          channel: string
          status: string
          sent_by?: string
          missing_items?: Json
          message_text?: string | null
          error_message?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          checklist_id?: string | null
          channel?: string
          status?: string
          sent_by?: string
          missing_items?: Json
          message_text?: string | null
          error_message?: string | null
          created_at?: string
        }
      }
      subscriptions: {
        Row: {
          id: string
          user_id: string
          plan: PlanType
          plan_name: string | null
          plan_price: number | null
          monthly_file_limit: number | null
          files_used_current_month: number | null
          monthly_extraction_limit: number | null
          extractions_used_current_month: number | null
          overage_enabled: boolean
          stripe_subscription_id: string | null
          stripe_customer_id: string | null
          payment_status: string | null
          current_period_end: string | null
          is_active: boolean
          manually_disabled: boolean
          disabled_reason: string | null
          status: string | null
          trial_started_at: string | null
          trial_ends_at: string | null
          trial_used: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          plan?: PlanType
          plan_name?: string | null
          plan_price?: number | null
          monthly_file_limit?: number | null
          files_used_current_month?: number | null
          monthly_extraction_limit?: number | null
          extractions_used_current_month?: number | null
          overage_enabled?: boolean
          stripe_subscription_id?: string | null
          stripe_customer_id?: string | null
          payment_status?: string | null
          current_period_end?: string | null
          is_active?: boolean
          manually_disabled?: boolean
          disabled_reason?: string | null
          status?: string | null
          trial_started_at?: string | null
          trial_ends_at?: string | null
          trial_used?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          plan?: PlanType
          plan_name?: string | null
          plan_price?: number | null
          monthly_file_limit?: number | null
          files_used_current_month?: number | null
          monthly_extraction_limit?: number | null
          extractions_used_current_month?: number | null
          overage_enabled?: boolean
          stripe_subscription_id?: string | null
          stripe_customer_id?: string | null
          payment_status?: string | null
          current_period_end?: string | null
          is_active?: boolean
          manually_disabled?: boolean
          disabled_reason?: string | null
          status?: string | null
          trial_started_at?: string | null
          trial_ends_at?: string | null
          trial_used?: boolean
          created_at?: string
          updated_at?: string
        }
      }
    }
    Functions: {
      has_role: {
        Args: {
          _user_id: string
          _role: AppRole
        }
        Returns: boolean
      }
      increment_files_used: {
        Args: {
          p_user_id: string
        }
        Returns: void
      }
      increment_extractions_used: {
        Args: {
          p_user_id: string
        }
        Returns: void
      }
      plan_allows_ai_extraction: {
        Args: {
          p_user_id: string
        }
        Returns: {
          allowed: boolean
          reason_code: string | null
          used_count: number
          limit_count: number
        }[]
      }
      check_media_automation_allowed: {
        Args: {
          p_user_id: string
          p_connection_id: string
          p_sender_phone: string
        }
        Returns: Json
      }
      check_and_record_rate_limit: {
        Args: {
          p_user_id: string
          p_action: string
          p_max_requests: number
          p_window_seconds: number
        }
        Returns: boolean
      }
    }
  }
}
