// Types mirroring supabase/schema.sql (same shape as `supabase gen types typescript`).
// Regenerate with: npx supabase gen types typescript --project-id <ref> > src/lib/database.types.ts

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type UserRole = 'super_admin' | 'admin' | 'dev';
export type UserStatus = 'invited' | 'active' | 'deactivated';
export type TaskStatus = 'todo' | 'in_progress' | 'blocked' | 'in_review' | 'changes_requested' | 'approved';
export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';
export type TaskUpdateType = 'comment' | 'progress_log' | 'submission' | 'revision_request' | 'approval' | 'status_change';
export type BadgeCriteria = 'approved_count' | 'first_try_streak' | 'early_delivery';

type ProfileRow = {
  id: string;
  email: string;
  full_name: string;
  avatar_url: string | null;
  role: UserRole;
  job_title: string | null;
  status: UserStatus;
  approved_tasks_count: number;
  first_try_streak: number;
  invited_by: string | null;
  invited_at: string;
  email_notifications: boolean;
  created_at: string;
};

type TaskRow = {
  id: string;
  task_key: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  category: string;
  tags: string[];
  attachments: Json;
  assigned_to: string | null;
  created_by: string | null;
  due_date: string | null;
  revision_count: number;
  completed_at: string | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
};

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: ProfileRow;
        Insert: {
          id: string;
          email: string;
          full_name?: string;
          avatar_url?: string | null;
          role?: UserRole;
          job_title?: string | null;
          status?: UserStatus;
          approved_tasks_count?: number;
          first_try_streak?: number;
          invited_by?: string | null;
          invited_at?: string;
          email_notifications?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          email?: string;
          full_name?: string;
          avatar_url?: string | null;
          role?: UserRole;
          job_title?: string | null;
          status?: UserStatus;
          approved_tasks_count?: number;
          first_try_streak?: number;
          invited_by?: string | null;
          invited_at?: string;
          email_notifications?: boolean;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'profiles_invited_by_fkey';
            columns: ['invited_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      tasks: {
        Row: TaskRow;
        Insert: {
          id?: string;
          task_key?: string;
          title: string;
          description?: string;
          status?: TaskStatus;
          priority?: TaskPriority;
          category?: string;
          tags?: string[];
          attachments?: Json;
          assigned_to?: string | null;
          created_by?: string | null;
          due_date?: string | null;
          revision_count?: number;
          completed_at?: string | null;
          approved_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          task_key?: string;
          title?: string;
          description?: string;
          status?: TaskStatus;
          priority?: TaskPriority;
          category?: string;
          tags?: string[];
          attachments?: Json;
          assigned_to?: string | null;
          created_by?: string | null;
          due_date?: string | null;
          revision_count?: number;
          completed_at?: string | null;
          approved_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'tasks_assigned_to_fkey';
            columns: ['assigned_to'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'tasks_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      task_updates: {
        Row: {
          id: string;
          task_id: string;
          author_id: string | null;
          update_type: TaskUpdateType;
          content: string;
          attachments: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          task_id: string;
          author_id?: string | null;
          update_type?: TaskUpdateType;
          content?: string;
          attachments?: Json;
          created_at?: string;
        };
        Update: {
          id?: string;
          task_id?: string;
          author_id?: string | null;
          update_type?: TaskUpdateType;
          content?: string;
          attachments?: Json;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'task_updates_task_id_fkey';
            columns: ['task_id'];
            isOneToOne: false;
            referencedRelation: 'tasks';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'task_updates_author_id_fkey';
            columns: ['author_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      badges: {
        Row: {
          id: string;
          slug: string;
          name: string;
          description: string;
          icon: string;
          criteria: BadgeCriteria;
          threshold: number;
          sort_order: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          slug: string;
          name: string;
          description: string;
          icon: string;
          criteria: BadgeCriteria;
          threshold: number;
          sort_order?: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          slug?: string;
          name?: string;
          description?: string;
          icon?: string;
          criteria?: BadgeCriteria;
          threshold?: number;
          sort_order?: number;
          created_at?: string;
        };
        Relationships: [];
      };
      user_badges: {
        Row: {
          id: string;
          user_id: string;
          badge_id: string;
          task_id: string | null;
          awarded_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          badge_id: string;
          task_id?: string | null;
          awarded_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          badge_id?: string;
          task_id?: string | null;
          awarded_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'user_badges_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'user_badges_badge_id_fkey';
            columns: ['badge_id'];
            isOneToOne: false;
            referencedRelation: 'badges';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'user_badges_task_id_fkey';
            columns: ['task_id'];
            isOneToOne: false;
            referencedRelation: 'tasks';
            referencedColumns: ['id'];
          },
        ];
      };
      task_checklist_items: {
        Row: {
          id: string;
          task_id: string;
          title: string;
          is_done: boolean;
          position: number;
          created_by: string | null;
          done_by: string | null;
          done_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          task_id: string;
          title: string;
          is_done?: boolean;
          position?: number;
          created_by?: string | null;
          done_by?: string | null;
          done_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          task_id?: string;
          title?: string;
          is_done?: boolean;
          position?: number;
          created_by?: string | null;
          done_by?: string | null;
          done_at?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'task_checklist_items_task_id_fkey';
            columns: ['task_id'];
            isOneToOne: false;
            referencedRelation: 'tasks';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'task_checklist_items_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'task_checklist_items_done_by_fkey';
            columns: ['done_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      notifications: {
        Row: {
          id: string;
          recipient_id: string;
          actor_id: string | null;
          task_id: string | null;
          type: string;
          message: string;
          is_read: boolean;
          created_at: string;
          emailed_at: string | null;
        };
        Insert: {
          id?: string;
          recipient_id: string;
          actor_id?: string | null;
          task_id?: string | null;
          type: string;
          message: string;
          is_read?: boolean;
          created_at?: string;
          emailed_at?: string | null;
        };
        Update: {
          id?: string;
          recipient_id?: string;
          actor_id?: string | null;
          task_id?: string | null;
          type?: string;
          message?: string;
          is_read?: boolean;
          created_at?: string;
          emailed_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'notifications_recipient_id_fkey';
            columns: ['recipient_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'notifications_actor_id_fkey';
            columns: ['actor_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'notifications_task_id_fkey';
            columns: ['task_id'];
            isOneToOne: false;
            referencedRelation: 'tasks';
            referencedColumns: ['id'];
          },
        ];
      };
      audit_log: {
        Row: {
          id: number;
          actor_id: string | null;
          event: string;
          task_id: string | null;
          target_user_id: string | null;
          details: Json;
          created_at: string;
        };
        Insert: {
          id?: never;
          actor_id?: string | null;
          event: string;
          task_id?: string | null;
          target_user_id?: string | null;
          details?: Json;
          created_at?: string;
        };
        Update: {
          id?: never;
          actor_id?: string | null;
          event?: string;
          task_id?: string | null;
          target_user_id?: string | null;
          details?: Json;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'audit_log_actor_id_fkey';
            columns: ['actor_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'audit_log_task_id_fkey';
            columns: ['task_id'];
            isOneToOne: false;
            referencedRelation: 'tasks';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'audit_log_target_user_id_fkey';
            columns: ['target_user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      claim_email_notifications: {
        Args: { p_types: string[]; p_limit?: number };
        Returns: Database['public']['Tables']['notifications']['Row'][];
      };
      get_my_role: { Args: Record<PropertyKey, never>; Returns: UserRole };
      is_staff: { Args: Record<PropertyKey, never>; Returns: boolean };
      activate_my_profile: { Args: Record<PropertyKey, never>; Returns: ProfileRow };
      dev_set_task_status: {
        Args: { p_task_id: string; p_status: TaskStatus; p_note?: string | null };
        Returns: TaskRow;
      };
      submit_task_for_review: {
        Args: { p_task_id: string; p_content: string; p_attachments?: Json };
        Returns: TaskRow;
      };
      review_task: {
        Args: {
          p_task_id: string;
          p_decision: string;
          p_note?: string | null;
          p_due_date?: string | null;
          p_reassign_to?: string | null;
        };
        Returns: TaskRow;
      };
    };
    Enums: {
      user_role: UserRole;
      user_status: UserStatus;
      task_status: TaskStatus;
      task_priority: TaskPriority;
      task_update_type: TaskUpdateType;
      badge_criteria: BadgeCriteria;
    };
    CompositeTypes: { [_ in never]: never };
  };
};

export type Tables<T extends keyof Database['public']['Tables']> = Database['public']['Tables'][T]['Row'];
