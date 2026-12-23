import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ShopDocumentViewer } from "@/components/shop-documents/ShopDocumentViewer";
import { setDeviceToken, shopActions, shopCall, ShopLinkError, type ShopSession } from "@/lib/shopDocumentApi";

const VALID_TOKEN = /^[a-z0-9]{32,128}$/i;

/** The page a shop sees from a share link: one document and its comments, no account needed. */
export default function SharedShopDocument() {
  const { token = "" } = useParams<{ token: string }>();
  const valid = VALID_TOKEN.test(token);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [registerError, setRegisterError] = useState<string | null>(null);
  const [registering, setRegistering] = useState(false);

  useEffect(() => {
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex, nofollow";
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);

  const { data, error, isLoading, isFetching, refetch } = useQuery<ShopSession, ShopLinkError>({
    queryKey: ["shop-session", token],
    queryFn: () => shopCall<ShopSession>(token, "session"),
    enabled: valid,
    retry: false,
    refetchOnWindowFocus: true,
  });
  const actions = useMemo(() => shopActions(token), [token]);

  useEffect(() => {
    if (data?.document.title) document.title = `${data.document.title} — SlingologyMX`;
  }, [data?.document.title]);

  const needsName = !data && error?.status === 401 && error.message === "register";

  const register = async () => {
    setRegisterError(null);
    setRegistering(true);
    try {
      const r = await shopCall<{ deviceToken: string }>(token, "register", { name, email });
      setDeviceToken(token, r.deviceToken);
      await refetch();
    } catch (e: any) {
      setRegisterError(e?.data?.fields ? "Enter your name and a valid email address." : e?.message ?? "Could not continue. Please try again.");
    } finally {
      setRegistering(false);
    }
  };

  return (
    <div className="flex h-[100dvh] flex-col bg-background">
      <header className="flex min-h-14 items-center gap-3 border-b bg-card px-4 py-2">
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted-foreground">SlingologyMX · Shop document</p>
          <h1 className="truncate text-lg font-semibold">{data?.document.title ?? (needsName ? error?.data?.title : "") ?? ""}</h1>
        </div>
        {data && (
          <>
            <span className="hidden text-sm text-muted-foreground sm:inline">Commenting as {data.me.name}</span>
            <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching} aria-label="Refresh">
              <RefreshCw className={`h-4 w-4 sm:mr-1 ${isFetching ? "animate-spin" : ""}`} /><span className="hidden sm:inline">Refresh</span>
            </Button>
          </>
        )}
      </header>

      {!valid && <Message>This link is invalid or has been turned off.</Message>}
      {valid && isLoading && <Message>Loading…</Message>}
      {valid && !data && error && !needsName && <Message>{error.message}</Message>}

      {needsName && (
        <form className="mx-auto mt-10 w-full max-w-sm space-y-4 p-6" onSubmit={(e) => { e.preventDefault(); register(); }}>
          <p className="text-sm text-muted-foreground">
            Tell us who you are to read and comment. Your name appears on your comments; your email is shown only to the aircraft owner.
          </p>
          <div><Label htmlFor="shop-name">Name</Label><Input id="shop-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} required autoComplete="name" /></div>
          <div><Label htmlFor="shop-email">Email</Label><Input id="shop-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={255} required autoComplete="email" /></div>
          {registerError && <p className="text-sm text-destructive" role="alert">{registerError}</p>}
          <Button type="submit" className="w-full" disabled={registering || !name.trim() || !email.trim()}>{registering ? "One moment…" : "Continue"}</Button>
        </form>
      )}

      {data && (
        <ShopDocumentViewer
          className="flex-1" content={data.document.content} comments={data.comments}
          me={{ isOwner: false, reviewerId: data.me.reviewerId }} actions={actions} onChanged={() => refetch()}
        />
      )}
    </div>
  );
}

function Message({ children }: { children: React.ReactNode }) {
  return <p className="p-12 text-center text-muted-foreground">{children}</p>;
}
