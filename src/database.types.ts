export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          email: string;
          role: "admin" | "user";
          response_access: "all" | "own";
          created_at: string;
        };
        Insert: {
          id: string;
          email: string;
          role?: "admin" | "user";
          response_access?: "all" | "own";
          created_at?: string;
        };
        Update: {
          id?: string;
          email?: string;
          role?: "admin" | "user";
          response_access?: "all" | "own";
          created_at?: string;
        };
        Relationships: [];
      };
      forms: {
        Row: {
          id: string;
          owner_id: string;
          title: string;
          description: string;
          response_access: "all" | "own";
          fields: Json;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          owner_id?: string;
          title: string;
          description?: string;
          response_access?: "all" | "own";
          fields?: Json;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          title?: string;
          description?: string;
          response_access?: "all" | "own";
          fields?: Json;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      choice_lists: {
        Row: {
          id: string;
          owner_id: string;
          name: string;
          options: string[];
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          owner_id?: string;
          name: string;
          options: string[];
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          name?: string;
          options?: string[];
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      submissions: {
        Row: {
          id: string;
          form_id: string;
          submitted_by: string;
          data: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          form_id: string;
          submitted_by?: string;
          data: Json;
          created_at?: string;
        };
        Update: {
          id?: string;
          form_id?: string;
          submitted_by?: string;
          data?: Json;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "submissions_form_id_fkey";
            columns: ["form_id"];
            isOneToOne: false;
            referencedRelation: "forms";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: Record<string, never>;
    Functions: {
      is_admin: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
