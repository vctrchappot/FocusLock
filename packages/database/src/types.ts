
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "classes": {
                  Row: {
                    "id": string,"name": string,"org_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"name": string,"org_id": string
                  }
                  Update: {
                    "id"?: string,"name"?: string,"org_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "classes_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"memberships": {
                  Row: {
                    "created_at": string,"org_id": string,"role": Database["public"]['Enums']["org_role"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"org_id": string,"role": Database["public"]['Enums']["org_role"],"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"org_id"?: string,"role"?: Database["public"]['Enums']["org_role"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "memberships_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"organizations": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"name": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"display_name": string,"email": string,"id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"display_name"?: string,"email"?: string,"id": string
                  }
                  Update: {
                    "created_at"?: string,"display_name"?: string,"email"?: string,"id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"session_code_clients": {
                  Row: {
                    "client_id": string,"code_id": string,"first_seen_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"code_id": string,"first_seen_at"?: string
                  }
                  Update: {
                    "client_id"?: string,"code_id"?: string,"first_seen_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "session_code_clients_code_id_fkey"
      columns: ["code_id"]
isOneToOne: false
      referencedRelation: "session_codes"
      referencedColumns: ["id"]
    }
                  ]
                },"session_codes": {
                  Row: {
                    "class_id": string | null,"code": string,"created_at": string,"created_by": string | null,"expires_at": string,"id": string,"label": string | null,"max_clients": number | null,"org_id": string,"revoked_at": string | null,"workspace_version_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "class_id"?: string | null,"code": string,"created_at"?: string,"created_by"?: string | null,"expires_at": string,"id"?: string,"label"?: string | null,"max_clients"?: number | null,"org_id": string,"revoked_at"?: string | null,"workspace_version_id": string
                  }
                  Update: {
                    "class_id"?: string | null,"code"?: string,"created_at"?: string,"created_by"?: string | null,"expires_at"?: string,"id"?: string,"label"?: string | null,"max_clients"?: number | null,"org_id"?: string,"revoked_at"?: string | null,"workspace_version_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "session_codes_class_fkey"
      columns: ["org_id","class_id"]
isOneToOne: false
      referencedRelation: "classes"
      referencedColumns: ["org_id","id"]
    },{
      foreignKeyName: "session_codes_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "session_codes_workspace_version_id_fkey"
      columns: ["workspace_version_id"]
isOneToOne: false
      referencedRelation: "workspace_versions"
      referencedColumns: ["id"]
    }
                  ]
                },"submissions": {
                  Row: {
                    "body": string,"client_id": string,"code_id": string,"id": string,"panel_id": string,"student_name": string,"submitted_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"client_id": string,"code_id": string,"id"?: string,"panel_id": string,"student_name": string,"submitted_at"?: string
                  }
                  Update: {
                    "body"?: string,"client_id"?: string,"code_id"?: string,"id"?: string,"panel_id"?: string,"student_name"?: string,"submitted_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "submissions_code_id_client_id_fkey"
      columns: ["code_id","client_id"]
isOneToOne: false
      referencedRelation: "session_code_clients"
      referencedColumns: ["code_id","client_id"]
    }
                  ]
                },"workspace_versions": {
                  Row: {
                    "hints": NonNullable<Json>,"id": string,"key_id": string,"org_id": string,"payload": NonNullable<Json>,"payload_sha256": string,"published_at": string,"published_by": string | null,"signature": string,"version": number,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "hints"?: NonNullable<Json>,"id"?: string,"key_id": string,"org_id": string,"payload": NonNullable<Json>,"payload_sha256": string,"published_at"?: string,"published_by"?: string | null,"signature": string,"version": number,"workspace_id": string
                  }
                  Update: {
                    "hints"?: NonNullable<Json>,"id"?: string,"key_id"?: string,"org_id"?: string,"payload"?: NonNullable<Json>,"payload_sha256"?: string,"published_at"?: string,"published_by"?: string | null,"signature"?: string,"version"?: number,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "workspace_versions_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "workspace_versions_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"workspaces": {
                  Row: {
                    "created_at": string,"created_by": string | null,"draft": NonNullable<Json>,"id": string,"kind": string,"name": string | null,"org_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"draft": NonNullable<Json>,"id"?: string,"kind"?: string,"name"?: never,"org_id": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"draft"?: NonNullable<Json>,"id"?: string,"kind"?: string,"name"?: never,"org_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "workspaces_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "add_member_by_email":
{ Args: { "p_email": string,"p_org": string,"p_role": Database["public"]['Enums']["org_role"] }; Returns: undefined
                           },
"create_organization":
{ Args: { "p_name": string }; Returns: string
                           },
"get_session_hints":
{ Args: { "p_client_id": string,"p_code": string }; Returns: Json
                           },
"has_org_role":
{ Args: { "p_min": Database["public"]['Enums']["org_role"],"p_org": string }; Returns: boolean
                           },
"org_role_rank":
{ Args: { "p_role": Database["public"]['Enums']["org_role"] }; Returns: number
                           },
"publish_workspace":
{ Args: { "p_hints"?: Json,"p_key_id": string,"p_payload": Json,"p_payload_sha256": string,"p_signature": string,"p_workspace_id": string }; Returns: {
              "hints": NonNullable<Json>,
"id": string,
"key_id": string,
"org_id": string,
"payload": NonNullable<Json>,
"payload_sha256": string,
"published_at": string,
"published_by": string | null,
"signature": string,
"version": number,
"workspace_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "workspace_versions"
        isOneToOne: true
        isSetofReturn: false
      } },
"redeem_session_code":
{ Args: { "p_client_id": string,"p_code": string }; Returns: Json
                           },
"revoke_session_code":
{ Args: { "p_code_id": string }; Returns: undefined
                           },
"submit_document":
{ Args: { "p_body": string,"p_client_id": string,"p_code": string,"p_panel_id": string,"p_student_name": string }; Returns: undefined
                           }
          }
          Enums: {
            "org_role": "owner"|"admin"|"teacher"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "org_role": ["owner", "admin", "teacher"]
          }
        }
} as const
