CREATE TABLE public.mcp_connector_settings (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  last_accessed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.mcp_connector_settings TO authenticated;
GRANT ALL ON public.mcp_connector_settings TO service_role;
ALTER TABLE public.mcp_connector_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own connector settings" ON public.mcp_connector_settings
  FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "Users can create own connector settings" ON public.mcp_connector_settings
  FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Users can update own connector settings" ON public.mcp_connector_settings
  FOR UPDATE TO authenticated USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));

CREATE TABLE public.mcp_access_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  aircraft_id uuid REFERENCES public.aircraft(id) ON DELETE SET NULL,
  tool text NOT NULL CHECK (char_length(tool) BETWEEN 1 AND 64),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX mcp_access_log_user_created_idx ON public.mcp_access_log (user_id, created_at DESC);
CREATE INDEX mcp_access_log_aircraft_idx ON public.mcp_access_log (aircraft_id);
GRANT SELECT, INSERT ON public.mcp_access_log TO authenticated;
GRANT ALL ON public.mcp_access_log TO service_role;
ALTER TABLE public.mcp_access_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own connector access log" ON public.mcp_access_log
  FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "Users can add own connector access log" ON public.mcp_access_log
  FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()));