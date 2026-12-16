import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { Bot, Check, Copy, Plane } from "lucide-react";

const TOOL_LABELS: Record<string, string> = {
  guide: "Read the guide",
  aircraft_list: "Listed aircraft",
  record_types: "Listed record types",
  records_list: "Listed records",
  record_get: "Opened a record",
  records_search: "Searched records",
  timeline: "Read the timeline",
};

const CONNECTOR_URL = `https://${import.meta.env.VITE_SUPABASE_PROJECT_ID}.supabase.co/functions/v1/mcp`;
const ACTIVITY_LIMIT = 50;

interface ActivityRow {
  id: string;
  tool: string;
  created_at: string;
  aircraft: { registration: string } | null;
}

async function currentUserId(): Promise<string> {
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error("Not signed in");
  return data.user.id;
}

export function ClaudeConnectorSettings() {
  const queryClient = useQueryClient();
  const [copied, setCopied] = useState(false);

  const settings = useQuery({
    queryKey: ["mcp-connector-settings"],
    queryFn: async () => {
      const userId = await currentUserId();
      const { data, error } = await supabase
        .from("mcp_connector_settings")
        .select("enabled, last_accessed_at")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw error;
      return data ?? { enabled: false, last_accessed_at: null };
    },
  });

  const activity = useQuery({
    queryKey: ["mcp-access-log"],
    queryFn: async () => {
      const userId = await currentUserId();
      const { data, error } = await supabase
        .from("mcp_access_log")
        .select("id, tool, created_at, aircraft:aircraft_id(registration)")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(ACTIVITY_LIMIT);
      if (error) throw error;
      return (data ?? []) as unknown as ActivityRow[];
    },
  });

  const toggle = useMutation({
    mutationFn: async (enabled: boolean) => {
      const userId = await currentUserId();
      const { error } = await supabase
        .from("mcp_connector_settings")
        .upsert({ user_id: userId, enabled, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
      if (error) throw error;
      return enabled;
    },
    onSuccess: (enabled) => {
      queryClient.invalidateQueries({ queryKey: ["mcp-connector-settings"] });
      toast.success(enabled ? "Claude connector turned on" : "Claude connector turned off");
    },
    onError: () => toast.error("Could not change the Claude connector setting"),
  });

  const copyUrl = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(CONNECTOR_URL);
      } else {
        const area = document.createElement("textarea");
        area.value = CONNECTOR_URL;
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(area);
        if (!ok) throw new Error("copy failed");
      }
      setCopied(true);
      toast.success("Connection address copied");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy. Select the address and copy it manually.");
    }
  };

  const enabled = settings.data?.enabled === true;
  const lastAccessed = settings.data?.last_accessed_at;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Bot className="h-5 w-5" />
              Claude connector
            </CardTitle>
            <CardDescription>
              Lets your own Claude read your aircraft records. Read-only: it cannot add, change or delete anything.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Label htmlFor="claude-connector-enabled" className="text-sm">
              {enabled ? "On" : "Off"}
            </Label>
            <Switch
              id="claude-connector-enabled"
              checked={enabled}
              disabled={settings.isLoading || settings.isError || toggle.isPending}
              onCheckedChange={(value) => toggle.mutate(value)}
            />
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        {settings.isError && (
          <p className="text-sm text-destructive">Could not load the connector setting. Reload the page to try again.</p>
        )}

        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Connection address</p>
          <div className="flex items-center gap-2">
            <code className="flex-1 min-w-0 rounded-md border bg-muted/40 px-3 py-2 text-xs break-all select-all">
              {CONNECTOR_URL}
            </code>
            <Button variant="outline" size="icon" onClick={copyUrl} aria-label="Copy connection address">
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            In Claude, add a custom connector with this address. Claude opens MX so you can sign in and approve.
            Turning the switch off blocks every request straight away.
          </p>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Activity</p>
            <p className="text-xs text-muted-foreground">
              Last accessed: {lastAccessed ? new Date(lastAccessed).toLocaleString() : "Never"}
            </p>
          </div>
          {activity.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading activity…</p>
          ) : activity.isError ? (
            <p className="text-sm text-destructive">Could not load activity.</p>
          ) : activity.data.length === 0 ? (
            <p className="text-sm text-muted-foreground">No requests yet.</p>
          ) : (
            <>
              <ul className="max-h-64 overflow-y-auto divide-y rounded-lg border">
                {activity.data.map((row) => (
                  <li key={row.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                    <span className="min-w-0 truncate">{TOOL_LABELS[row.tool] ?? row.tool}</span>
                    <span className="flex items-center gap-2 text-xs text-muted-foreground shrink-0">
                      {row.aircraft?.registration && (
                        <span className="flex items-center gap-1">
                          <Plane className="h-3 w-3" />
                          {row.aircraft.registration}
                        </span>
                      )}
                      <span>{new Date(row.created_at).toLocaleString()}</span>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">
                Showing the latest {Math.min(activity.data.length, ACTIVITY_LIMIT)} requests. Record contents are never logged.
              </p>
            </>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
