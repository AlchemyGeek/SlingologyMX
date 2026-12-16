import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Check, Eye, ShieldCheck } from "lucide-react";
import { clearReturnPath } from "@/lib/oauth-return-path";
import slingologyIcon from "@/assets/slingology-icon.png";

interface ConsentDetails {
  clientName: string;
  redirectHost: string | null;
  email: string | null;
}

function hostOf(uri: unknown): string | null {
  if (typeof uri !== "string") return null;
  try {
    return new URL(uri).host || uri;
  } catch {
    return uri;
  }
}

const OAuthConsent = () => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const authorizationId = params.get("authorization_id") ?? "";
  const [details, setDetails] = useState<ConsentDetails | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"approve" | "deny" | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!authorizationId) {
        setError("This connection request is missing its reference. Start the connection again from the app you are connecting.");
        return;
      }
      const { data: sess } = await supabase.auth.getSession();
      if (!active) return;
      if (!sess.session) {
        const next = window.location.pathname + window.location.search;
        navigate(`/auth?next=${encodeURIComponent(next)}`, { replace: true });
        return;
      }
      // Back on the approval screen: the remembered return address has done its job.
      clearReturnPath();
      try {
        const { data, error: lookupError } = await supabase.auth.oauth.getAuthorizationDetails(authorizationId);
        if (!active) return;
        if (lookupError) {
          setError("This connection request has expired or is no longer valid. Start the connection again from the app you are connecting.");
          return;
        }
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const info = data as any;
        const immediate = info?.redirect_url ?? info?.redirect_to;
        if (immediate && !info?.client) {
          window.location.href = immediate;
          return;
        }
        setDetails({
          clientName: info?.client?.name || info?.client?.client_name || "An app",
          redirectHost: hostOf(info?.redirect_uri ?? info?.client?.redirect_uris?.[0]),
          email: info?.user?.email ?? sess.session.user.email ?? null,
        });
      } catch {
        if (active) setError("MX could not load this connection request. Try again in a moment.");
      }
    })();
    return () => {
      active = false;
    };
  }, [authorizationId, navigate]);

  const decide = async (approve: boolean) => {
    setBusy(approve ? "approve" : "deny");
    try {
      const { data, error: decisionError } = approve
        ? await supabase.auth.oauth.approveAuthorization(authorizationId)
        : await supabase.auth.oauth.denyAuthorization(authorizationId);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const target = (data as any)?.redirect_url ?? (data as any)?.redirect_to;
      if (decisionError || !target) {
        setBusy(null);
        setError(
          approve
            ? "MX could not approve this connection. Start the connection again from the app you are connecting."
            : "MX could not cancel this connection. You can close this page; nothing was connected.",
        );
        return;
      }
      window.location.href = target;
    } catch {
      setBusy(null);
      setError("MX could not complete this request. Try again in a moment.");
    }
  };

  const signOut = async () => {
    const next = window.location.pathname + window.location.search;
    await supabase.auth.signOut();
    navigate(`/auth?next=${encodeURIComponent(next)}`, { replace: true });
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-sky-50 to-blue-100 dark:from-slate-900 dark:to-slate-800 p-4">
      <Card className="w-full max-w-md shadow-xl">
        <CardHeader className="text-center space-y-3">
          <div className="flex justify-center">
            <img src={slingologyIcon} alt="SlingologyMX" className="h-14 w-14" />
          </div>
          {error ? (
            <CardTitle className="text-xl">Connection not completed</CardTitle>
          ) : details ? (
            <>
              <CardTitle className="text-xl">Connect {details.clientName} to SlingologyMX</CardTitle>
              <CardDescription>
                {details.clientName} will be able to read your aircraft records while this connection is active.
              </CardDescription>
            </>
          ) : (
            <CardTitle className="text-xl">Loading connection request…</CardTitle>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          {error && (
            <>
              <p className="text-sm text-muted-foreground text-center" role="alert">{error}</p>
              <Button variant="outline" className="w-full" onClick={() => navigate("/dashboard")}>
                Go to MX
              </Button>
            </>
          )}
          {!error && details && (
            <>
              <div className="rounded-lg border bg-muted/40 p-3 text-sm space-y-1">
                <p>
                  <span className="text-muted-foreground">Signed in as </span>
                  <span className="font-medium break-all">{details.email ?? "your MX account"}</span>
                </p>
                {details.redirectHost && (
                  <p>
                    <span className="text-muted-foreground">Connecting app address </span>
                    <span className="font-medium break-all">{details.redirectHost}</span>
                  </p>
                )}
              </div>
              <ul className="space-y-2 text-sm">
                <li className="flex gap-2">
                  <Eye className="h-4 w-4 mt-0.5 text-primary shrink-0" />
                  <span>Read-only access to your own aircraft, maintenance, directives, equipment, oil analyses, counters, reminders and financial records.</span>
                </li>
                <li className="flex gap-2">
                  <ShieldCheck className="h-4 w-4 mt-0.5 text-primary shrink-0" />
                  <span>It cannot add, change or delete anything in MX through this connection.</span>
                </li>
                <li className="flex gap-2">
                  <Check className="h-4 w-4 mt-0.5 text-primary shrink-0" />
                  <span>It shares your basic profile and email address, and works only while the Claude connector is turned on in Profile → Integrations.</span>
                </li>
              </ul>
              <div className="flex flex-col gap-2 pt-2">
                <Button onClick={() => decide(true)} disabled={busy !== null} className="w-full">
                  {busy === "approve" ? "Approving…" : "Approve"}
                </Button>
                <Button variant="outline" onClick={() => decide(false)} disabled={busy !== null} className="w-full">
                  {busy === "deny" ? "Cancelling…" : "Cancel connection"}
                </Button>
                <Button variant="link" size="sm" onClick={signOut} disabled={busy !== null} className="text-muted-foreground">
                  Use a different account
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default OAuthConsent;
