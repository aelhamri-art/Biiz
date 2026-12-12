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
      ad_performance: {
        Row: {
          budget: number | null
          campaign_id: string | null
          clicks: number
          content_id: string | null
          conversions: number
          created_at: string
          created_by: string
          distribution_id: string | null
          external_id: string | null
          id: string
          impressions: number
          learning: string | null
          name: string
          period_end: string | null
          period_start: string | null
          platform: string
          reach: number
          revenue: number
          spend: number
          status: string
          synced_at: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          budget?: number | null
          campaign_id?: string | null
          clicks?: number
          content_id?: string | null
          conversions?: number
          created_at?: string
          created_by?: string
          distribution_id?: string | null
          external_id?: string | null
          id?: string
          impressions?: number
          learning?: string | null
          name: string
          period_end?: string | null
          period_start?: string | null
          platform: string
          reach?: number
          revenue?: number
          spend?: number
          status?: string
          synced_at?: string | null
          workspace_id: string
        }
        Update: {
          budget?: number | null
          campaign_id?: string | null
          clicks?: number
          content_id?: string | null
          conversions?: number
          created_at?: string
          created_by?: string
          distribution_id?: string | null
          external_id?: string | null
          id?: string
          impressions?: number
          learning?: string | null
          name?: string
          period_end?: string | null
          period_start?: string | null
          platform?: string
          reach?: number
          revenue?: number
          spend?: number
          status?: string
          synced_at?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ad_performance_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ad_performance_content_id_fkey"
            columns: ["content_id"]
            isOneToOne: false
            referencedRelation: "contents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ad_performance_distribution_id_fkey"
            columns: ["distribution_id"]
            isOneToOne: false
            referencedRelation: "distributions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ad_performance_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      bi_data_sources: {
        Row: {
          active: boolean
          created_at: string
          created_by: string
          id: string
          key_hash: string
          key_prefix: string
          kind: string
          last_event_at: string | null
          name: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          created_by: string
          id?: string
          key_hash: string
          key_prefix: string
          kind?: string
          last_event_at?: string | null
          name: string
          workspace_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          created_by?: string
          id?: string
          key_hash?: string
          key_prefix?: string
          kind?: string
          last_event_at?: string | null
          name?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bi_data_sources_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      bi_events: {
        Row: {
          booking_external_id: string | null
          capability: string | null
          currency: string | null
          customer_external_id: string | null
          employee_external_id: string | null
          event_name: string
          external_event_id: string
          id: string
          location_external_id: string | null
          metadata: NonNullable<Json>
          occurred_at: string
          received_at: string
          revenue_cents: number | null
          service_external_id: string | null
          session_id: string | null
          source_id: string
          utm_campaign: string | null
          utm_content: string | null
          utm_medium: string | null
          utm_source: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          booking_external_id?: string | null
          capability?: string | null
          currency?: string | null
          customer_external_id?: string | null
          employee_external_id?: string | null
          event_name: string
          external_event_id: string
          id?: string
          location_external_id?: string | null
          metadata?: NonNullable<Json>
          occurred_at: string
          received_at?: string
          revenue_cents?: number | null
          service_external_id?: string | null
          session_id?: string | null
          source_id: string
          utm_campaign?: string | null
          utm_content?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          workspace_id: string
        }
        Update: {
          booking_external_id?: string | null
          capability?: string | null
          currency?: string | null
          customer_external_id?: string | null
          employee_external_id?: string | null
          event_name?: string
          external_event_id?: string
          id?: string
          location_external_id?: string | null
          metadata?: NonNullable<Json>
          occurred_at?: string
          received_at?: string
          revenue_cents?: number | null
          service_external_id?: string | null
          session_id?: string | null
          source_id?: string
          utm_campaign?: string | null
          utm_content?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bi_events_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "bi_data_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bi_events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      bi_ingestion_errors: {
        Row: {
          created_at: string
          external_event_id: string | null
          id: string
          reason: string
          source_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          external_event_id?: string | null
          id?: string
          reason: string
          source_id: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          external_event_id?: string | null
          id?: string
          reason?: string
          source_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bi_ingestion_errors_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "bi_data_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bi_ingestion_errors_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      bi_saved_analyses: {
        Row: {
          config: NonNullable<Json>
          created_at: string
          created_by: string
          id: string
          name: string
          pinned: boolean
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          config: NonNullable<Json>
          created_at?: string
          created_by?: string
          id?: string
          name: string
          pinned?: boolean
          workspace_id: string
        }
        Update: {
          config?: NonNullable<Json>
          created_at?: string
          created_by?: string
          id?: string
          name?: string
          pinned?: boolean
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bi_saved_analyses_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      bi_source_sync_state: {
        Row: {
          accepted_count: number
          duplicate_count: number
          last_error: string | null
          last_error_at: string | null
          last_received_at: string | null
          last_success_at: string | null
          rejected_count: number
          source_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          accepted_count?: number
          duplicate_count?: number
          last_error?: string | null
          last_error_at?: string | null
          last_received_at?: string | null
          last_success_at?: string | null
          rejected_count?: number
          source_id: string
          workspace_id: string
        }
        Update: {
          accepted_count?: number
          duplicate_count?: number
          last_error?: string | null
          last_error_at?: string | null
          last_received_at?: string | null
          last_success_at?: string | null
          rejected_count?: number
          source_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bi_source_sync_state_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: true
            referencedRelation: "bi_data_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bi_source_sync_state_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      biiz_companies: {
        Row: {
          created_at: string
          id: string
          name: string
          owner_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          owner_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          owner_id?: string
        }
        Relationships: []
      }
      calendar_events: {
        Row: {
          content_id: string | null
          created_at: string
          created_by: string
          event_date: string
          id: string
          kind: string
          location: string | null
          notes: string | null
          start_time: string | null
          title: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          content_id?: string | null
          created_at?: string
          created_by?: string
          event_date: string
          id?: string
          kind?: string
          location?: string | null
          notes?: string | null
          start_time?: string | null
          title: string
          workspace_id: string
        }
        Update: {
          content_id?: string | null
          created_at?: string
          created_by?: string
          event_date?: string
          id?: string
          kind?: string
          location?: string | null
          notes?: string | null
          start_time?: string | null
          title?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendar_events_content_id_fkey"
            columns: ["content_id"]
            isOneToOne: false
            referencedRelation: "contents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calendar_events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      campaigns: {
        Row: {
          budget: number | null
          created_at: string
          created_by: string
          end_date: string | null
          id: string
          name: string
          notes: string | null
          objective: string | null
          offer: string | null
          start_date: string | null
          status: string
          target: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          budget?: number | null
          created_at?: string
          created_by?: string
          end_date?: string | null
          id?: string
          name: string
          notes?: string | null
          objective?: string | null
          offer?: string | null
          start_date?: string | null
          status?: string
          target?: string | null
          workspace_id: string
        }
        Update: {
          budget?: number | null
          created_at?: string
          created_by?: string
          end_date?: string | null
          id?: string
          name?: string
          notes?: string | null
          objective?: string | null
          offer?: string | null
          start_date?: string | null
          status?: string
          target?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaigns_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      clicks: {
        Row: {
          created_at: string
          id: string
          link_id: string
          referrer: string | null
          user_agent: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          link_id: string
          referrer?: string | null
          user_agent?: string | null
          workspace_id: string
        }
        Update: {
          created_at?: string
          id?: string
          link_id?: string
          referrer?: string | null
          user_agent?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "clicks_link_id_fkey"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "links"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clicks_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      contents: {
        Row: {
          asset_url: string | null
          assignee_id: string | null
          body: string | null
          business_objective: string | null
          campaign_id: string | null
          caption: string | null
          created_at: string
          created_by: string
          cta: string | null
          due_date: string | null
          file_name: string | null
          file_path: string | null
          format: string | null
          format_detail: string | null
          id: string
          link_id: string | null
          mission_id: string | null
          nature: string | null
          planned_day: string | null
          platform: string | null
          pre_publish_check: string | null
          preview_note: string | null
          publish_date: string | null
          source_id: string | null
          status: string
          target_summary: string | null
          title: string
          type: string
          visual_status: string | null
          week_label: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          asset_url?: string | null
          assignee_id?: string | null
          body?: string | null
          business_objective?: string | null
          campaign_id?: string | null
          caption?: string | null
          created_at?: string
          created_by?: string
          cta?: string | null
          due_date?: string | null
          file_name?: string | null
          file_path?: string | null
          format?: string | null
          format_detail?: string | null
          id?: string
          link_id?: string | null
          mission_id?: string | null
          nature?: string | null
          planned_day?: string | null
          platform?: string | null
          pre_publish_check?: string | null
          preview_note?: string | null
          publish_date?: string | null
          source_id?: string | null
          status?: string
          target_summary?: string | null
          title: string
          type: string
          visual_status?: string | null
          week_label?: string | null
          workspace_id: string
        }
        Update: {
          asset_url?: string | null
          assignee_id?: string | null
          body?: string | null
          business_objective?: string | null
          campaign_id?: string | null
          caption?: string | null
          created_at?: string
          created_by?: string
          cta?: string | null
          due_date?: string | null
          file_name?: string | null
          file_path?: string | null
          format?: string | null
          format_detail?: string | null
          id?: string
          link_id?: string | null
          mission_id?: string | null
          nature?: string | null
          planned_day?: string | null
          platform?: string | null
          pre_publish_check?: string | null
          preview_note?: string | null
          publish_date?: string | null
          source_id?: string | null
          status?: string
          target_summary?: string | null
          title?: string
          type?: string
          visual_status?: string | null
          week_label?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contents_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contents_link_id_fkey"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "links"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contents_mission_id_fkey"
            columns: ["mission_id"]
            isOneToOne: false
            referencedRelation: "kitchen_missions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contents_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      distributions: {
        Row: {
          campaign_id: string | null
          channel: string
          clicks: number | null
          comments: number | null
          content_id: string
          created_at: string
          created_by: string
          id: string
          impressions: number | null
          likes: number | null
          link_id: string | null
          mode: string
          notes: string | null
          profile_visits: number | null
          published_on: string | null
          reach: number | null
          saves: number | null
          shares: number | null
          status: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          campaign_id?: string | null
          channel: string
          clicks?: number | null
          comments?: number | null
          content_id: string
          created_at?: string
          created_by?: string
          id?: string
          impressions?: number | null
          likes?: number | null
          link_id?: string | null
          mode?: string
          notes?: string | null
          profile_visits?: number | null
          published_on?: string | null
          reach?: number | null
          saves?: number | null
          shares?: number | null
          status?: string
          workspace_id: string
        }
        Update: {
          campaign_id?: string | null
          channel?: string
          clicks?: number | null
          comments?: number | null
          content_id?: string
          created_at?: string
          created_by?: string
          id?: string
          impressions?: number | null
          likes?: number | null
          link_id?: string | null
          mode?: string
          notes?: string | null
          profile_visits?: number | null
          published_on?: string | null
          reach?: number | null
          saves?: number | null
          shares?: number | null
          status?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "distributions_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "distributions_content_id_fkey"
            columns: ["content_id"]
            isOneToOne: false
            referencedRelation: "contents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "distributions_link_id_fkey"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "links"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "distributions_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      events: {
        Row: {
          created_at: string
          first_link_id: string | null
          id: string
          link_id: string | null
          name: string
          page: string | null
          props: Json | null
          session_id: string | null
          visitor_id: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          first_link_id?: string | null
          id?: string
          link_id?: string | null
          name: string
          page?: string | null
          props?: Json | null
          session_id?: string | null
          visitor_id?: string | null
          workspace_id: string
        }
        Update: {
          created_at?: string
          first_link_id?: string | null
          id?: string
          link_id?: string | null
          name?: string
          page?: string | null
          props?: Json | null
          session_id?: string | null
          visitor_id?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "events_first_link_id_fkey"
            columns: ["first_link_id"]
            isOneToOne: false
            referencedRelation: "links"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_link_id_fkey"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "links"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      kitchen_inspirations: {
        Row: {
          created_at: string
          created_by: string
          id: string
          tags: string[]
          takeaway: string | null
          title: string
          url: string
          why: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          id?: string
          tags?: string[]
          takeaway?: string | null
          title: string
          url: string
          why?: string | null
          workspace_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          tags?: string[]
          takeaway?: string | null
          title?: string
          url?: string
          why?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "kitchen_inspirations_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      kitchen_missions: {
        Row: {
          created_at: string
          created_by: string
          duration_min: number | null
          id: string
          kind: string
          never: string | null
          people: string | null
          period_start: string
          pitch: string | null
          plans: NonNullable<Json>
          position: number
          scope: string
          title: string
          want: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          duration_min?: number | null
          id?: string
          kind?: string
          never?: string | null
          people?: string | null
          period_start: string
          pitch?: string | null
          plans?: NonNullable<Json>
          position?: number
          scope?: string
          title: string
          want?: string | null
          workspace_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          duration_min?: number | null
          id?: string
          kind?: string
          never?: string | null
          people?: string | null
          period_start?: string
          pitch?: string | null
          plans?: NonNullable<Json>
          position?: number
          scope?: string
          title?: string
          want?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "kitchen_missions_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      links: {
        Row: {
          archived_at: string | null
          campaign_id: string | null
          code: string
          created_at: string
          created_by: string
          destination_url: string
          id: string
          name: string
          utm_campaign: string
          utm_content: string | null
          utm_medium: string
          utm_source: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          campaign_id?: string | null
          code: string
          created_at?: string
          created_by?: string
          destination_url: string
          id?: string
          name: string
          utm_campaign: string
          utm_content?: string | null
          utm_medium: string
          utm_source: string
          workspace_id: string
        }
        Update: {
          archived_at?: string | null
          campaign_id?: string | null
          code?: string
          created_at?: string
          created_by?: string
          destination_url?: string
          id?: string
          name?: string
          utm_campaign?: string
          utm_content?: string | null
          utm_medium?: string
          utm_source?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "links_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "links_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      maximus_usage: {
        Row: {
          count: number
          day: string
          kind: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          count?: number
          day: string
          kind: string
          user_id: string
        }
        Update: {
          count?: number
          day?: string
          kind?: string
          user_id?: string
        }
        Relationships: []
      }
      os_agent_journal: {
        Row: {
          action: string
          actor_id: string
          after: Json | null
          agent_id: string
          args: NonNullable<Json>
          before: Json | null
          created_at: string
          entity: string
          entity_id: string | null
          id: number
          org_id: string
          reason: string
          request_id: string | null
          result: Json | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          after?: Json | null
          agent_id: string
          args?: NonNullable<Json>
          before?: Json | null
          created_at?: string
          entity?: string
          entity_id?: string | null
          id?: never
          org_id: string
          reason?: string
          request_id?: string | null
          result?: Json | null
        }
        Update: {
          action?: string
          actor_id?: string
          after?: Json | null
          agent_id?: string
          args?: NonNullable<Json>
          before?: Json | null
          created_at?: string
          entity?: string
          entity_id?: string | null
          id?: never
          org_id?: string
          reason?: string
          request_id?: string | null
          result?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "os_agent_journal_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "os_agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "os_agent_journal_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "os_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      os_agents: {
        Row: {
          created_at: string
          created_by: string
          expires_at: string | null
          id: string
          last_used_at: string | null
          name: string
          oauth_client_id: string | null
          org_id: string
          revoked_at: string | null
          revoked_by: string | null
          scopes: string[]
          token_hash: string
          token_prefix: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          expires_at?: string | null
          id?: string
          last_used_at?: string | null
          name: string
          oauth_client_id?: string | null
          org_id: string
          revoked_at?: string | null
          revoked_by?: string | null
          scopes: string[]
          token_hash: string
          token_prefix: string
          user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          expires_at?: string | null
          id?: string
          last_used_at?: string | null
          name?: string
          oauth_client_id?: string | null
          org_id?: string
          revoked_at?: string | null
          revoked_by?: string | null
          scopes?: string[]
          token_hash?: string
          token_prefix?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "os_agents_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "os_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      os_audit: {
        Row: {
          actor_id: string
          blocker: string
          created_at: string
          evidence: string
          id: number
          new_status: string
          old_status: string | null
          org_id: string
          task_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          blocker?: string
          created_at?: string
          evidence?: string
          id?: never
          new_status: string
          old_status?: string | null
          org_id: string
          task_id: string
        }
        Update: {
          actor_id?: string
          blocker?: string
          created_at?: string
          evidence?: string
          id?: never
          new_status?: string
          old_status?: string | null
          org_id?: string
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "os_audit_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "os_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "os_audit_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "os_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      os_decisions: {
        Row: {
          created_at: string
          id: string
          org_id: string
          rationale: string
          title: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          org_id: string
          rationale: string
          title: string
        }
        Update: {
          created_at?: string
          id?: string
          org_id?: string
          rationale?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "os_decisions_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "os_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      os_goals: {
        Row: {
          created_at: string
          due_on: string | null
          id: string
          metric: string
          org_id: string
          title: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          due_on?: string | null
          id?: string
          metric: string
          org_id: string
          title: string
        }
        Update: {
          created_at?: string
          due_on?: string | null
          id?: string
          metric?: string
          org_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "os_goals_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "os_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      os_imports: {
        Row: {
          created_at: string
          import_key: string
          org_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          import_key: string
          org_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          import_key?: string
          org_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "os_imports_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "os_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      os_inbox: {
        Row: {
          author_id: string
          body: string
          created_at: string
          id: string
          org_id: string
          processed: boolean
        }
        ComputedFields: never
        Insert: {
          author_id?: string
          body: string
          created_at?: string
          id?: string
          org_id: string
          processed?: boolean
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          id?: string
          org_id?: string
          processed?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "os_inbox_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "os_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      os_invites: {
        Row: {
          created_at: string
          display_name: string
          email: string
          expires_at: string
          id: string
          org_id: string
          pole: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name: string
          email: string
          expires_at?: string
          id?: string
          org_id: string
          pole: string
        }
        Update: {
          created_at?: string
          display_name?: string
          email?: string
          expires_at?: string
          id?: string
          org_id?: string
          pole?: string
        }
        Relationships: [
          {
            foreignKeyName: "os_invites_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "os_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      os_members: {
        Row: {
          created_at: string
          display_name: string
          org_id: string
          pole: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name?: string
          org_id: string
          pole: string
          user_id: string
        }
        Update: {
          created_at?: string
          display_name?: string
          org_id?: string
          pole?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "os_members_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "os_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      os_oauth_clients: {
        Row: {
          client_id: string
          client_name: string
          created_at: string
          redirect_uris: string[]
        }
        ComputedFields: never
        Insert: {
          client_id: string
          client_name: string
          created_at?: string
          redirect_uris: string[]
        }
        Update: {
          client_id?: string
          client_name?: string
          created_at?: string
          redirect_uris?: string[]
        }
        Relationships: []
      }
      os_oauth_codes: {
        Row: {
          agent_name: string
          approved_by: string
          client_id: string
          code_challenge: string
          code_hash: string
          created_at: string
          expires_at: string
          org_id: string
          redirect_uri: string
          resource: string | null
          scopes: string[]
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          agent_name: string
          approved_by: string
          client_id: string
          code_challenge: string
          code_hash: string
          created_at?: string
          expires_at?: string
          org_id: string
          redirect_uri: string
          resource?: string | null
          scopes: string[]
          used_at?: string | null
        }
        Update: {
          agent_name?: string
          approved_by?: string
          client_id?: string
          code_challenge?: string
          code_hash?: string
          created_at?: string
          expires_at?: string
          org_id?: string
          redirect_uri?: string
          resource?: string | null
          scopes?: string[]
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "os_oauth_codes_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "os_oauth_clients"
            referencedColumns: ["client_id"]
          },
          {
            foreignKeyName: "os_oauth_codes_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "os_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      os_orgs: {
        Row: {
          company_id: string | null
          created_at: string
          id: string
          name: string
          owner_id: string
        }
        ComputedFields: never
        Insert: {
          company_id?: string | null
          created_at?: string
          id?: string
          name: string
          owner_id?: string
        }
        Update: {
          company_id?: string | null
          created_at?: string
          id?: string
          name?: string
          owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "os_orgs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "biiz_companies"
            referencedColumns: ["id"]
          },
        ]
      }
      os_plan_changes: {
        Row: {
          actor_id: string
          created_at: string
          entity: string
          entity_id: string
          id: number
          new_data: NonNullable<Json>
          old_data: NonNullable<Json>
          org_id: string
          reason: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          created_at?: string
          entity: string
          entity_id: string
          id?: never
          new_data: NonNullable<Json>
          old_data: NonNullable<Json>
          org_id: string
          reason: string
        }
        Update: {
          actor_id?: string
          created_at?: string
          entity?: string
          entity_id?: string
          id?: never
          new_data?: NonNullable<Json>
          old_data?: NonNullable<Json>
          org_id?: string
          reason?: string
        }
        Relationships: [
          {
            foreignKeyName: "os_plan_changes_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "os_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      os_projects: {
        Row: {
          created_at: string
          due_on: string | null
          goal_id: string | null
          id: string
          org_id: string
          outcome: string
          title: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          due_on?: string | null
          goal_id?: string | null
          id?: string
          org_id: string
          outcome: string
          title: string
        }
        Update: {
          created_at?: string
          due_on?: string | null
          goal_id?: string | null
          id?: string
          org_id?: string
          outcome?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "os_projects_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "os_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "os_projects_org_id_goal_id_fkey"
            columns: ["org_id", "goal_id"]
            isOneToOne: false
            referencedRelation: "os_goals"
            referencedColumns: ["org_id", "id"]
          },
        ]
      }
      os_receipts: {
        Row: {
          amount_cents: number
          created_at: string
          id: string
          org_id: string
          receivable_id: string
          received_on: string
          reference: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          created_at?: string
          id?: string
          org_id: string
          receivable_id: string
          received_on: string
          reference: string
        }
        Update: {
          amount_cents?: number
          created_at?: string
          id?: string
          org_id?: string
          receivable_id?: string
          received_on?: string
          reference?: string
        }
        Relationships: [
          {
            foreignKeyName: "os_receipts_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "os_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "os_receipts_org_id_receivable_id_fkey"
            columns: ["org_id", "receivable_id"]
            isOneToOne: false
            referencedRelation: "os_receivables"
            referencedColumns: ["org_id", "id"]
          },
        ]
      }
      os_receivables: {
        Row: {
          amount_cents: number
          created_at: string
          due_on: string | null
          id: string
          label: string
          org_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          created_at?: string
          due_on?: string | null
          id?: string
          label: string
          org_id: string
        }
        Update: {
          amount_cents?: number
          created_at?: string
          due_on?: string | null
          id?: string
          label?: string
          org_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "os_receivables_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "os_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      os_reports: {
        Row: {
          author_id: string
          body: string
          created_at: string
          day: string
          id: string
          kind: string
          org_id: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author_id?: string
          body: string
          created_at?: string
          day: string
          id?: string
          kind?: string
          org_id: string
          title: string
          updated_at?: string
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          day?: string
          id?: string
          kind?: string
          org_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "os_reports_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "os_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      os_routines: {
        Row: {
          active: boolean
          assignee_id: string
          created_at: string
          effort_minutes: number
          expected: string
          frequency: string
          id: string
          next_due: string
          org_id: string
          pole: string
          priority: string
          title: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          assignee_id: string
          created_at?: string
          effort_minutes?: number
          expected: string
          frequency: string
          id?: string
          next_due: string
          org_id: string
          pole: string
          priority?: string
          title: string
        }
        Update: {
          active?: boolean
          assignee_id?: string
          created_at?: string
          effort_minutes?: number
          expected?: string
          frequency?: string
          id?: string
          next_due?: string
          org_id?: string
          pole?: string
          priority?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "os_routines_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "os_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      os_sops: {
        Row: {
          created_at: string
          id: string
          org_id: string
          pole: string
          steps: string
          title: string
          version: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          org_id: string
          pole: string
          steps: string
          title: string
          version: number
        }
        Update: {
          created_at?: string
          id?: string
          org_id?: string
          pole?: string
          steps?: string
          title?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "os_sops_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "os_orgs"
            referencedColumns: ["id"]
          },
        ]
      }
      os_tasks: {
        Row: {
          assignee_id: string
          blocker: string
          checked_steps: number[]
          created_at: string
          depends_on: string | null
          due_on: string | null
          effort_minutes: number
          evidence: string
          expected: string
          id: string
          org_id: string
          pole: string
          priority: string
          project_id: string | null
          routine_id: string | null
          sop_id: string | null
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assignee_id: string
          blocker?: string
          checked_steps?: number[]
          created_at?: string
          depends_on?: string | null
          due_on?: string | null
          effort_minutes?: number
          evidence?: string
          expected: string
          id?: string
          org_id: string
          pole: string
          priority?: string
          project_id?: string | null
          routine_id?: string | null
          sop_id?: string | null
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          assignee_id?: string
          blocker?: string
          checked_steps?: number[]
          created_at?: string
          depends_on?: string | null
          due_on?: string | null
          effort_minutes?: number
          evidence?: string
          expected?: string
          id?: string
          org_id?: string
          pole?: string
          priority?: string
          project_id?: string | null
          routine_id?: string | null
          sop_id?: string | null
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "os_tasks_dep_same_org"
            columns: ["org_id", "depends_on"]
            isOneToOne: false
            referencedRelation: "os_tasks"
            referencedColumns: ["org_id", "id"]
          },
          {
            foreignKeyName: "os_tasks_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "os_orgs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "os_tasks_org_id_project_id_fkey"
            columns: ["org_id", "project_id"]
            isOneToOne: false
            referencedRelation: "os_projects"
            referencedColumns: ["org_id", "id"]
          },
          {
            foreignKeyName: "os_tasks_org_id_sop_id_fkey"
            columns: ["org_id", "sop_id"]
            isOneToOne: false
            referencedRelation: "os_sops"
            referencedColumns: ["org_id", "id"]
          },
          {
            foreignKeyName: "os_tasks_routine_same_org"
            columns: ["org_id", "routine_id"]
            isOneToOne: false
            referencedRelation: "os_routines"
            referencedColumns: ["org_id", "id"]
          },
        ]
      }
      sales_accounts: {
        Row: {
          amount: number | null
          city: string | null
          created_at: string
          created_by: string
          evidence: string
          external_ref: string | null
          id: string
          last_activity_at: string | null
          name: string
          notes: string | null
          owner_id: string | null
          phone: string | null
          priority: string | null
          review_status: string
          segment: string | null
          source: string | null
          stage: string
          updated_at: string
          website: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          city?: string | null
          created_at?: string
          created_by?: string
          evidence?: string
          external_ref?: string | null
          id?: string
          last_activity_at?: string | null
          name: string
          notes?: string | null
          owner_id?: string | null
          phone?: string | null
          priority?: string | null
          review_status?: string
          segment?: string | null
          source?: string | null
          stage?: string
          updated_at?: string
          website?: string | null
          workspace_id: string
        }
        Update: {
          amount?: number | null
          city?: string | null
          created_at?: string
          created_by?: string
          evidence?: string
          external_ref?: string | null
          id?: string
          last_activity_at?: string | null
          name?: string
          notes?: string | null
          owner_id?: string | null
          phone?: string | null
          priority?: string | null
          review_status?: string
          segment?: string | null
          source?: string | null
          stage?: string
          updated_at?: string
          website?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_accounts_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_activities: {
        Row: {
          account_id: string
          actor_id: string
          created_at: string
          id: string
          kind: string
          note: string | null
          outcome: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          actor_id?: string
          created_at?: string
          id?: string
          kind?: string
          note?: string | null
          outcome: string
          workspace_id: string
        }
        Update: {
          account_id?: string
          actor_id?: string
          created_at?: string
          id?: string
          kind?: string
          note?: string | null
          outcome?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_activities_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "sales_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_activities_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_coach_card_versions: {
        Row: {
          actor_id: string
          card_id: string
          created_at: string
          id: string
          snapshot: NonNullable<Json>
          version: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string
          card_id: string
          created_at?: string
          id?: string
          snapshot: NonNullable<Json>
          version: number
          workspace_id: string
        }
        Update: {
          actor_id?: string
          card_id?: string
          created_at?: string
          id?: string
          snapshot?: NonNullable<Json>
          version?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_coach_card_versions_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "sales_coach_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_coach_card_versions_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_coach_cards: {
        Row: {
          advice: string
          created_at: string
          goal: string | null
          id: string
          listen: string | null
          next_question: string | null
          position: number
          slug: string
          title: string
          updated_at: string
          updated_by: string
          version: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          advice: string
          created_at?: string
          goal?: string | null
          id?: string
          listen?: string | null
          next_question?: string | null
          position?: number
          slug: string
          title: string
          updated_at?: string
          updated_by?: string
          version?: number
          workspace_id: string
        }
        Update: {
          advice?: string
          created_at?: string
          goal?: string | null
          id?: string
          listen?: string | null
          next_question?: string | null
          position?: number
          slug?: string
          title?: string
          updated_at?: string
          updated_by?: string
          version?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_coach_cards_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_coach_notes: {
        Row: {
          created_at: string
          id: string
          note: string
          user_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          note: string
          user_id?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          id?: string
          note?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_coach_notes_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_contacts: {
        Row: {
          account_id: string
          created_at: string
          created_by: string
          email: string | null
          id: string
          is_decision_maker: boolean
          name: string
          phone: string | null
          role: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          created_at?: string
          created_by?: string
          email?: string | null
          id?: string
          is_decision_maker?: boolean
          name: string
          phone?: string | null
          role?: string | null
          workspace_id: string
        }
        Update: {
          account_id?: string
          created_at?: string
          created_by?: string
          email?: string | null
          id?: string
          is_decision_maker?: boolean
          name?: string
          phone?: string | null
          role?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_contacts_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "sales_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_contacts_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_next_actions: {
        Row: {
          account_id: string
          assignee_id: string | null
          created_at: string
          created_by: string
          done_at: string | null
          id: string
          label: string
          next_action_date: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          assignee_id?: string | null
          created_at?: string
          created_by?: string
          done_at?: string | null
          id?: string
          label: string
          next_action_date: string
          workspace_id: string
        }
        Update: {
          account_id?: string
          assignee_id?: string | null
          created_at?: string
          created_by?: string
          done_at?: string | null
          id?: string
          label?: string
          next_action_date?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_next_actions_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "sales_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_next_actions_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_preferences: {
        Row: {
          hide_goals: boolean
          low_stimulation: boolean
          mode: string
          updated_at: string
          user_id: string
          weekly_challenge: number | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          hide_goals?: boolean
          low_stimulation?: boolean
          mode?: string
          updated_at?: string
          user_id?: string
          weekly_challenge?: number | null
          workspace_id: string
        }
        Update: {
          hide_goals?: boolean
          low_stimulation?: boolean
          mode?: string
          updated_at?: string
          user_id?: string
          weekly_challenge?: number | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_preferences_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_stage_history: {
        Row: {
          account_id: string
          actor_id: string
          created_at: string
          from_stage: string | null
          id: string
          to_stage: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          actor_id?: string
          created_at?: string
          from_stage?: string | null
          id?: string
          to_stage: string
          workspace_id: string
        }
        Update: {
          account_id?: string
          actor_id?: string
          created_at?: string
          from_stage?: string | null
          id?: string
          to_stage?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_stage_history_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "sales_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_stage_history_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      shooting_briefs: {
        Row: {
          concept: string
          content_id: string | null
          created_at: string
          created_by: string
          duration_label: string | null
          id: string
          material_editing: string | null
          overlay_text: string | null
          reuse_note: string | null
          shots: NonNullable<Json>
          source_id: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          concept: string
          content_id?: string | null
          created_at?: string
          created_by?: string
          duration_label?: string | null
          id?: string
          material_editing?: string | null
          overlay_text?: string | null
          reuse_note?: string | null
          shots?: NonNullable<Json>
          source_id?: string | null
          workspace_id: string
        }
        Update: {
          concept?: string
          content_id?: string | null
          created_at?: string
          created_by?: string
          duration_label?: string | null
          id?: string
          material_editing?: string | null
          overlay_text?: string | null
          reuse_note?: string | null
          shots?: NonNullable<Json>
          source_id?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shooting_briefs_content_id_fkey"
            columns: ["content_id"]
            isOneToOne: false
            referencedRelation: "contents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shooting_briefs_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      story_cycle: {
        Row: {
          copy_material: string | null
          created_at: string
          created_by: string
          id: string
          notes: string | null
          position: number
          sequence: NonNullable<Json>
          story_count: number | null
          weekday: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          copy_material?: string | null
          created_at?: string
          created_by?: string
          id?: string
          notes?: string | null
          position?: number
          sequence?: NonNullable<Json>
          story_count?: number | null
          weekday: string
          workspace_id: string
        }
        Update: {
          copy_material?: string | null
          created_at?: string
          created_by?: string
          id?: string
          notes?: string | null
          position?: number
          sequence?: NonNullable<Json>
          story_count?: number | null
          weekday?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "story_cycle_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      story_templates: {
        Row: {
          created_at: string
          created_by: string
          example_text: string | null
          family: string
          id: string
          measurement: string | null
          objective: string | null
          position: number
          real_material: string | null
          reuse_rule: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          example_text?: string | null
          family: string
          id?: string
          measurement?: string | null
          objective?: string | null
          position?: number
          real_material?: string | null
          reuse_rule?: string | null
          workspace_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          example_text?: string | null
          family?: string
          id?: string
          measurement?: string | null
          objective?: string | null
          position?: number
          real_material?: string | null
          reuse_rule?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "story_templates_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      tasks: {
        Row: {
          assignee_id: string | null
          content_id: string | null
          created_at: string
          created_by: string
          description: string | null
          due_date: string | null
          id: string
          location: string | null
          status: string
          title: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          assignee_id?: string | null
          content_id?: string | null
          created_at?: string
          created_by?: string
          description?: string | null
          due_date?: string | null
          id?: string
          location?: string | null
          status?: string
          title: string
          workspace_id: string
        }
        Update: {
          assignee_id?: string | null
          content_id?: string | null
          created_at?: string
          created_by?: string
          description?: string | null
          due_date?: string | null
          id?: string
          location?: string | null
          status?: string
          title?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_content_id_fkey"
            columns: ["content_id"]
            isOneToOne: false
            referencedRelation: "contents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_invites: {
        Row: {
          created_at: string
          email: string
          id: string
          invited_by: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          invited_by?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          invited_by?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_invites_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_members: {
        Row: {
          created_at: string
          role: string
          user_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          role?: string
          user_id: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          role?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_members_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspaces: {
        Row: {
          app: string
          cadence: NonNullable<Json>
          company_id: string | null
          created_at: string
          created_by: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          app?: string
          cadence?: NonNullable<Json>
          company_id?: string | null
          created_at?: string
          created_by?: string
          id?: string
          name: string
        }
        Update: {
          app?: string
          cadence?: NonNullable<Json>
          company_id?: string | null
          created_at?: string
          created_by?: string
          id?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspaces_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "biiz_companies"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      agent_api: {
        Args: {
          p_action: string
          p_args?: Json
          p_request_id?: string
          p_token: string
        }
        Returns: Json
      }
      bi_record_ingest: {
        Args: {
          _accepted: number
          _duplicates: number
          _error?: string
          _rejected: number
          _source: string
        }
        Returns: undefined
      }
      biiz_create_company: {
        Args: { _name: string; _spaces: string[] }
        Returns: string
      }
      biiz_link_space: {
        Args: { _company: string; _kind: string; _space: string }
        Returns: undefined
      }
      can_delete: { Args: { _ws: string }; Returns: boolean }
      can_write: { Args: { _ws: string }; Returns: boolean }
      claim_invites: { Args: Record<PropertyKey, never>; Returns: undefined }
      invite_member: { Args: { _email: string; _ws: string }; Returns: string }
      is_member: { Args: { _user: string; _ws: string }; Returns: boolean }
      list_members: {
        Args: { _ws: string }
        Returns: {
          email: string
          joined_at: string
          user_id: string
        }[]
      }
      maximus_consume: {
        Args: { p_kind: string; p_max: number }
        Returns: number
      }
      member_role: { Args: { _user: string; _ws: string }; Returns: string }
      oauth_approve: {
        Args: {
          _agent_name: string
          _client_id: string
          _code_challenge: string
          _org: string
          _redirect_uri: string
          _resource?: string
          _scopes: string[]
        }
        Returns: string
      }
      oauth_client: { Args: { _client_id: string }; Returns: Json }
      oauth_register: {
        Args: { _client_name: string; _redirect_uris: string[] }
        Returns: Json
      }
      oauth_token: {
        Args: {
          _client_id: string
          _code: string
          _code_verifier: string
          _redirect_uri: string
        }
        Returns: Json
      }
      os_agent_create: {
        Args: {
          _expires_at?: string
          _name: string
          _org: string
          _scopes: string[]
        }
        Returns: Json
      }
      os_agent_revoke: { Args: { _agent: string }; Returns: undefined }
      os_agent_rotate: { Args: { _agent: string }; Returns: Json }
      os_agent_set_scopes: {
        Args: { _agent: string; _scopes: string[] }
        Returns: undefined
      }
      os_claim_invites: { Args: Record<PropertyKey, never>; Returns: number }
      os_dependency_readiness: {
        Args: { _org: string }
        Returns: {
          ready: boolean
          task_id: string
        }[]
      }
      os_import_plan: { Args: { _plan: Json }; Returns: string }
      os_materialize_routines: { Args: { _org: string }; Returns: number }
      os_replan_goal: {
        Args: {
          _due: string
          _goal: string
          _metric: string
          _org: string
          _reason: string
          _title: string
        }
        Returns: undefined
      }
      os_replan_task: {
        Args: {
          _assignee: string
          _due: string
          _expected: string
          _org: string
          _priority: string
          _reason: string
          _task: string
          _title: string
        }
        Returns: undefined
      }
      remove_member: {
        Args: { _user: string; _ws: string }
        Returns: undefined
      }
      sales_log_call: {
        Args: {
          _account: string
          _next_date: string
          _next_label: string
          _note: string
          _outcome: string
        }
        Returns: string
      }
      set_member_role: {
        Args: { _role: string; _user: string; _ws: string }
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
