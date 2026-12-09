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
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      ai_usage_buckets: {
        Row: {
          bucket_start: string
          feature: string
          request_count: number
          user_id: string
        }
        Insert: {
          bucket_start: string
          feature: string
          request_count?: number
          user_id: string
        }
        Update: {
          bucket_start?: string
          feature?: string
          request_count?: number
          user_id?: string
        }
        Relationships: []
      }
      app_config: {
        Row: {
          created_at: string | null
          key: string
          value: string
        }
        Insert: {
          created_at?: string | null
          key: string
          value: string
        }
        Update: {
          created_at?: string | null
          key?: string
          value?: string
        }
        Relationships: []
      }
      car_checks: {
        Row: {
          check_date: string
          check_type: string
          cost: number | null
          created_at: string
          description: string | null
          id: string
          is_completed: boolean
          next_due_date: string | null
          notify_at: string | null
          odometer_reading: number | null
          updated_at: string
          user_id: string
        }
        Insert: {
          check_date?: string
          check_type: string
          cost?: number | null
          created_at?: string
          description?: string | null
          id?: string
          is_completed?: boolean
          next_due_date?: string | null
          notify_at?: string | null
          odometer_reading?: number | null
          updated_at?: string
          user_id: string
        }
        Update: {
          check_date?: string
          check_type?: string
          cost?: number | null
          created_at?: string
          description?: string | null
          id?: string
          is_completed?: boolean
          next_due_date?: string | null
          notify_at?: string | null
          odometer_reading?: number | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      car_documents: {
        Row: {
          created_at: string
          document_name: string
          expiry_date: string
          id: string
          notify_at: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          document_name: string
          expiry_date: string
          id?: string
          notify_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          document_name?: string
          expiry_date?: string
          id?: string
          notify_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      chat_messages: {
        Row: {
          content: string
          created_at: string
          id: string
          role: string
          user_id: string
        }
        Insert: {
          content: string
          created_at?: string
          id?: string
          role?: string
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          role?: string
          user_id?: string
        }
        Relationships: []
      }
      debt_payments: {
        Row: {
          amount: number
          created_at: string
          debt_id: string
          id: string
          note: string | null
          payment_date: string
          user_id: string
        }
        Insert: {
          amount: number
          created_at?: string
          debt_id: string
          id?: string
          note?: string | null
          payment_date?: string
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          debt_id?: string
          id?: string
          note?: string | null
          payment_date?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "debt_payments_debt_id_fkey"
            columns: ["debt_id"]
            isOneToOne: false
            referencedRelation: "debts"
            referencedColumns: ["id"]
          },
        ]
      }
      debts: {
        Row: {
          created_at: string
          emi_amount: number | null
          id: string
          interest_rate: number
          is_active: boolean
          name: string
          notify_at: string | null
          principal: number
          start_date: string
          tenure_months: number
          total_paid: number
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          emi_amount?: number | null
          id?: string
          interest_rate?: number
          is_active?: boolean
          name: string
          notify_at?: string | null
          principal: number
          start_date?: string
          tenure_months?: number
          total_paid?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          emi_amount?: number | null
          id?: string
          interest_rate?: number
          is_active?: boolean
          name?: string
          notify_at?: string | null
          principal?: number
          start_date?: string
          tenure_months?: number
          total_paid?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      emergency_contacts: {
        Row: {
          created_at: string
          id: string
          is_primary: boolean
          name: string
          phone: string
          relationship: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_primary?: boolean
          name: string
          phone: string
          relationship?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_primary?: boolean
          name?: string
          phone?: string
          relationship?: string | null
          user_id?: string
        }
        Relationships: []
      }
      goals: {
        Row: {
          created_at: string
          deadline: string | null
          id: string
          is_completed: boolean
          notify_at: string | null
          saved_amount: number
          target_amount: number
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          deadline?: string | null
          id?: string
          is_completed?: boolean
          notify_at?: string | null
          saved_amount?: number
          target_amount: number
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          deadline?: string | null
          id?: string
          is_completed?: boolean
          notify_at?: string | null
          saved_amount?: number
          target_amount?: number
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      budgets: {
        Row: {
          category: string
          created_at: string
          id: string
          month: string
          monthly_limit: number
          updated_at: string
          user_id: string
        }
        Insert: {
          category: string
          created_at?: string
          id?: string
          month: string
          monthly_limit: number
          updated_at?: string
          user_id: string
        }
        Update: {
          category?: string
          created_at?: string
          id?: string
          month?: string
          monthly_limit?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      health_logs: {
        Row: {
          breaks_taken: number | null
          created_at: string
          id: string
          log_date: string
          notes: string | null
          sleep_hours: number | null
          steps: number | null
          updated_at: string
          user_id: string
          water_glasses: number | null
        }
        Insert: {
          breaks_taken?: number | null
          created_at?: string
          id?: string
          log_date?: string
          notes?: string | null
          sleep_hours?: number | null
          steps?: number | null
          updated_at?: string
          user_id: string
          water_glasses?: number | null
        }
        Update: {
          breaks_taken?: number | null
          created_at?: string
          id?: string
          log_date?: string
          notes?: string | null
          sleep_hours?: number | null
          steps?: number | null
          updated_at?: string
          user_id?: string
          water_glasses?: number | null
        }
        Relationships: []
      }
      marketplace_categories: {
        Row: {
          created_at: string
          icon: string
          id: string
          is_active: boolean
          name: string
          sort_order: number
        }
        Insert: {
          created_at?: string
          icon?: string
          id?: string
          is_active?: boolean
          name: string
          sort_order?: number
        }
        Update: {
          created_at?: string
          icon?: string
          id?: string
          is_active?: boolean
          name?: string
          sort_order?: number
        }
        Relationships: []
      }
      marketplace_posts: {
        Row: {
          category_id: string
          contact_link: string | null
          contact_phone: string | null
          created_at: string
          created_by: string
          description: string | null
          id: string
          is_active: boolean
          media_url: string | null
          post_type: string
          title: string
          updated_at: string
        }
        Insert: {
          category_id: string
          contact_link?: string | null
          contact_phone?: string | null
          created_at?: string
          created_by: string
          description?: string | null
          id?: string
          is_active?: boolean
          media_url?: string | null
          post_type?: string
          title: string
          updated_at?: string
        }
        Update: {
          category_id?: string
          contact_link?: string | null
          contact_phone?: string | null
          created_at?: string
          created_by?: string
          description?: string | null
          id?: string
          is_active?: boolean
          media_url?: string | null
          post_type?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "marketplace_posts_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "marketplace_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      announcements: {
        Row: {
          audience: string
          created_at: string
          expires_at: string | null
          id: string
          is_active: boolean
          message: string
          title: string
          type: string
          updated_at: string
        }
        Insert: {
          audience: string
          created_at?: string
          expires_at?: string | null
          id?: string
          is_active: boolean
          message: string
          title: string
          type: string
          updated_at?: string
        }
        Update: {
          audience?: string
          created_at?: string
          expires_at?: string | null
          id?: string
          is_active?: boolean
          message?: string
          title?: string
          type?: string
          updated_at?: string
        }
        Relationships: []
      }
      insurance_leads: {
        Row: {
          city: string
          commission_amount: number | null
          commission_note: string | null
          consent: boolean
          created_at: string
          id: string
          name: string
          phone: string
          policy_expiry: string | null
          status: string
          updated_at: string
          user_id: string
          vehicle_model: string
          vehicle_number: string | null
          vehicle_year: string | null
        }
        Insert: {
          city: string
          commission_amount?: number | null
          commission_note?: string | null
          consent: boolean
          created_at?: string
          id?: string
          name: string
          phone: string
          policy_expiry?: string | null
          status: string
          updated_at?: string
          user_id: string
          vehicle_model: string
          vehicle_number?: string | null
          vehicle_year?: string | null
        }
        Update: {
          city?: string
          commission_amount?: number | null
          commission_note?: string | null
          consent?: boolean
          created_at?: string
          id?: string
          name?: string
          phone?: string
          policy_expiry?: string | null
          status?: string
          updated_at?: string
          user_id?: string
          vehicle_model?: string
          vehicle_number?: string | null
          vehicle_year?: string | null
        }
        Relationships: []
      }
      sos_requests: {
        Row: {
          approxLat: number | null
          approxLng: number | null
          areaText: string | null
          category: string
          chargesAgreed: number | null
          created_at: string
          description: string | null
          driverId: string
          geohash: string | null
          id: string
          mechanicId: string | null
          mechanicName: string | null
          mechanicPhone: string | null
          rating: number | null
          status: string
          updated_at: string
        }
        Insert: {
          approxLat?: number | null
          approxLng?: number | null
          areaText?: string | null
          category: string
          chargesAgreed?: number | null
          created_at?: string
          description?: string | null
          driverId: string
          geohash?: string | null
          id?: string
          mechanicId?: string | null
          mechanicName?: string | null
          mechanicPhone?: string | null
          rating?: number | null
          status?: string
          updated_at?: string
        }
        Update: {
          approxLat?: number | null
          approxLng?: number | null
          areaText?: string | null
          category?: string
          chargesAgreed?: number | null
          created_at?: string
          description?: string | null
          driverId?: string
          geohash?: string | null
          id?: string
          mechanicId?: string | null
          mechanicName?: string | null
          mechanicPhone?: string | null
          rating?: number | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      sos_request_details: {
        Row: {
          created_at: string
          driverId: string
          driverPhone: string
          exactLat: number | null
          exactLng: number | null
          id: string
          mechanicId: string | null
          requestId: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          driverId: string
          driverPhone: string
          exactLat?: number | null
          exactLng?: number | null
          id?: string
          mechanicId?: string | null
          requestId: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          driverId?: string
          driverPhone?: string
          exactLat?: number | null
          exactLng?: number | null
          id?: string
          mechanicId?: string | null
          requestId?: string
          updated_at?: string
        }
        Relationships: []
      }
      mechanics: {
        Row: {
          categories: string[]
          charges: string | null
          created_at: string
          id: string
          isOnline: boolean
          isVerified: boolean
          name: string
          phone: string
          rating: number | null
          shopName: string
          totalJobs: number
          updated_at: string
          workingHours: string | null
        }
        Insert: {
          categories: string[]
          charges?: string | null
          created_at?: string
          id?: string
          isOnline?: boolean
          isVerified?: boolean
          name: string
          phone: string
          rating?: number | null
          shopName: string
          totalJobs?: number
          updated_at?: string
          workingHours?: string | null
        }
        Update: {
          categories?: string[]
          charges?: string | null
          created_at?: string
          id?: string
          isOnline?: boolean
          isVerified?: boolean
          name?: string
          phone?: string
          rating?: number | null
          shopName?: string
          totalJobs?: number
          updated_at?: string
          workingHours?: string | null
        }
        Relationships: []
      }
      habits: {
        Row: {
          active: boolean
          created_at: string
          id: string
          name: string
          sort_order: number
          updated_at: string
          user_id: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          name: string
          sort_order?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          name?: string
          sort_order?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      habit_logs: {
        Row: {
          created_at: string
          date: string
          done: boolean
          habit_id: string
          id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          date: string
          done?: boolean
          habit_id: string
          id?: string
          user_id: string
        }
        Update: {
          created_at?: string
          date?: string
          done?: boolean
          habit_id?: string
          id?: string
          user_id?: string
        }
        Relationships: []
      }
      routine_settings: {
        Row: {
          created_at: string
          enabled: boolean | null
          id: string
          key: string
          kind: string
          max_amount: number | null
          message: string | null
          min_amount: number | null
          time: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          enabled?: boolean | null
          id?: string
          key: string
          kind: string
          max_amount?: number | null
          message?: string | null
          min_amount?: number | null
          time?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          enabled?: boolean | null
          id?: string
          key?: string
          kind?: string
          max_amount?: number | null
          message?: string | null
          min_amount?: number | null
          time?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      notes: {
        Row: {
          audio_url: string | null
          content: string
          created_at: string
          id: string
          is_voice_note: boolean
          tags: string[] | null
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          audio_url?: string | null
          content?: string
          created_at?: string
          id?: string
          is_voice_note?: boolean
          tags?: string[] | null
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          audio_url?: string | null
          content?: string
          created_at?: string
          id?: string
          is_voice_note?: boolean
          tags?: string[] | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      platform_affiliations: {
        Row: {
          created_at: string
          driver_id: string | null
          id: string
          is_active: boolean | null
          platform_name: string
          user_id: string
        }
        Insert: {
          created_at?: string
          driver_id?: string | null
          id?: string
          is_active?: boolean | null
          platform_name: string
          user_id: string
        }
        Update: {
          created_at?: string
          driver_id?: string | null
          id?: string
          is_active?: boolean | null
          platform_name?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          full_name: string | null
          id: string
          license_number: string | null
          phone: string | null
          preferred_language: string | null; earnings_nudge_enabled: boolean | null;
          updated_at: string
          user_id: string
          vehicle_number: string | null
          vehicle_type: string | null
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          full_name?: string | null
          id?: string
          license_number?: string | null
          phone?: string | null
          preferred_language?: string | null; earnings_nudge_enabled?: boolean | null
          updated_at?: string
          user_id: string
          vehicle_number?: string | null
          vehicle_type?: string | null
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          full_name?: string | null
          id?: string
          license_number?: string | null
          phone?: string | null
          preferred_language?: string | null; earnings_nudge_enabled?: boolean | null
          updated_at?: string
          user_id?: string
          vehicle_number?: string | null
          vehicle_type?: string | null
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string | null
          endpoint: string
          id: string
          p256dh: string
          user_id: string
        }
        Insert: {
          auth: string
          created_at?: string | null
          endpoint: string
          id?: string
          p256dh: string
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string | null
          endpoint?: string
          id?: string
          p256dh?: string
          user_id?: string
        }
        Relationships: []
      }
      recurring_expense_payments: {
        Row: {
          amount: number
          created_at: string
          expense_id: string
          id: string
          note: string | null
          payment_date: string
          user_id: string
        }
        Insert: {
          amount: number
          created_at?: string
          expense_id: string
          id?: string
          note?: string | null
          payment_date?: string
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          expense_id?: string
          id?: string
          note?: string | null
          payment_date?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recurring_expense_payments_expense_id_fkey"
            columns: ["expense_id"]
            isOneToOne: false
            referencedRelation: "recurring_expenses"
            referencedColumns: ["id"]
          },
        ]
      }
      recurring_expenses: {
        Row: {
          amount: number
          category: string
          created_at: string
          due_day: number
          id: string
          is_active: boolean
          last_paid_date: string | null
          name: string
          note: string | null
          notify_at: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          amount: number
          category?: string
          created_at?: string
          due_day?: number
          id?: string
          is_active?: boolean
          last_paid_date?: string | null
          name: string
          note?: string | null
          notify_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          amount?: number
          category?: string
          created_at?: string
          due_day?: number
          id?: string
          is_active?: boolean
          last_paid_date?: string | null
          name?: string
          note?: string | null
          notify_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      recurring_set_asides: {
        Row: {
          amount: number
          created_at: string
          cycle: string
          id: string
          source_id: string
          source_type: string
          updated_at: string
          user_id: string
        }
        Insert: {
          amount: number
          created_at?: string
          cycle: string
          id?: string
          source_id: string
          source_type: string
          updated_at?: string
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          cycle?: string
          id?: string
          source_id?: string
          source_type?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      reminders: {
        Row: {
          category: string
          created_at: string
          description: string | null
          id: string
          is_completed: boolean
          notify_at: string | null
          reminder_date: string
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          category?: string
          created_at?: string
          description?: string | null
          id?: string
          is_completed?: boolean
          notify_at?: string | null
          reminder_date: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          category?: string
          created_at?: string
          description?: string | null
          id?: string
          is_completed?: boolean
          notify_at?: string | null
          reminder_date?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      sent_notifications: {
        Row: {
          id: string
          notify_at: string
          sent_at: string | null
          source_id: string
          source_table: string
          user_id: string
        }
        Insert: {
          id?: string
          notify_at: string
          sent_at?: string | null
          source_id: string
          source_table: string
          user_id: string
        }
        Update: {
          id?: string
          notify_at?: string
          sent_at?: string | null
          source_id?: string
          source_table?: string
          user_id?: string
        }
        Relationships: []
      }
      subscription_plans: {
        Row: {
          billing_interval: string
          created_at: string
          description: string
          features: string[]
          id: string
          is_active: boolean
          name: string
          price_inr: number
          sort_order: number
          updated_at: string
        }
        Insert: {
          billing_interval?: string
          created_at?: string
          description?: string
          features?: string[]
          id?: string
          is_active?: boolean
          name: string
          price_inr?: number
          sort_order?: number
          updated_at?: string
        }
        Update: {
          billing_interval?: string
          created_at?: string
          description?: string
          features?: string[]
          id?: string
          is_active?: boolean
          name?: string
          price_inr?: number
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      users: {
        Row: {
          avatar_url: string | null
          created_at: string
          email: string | null
          full_name: string | null
          id: string
          is_blocked: boolean
          license_number: string | null
          phone: string | null
          preferred_language: string | null
          subscription_plan_id: string | null
          updated_at: string
          user_id: string
          vehicle_number: string | null
          vehicle_type: string | null
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          email?: string | null
          full_name?: string | null
          id?: string
          is_blocked?: boolean
          license_number?: string | null
          phone?: string | null
          preferred_language?: string | null; earnings_nudge_enabled?: boolean | null
          subscription_plan_id?: string | null
          updated_at?: string
          user_id?: string
          vehicle_number?: string | null
          vehicle_type?: string | null
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          email?: string | null
          full_name?: string | null
          id?: string
          is_blocked?: boolean
          license_number?: string | null
          phone?: string | null
          preferred_language?: string | null; earnings_nudge_enabled?: boolean | null
          subscription_plan_id?: string | null
          updated_at?: string
          user_id?: string
          vehicle_number?: string | null
          vehicle_type?: string | null
        }
        Relationships: []
      }
      offers: {
        Row: {
          created_at: string
          description: string
          discount_percent: number
          id: string
          is_active: boolean
          plan_id: string | null
          sort_order: number
          title: string
          updated_at: string
          valid_until: string | null
        }
        Insert: {
          created_at?: string
          description?: string
          discount_percent?: number
          id?: string
          is_active?: boolean
          plan_id?: string | null
          sort_order?: number
          title: string
          updated_at?: string
          valid_until?: string | null
        }
        Update: {
          created_at?: string
          description?: string
          discount_percent?: number
          id?: string
          is_active?: boolean
          plan_id?: string | null
          sort_order?: number
          title?: string
          updated_at?: string
          valid_until?: string | null
        }
        Relationships: []
      }
      config: {
        Row: {
          id: string
          mechanic_strike_limit: number
          enabled?: boolean
        }
        Insert: {
          id?: string
          mechanic_strike_limit?: number
          enabled?: boolean
        }
        Update: {
          id?: string
          mechanic_strike_limit?: number
          enabled?: boolean
        }
        Relationships: []
      }
      transactions: {
        Row: {
          amount: number
          category: string
          created_at: string
          description: string | null
          id: string
          platform: string | null
          transaction_date: string
          type: string
          updated_at: string
          user_id: string
        }
        Insert: {
          amount: number
          category: string
          created_at?: string
          description?: string | null
          id?: string
          platform?: string | null
          transaction_date?: string
          type: string
          updated_at?: string
          user_id: string
        }
        Update: {
          amount?: number
          category?: string
          created_at?: string
          description?: string | null
          id?: string
          platform?: string | null
          transaction_date?: string
          type?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      roles: {
        Row: {
          id: string
          roles: string[]
        }
        Insert: {
          id: string
          roles: string[]
        }
        Update: {
          id?: string
          roles?: string[]
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      consume_ai_quota: {
        Args: { p_feature: string; p_limit: number; p_user_id: string }
        Returns: boolean
      }
      delete_user_data: { Args: { p_user_id: string }; Returns: undefined }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "driver" | "admin"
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
      app_role: ["driver", "admin"],
    },
  },
} as const
