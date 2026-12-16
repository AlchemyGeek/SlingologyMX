import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { User, Session } from "@supabase/supabase-js";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { LogOut, User as UserIcon } from "lucide-react";
import slingologyIcon from "@/assets/slingology-icon.png";
import { parseLocalDate } from "@/lib/utils";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { DashboardSidebar, DashboardView } from "@/components/DashboardSidebar";
import { HeaderReminderBell } from "@/components/HeaderReminderBell";
import ActiveNotificationsPanel from "@/components/ActiveNotificationsPanel";
import HistoryPanel from "@/components/HistoryPanel";
import CalendarPanel from "@/components/CalendarPanel";
import { TimelinePanel, TIMELINE_MIN_WIDTH } from "@/components/timeline/TimelinePanel";
import MaintenanceLogsPanel from "@/components/MaintenanceLogsPanel";
import SubscriptionsPanel from "@/components/SubscriptionsPanel";
import EquipmentPanel from "@/components/EquipmentPanel";
import DirectivesPanel from "@/components/DirectivesPanel";
import TransactionsPanel from "@/components/TransactionsPanel";
import ReservesPanel from "@/components/ReservesPanel";
import { InsightsPanel } from "@/components/InsightsPanel";
import AircraftCountersDisplay from "@/components/AircraftCountersDisplay";
import CountersPanel from "@/components/CountersPanel";
import { useAircraftCounters } from "@/hooks/useAircraftCounters";
import { buildTachCountdowns } from "@/lib/tachCountdowns";
import { AircraftSwitcher } from "@/components/AircraftSwitcher";
import { useAircraft } from "@/contexts/AircraftContext";
import { useAdminNotifications } from "@/hooks/useAdminNotifications";
import OilAnalysisPanel from "@/components/oil-analysis/OilAnalysisPanel";

const counterTypeToFieldMap: Record<string, string> = {
  Hobbs: "hobbs",
  Tach: "tach",
  "Airframe TT": "airframe_total_time",
  "Engine TT": "engine_total_time",
  "Prop TT": "prop_total_time",
};

const Dashboard = () => {
  const navigate = useNavigate();
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [activeNotifications, setActiveNotifications] = useState<any[]>([]);
  const [currentDate, setCurrentDate] = useState(() => new Date().toDateString());
  const [activeView, setActiveView] = useState<DashboardView>(() =>
    typeof window !== "undefined" && window.innerWidth < TIMELINE_MIN_WIDTH
      ? "calendar"
      : "timeline"
  );
  const [notificationsOverdueOnly, setNotificationsOverdueOnly] = useState(false);
  const [transactionsStatusFilter, setTransactionsStatusFilter] = useState<string | undefined>(undefined);
  const [recordsRefreshKey, setRecordsRefreshKey] = useState(0);
  const [focusRecord, setFocusRecord] = useState<{ view: DashboardView; id: string } | null>(null);
  const { selectedAircraft } = useAircraft();
  const {
    counters,
    loading: countersLoading,
    updateCounter,
    updateAllCounters,
    refetch,
  } = useAircraftCounters(user?.id || "", selectedAircraft?.id || "");

  // Admin notifications hook
  const { notifications: adminNotifications, markAsSeen } = useAdminNotifications(user?.id, isAdmin);

  // Check if user is admin
  useEffect(() => {
    const checkAdminStatus = async () => {
      if (!user?.id) {
        setIsAdmin(false);
        return;
      }
      const { data } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id)
        .eq("role", "admin")
        .maybeSingle();
      setIsAdmin(!!data);
    };
    checkAdminStatus();
  }, [user?.id]);

  // Fetch active notifications for alert indicator
  const fetchActiveNotificationsForAlerts = async () => {
    if (!user?.id) return;
    const { data } = await supabase.from("notifications").select("*").eq("user_id", user.id).eq("is_completed", false);

    setActiveNotifications(data || []);
  };

  useEffect(() => {
    if (!user?.id) return;

    fetchActiveNotificationsForAlerts();

    // Subscribe to notification changes
    const channel = supabase
      .channel("active-notifications-alerts")
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications" }, () => {
        fetchActiveNotificationsForAlerts();
      })
      .subscribe();

    // Check for date change every minute
    const dateCheckInterval = setInterval(() => {
      const newDate = new Date().toDateString();
      if (newDate !== currentDate) {
        setCurrentDate(newDate);
        fetchActiveNotificationsForAlerts();
      }
    }, 60000);

    return () => {
      supabase.removeChannel(channel);
      clearInterval(dateCheckInterval);
    };
  }, [user?.id, currentDate]);

  // Re-evaluate alerts when counters change
  useEffect(() => {
    if (counters && user?.id) {
      fetchActiveNotificationsForAlerts();
    }
  }, [
    counters?.hobbs,
    counters?.tach,
    counters?.airframe_total_time,
    counters?.engine_total_time,
    counters?.prop_total_time,
  ]);

  const hasActiveAlerts = useMemo(() => {
    if (!counters) return false;

    return activeNotifications.some((notification) => {
      if (notification.notification_basis === "Counter" || notification.counter_type) {
        // Counter-based
        if (!notification.counter_type) return false;
        const field = counterTypeToFieldMap[notification.counter_type];
        const currentValue = Number(counters[field as keyof typeof counters]) || 0;
        const targetValue = notification.initial_counter_value || 0;
        const remaining = targetValue - currentValue;
        const alertHours = notification.alert_hours ?? 10;
        return remaining <= alertHours;
      } else {
        // Date-based
        const dueDate = parseLocalDate(notification.initial_date);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        dueDate.setHours(0, 0, 0, 0);
        const diffDays = Math.ceil((dueDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
        const alertDays = notification.alert_days ?? 7;
        return diffDays <= alertDays;
      }
    });
  }, [activeNotifications, counters]);

  const tachCountdowns = useMemo(
    () =>
      buildTachCountdowns(
        activeNotifications,
        counters?.isInitialized ? counters.tach : null,
        selectedAircraft?.id,
      ),
    [activeNotifications, counters?.isInitialized, counters?.tach, selectedAircraft?.id],
  );

  const openNotification = (id: string) => {
    setNotificationsOverdueOnly(false);
    setFocusRecord({ view: "notifications", id });
    setActiveView("notifications");
  };

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      setSession(session);
      setUser(session?.user ?? null);
      if (!session) {
        navigate("/auth");
      }
    });
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setUser(session?.user ?? null);
      setLoading(false);
      if (!session) {
        navigate("/auth");
      }
    });
    return () => subscription.unsubscribe();
  }, [navigate]);

  const handleLogout = async () => {
    try {
      await supabase.auth.signOut();
    } catch (error) {
      // Ignore errors - session might already be invalid
    }
    // Clear state immediately to prevent stale data
    setUser(null);
    setSession(null);
    toast.success("Logged out successfully");
    navigate("/");
  };

  const currentCounters = counters
    ? {
        hobbs: counters.hobbs || 0,
        tach: counters.tach || 0,
        airframe_total_time: counters.airframe_total_time || 0,
        engine_total_time: counters.engine_total_time || 0,
        prop_total_time: counters.prop_total_time || 0,
      }
    : undefined;

  const renderContent = () => {
    if (!user) return null;
    switch (activeView) {
      case "oil-analysis":
        return <OilAnalysisPanel key={selectedAircraft?.id || "none"} userId={user.id} aircraftId={selectedAircraft?.id || ""} />;
      case "calendar":
        return (
          <CalendarPanel
            userId={user!.id}
            aircraftId={selectedAircraft?.id || ""}
            refreshKey={recordsRefreshKey}
            currentCounters={currentCounters}
          />
        );
      case "timeline":
        return (
          <TimelinePanel
            userId={user!.id}
            aircraftId={selectedAircraft?.id || ""}
            onGoToCalendar={() => setActiveView("calendar")}
            onOpenRecord={(event) => {
              const target: Record<string, DashboardView> = {
                maintenance_log: "maintenance",
                notification: "notifications",
                directive_compliance: "directives",
                transaction: "transactions",
                counter_history: "counters",
              };
              const view = target[event.source];
              if (!view) return;
              const recordId =
                event.source === "directive_compliance"
                  ? ((event.meta?.directiveId as string | undefined) ?? event.recordId)
                  : event.source === "maintenance_log"
                    ? ((event.meta?.maintenanceLogId as string | undefined) ??
                       event.recordId.split(":")[0])
                    : event.recordId;
              setFocusRecord({ view, id: recordId });
              setActiveView(view);
            }}
          />
        );
      case "counters":
        return (
          <CountersPanel
            userId={user!.id}
            aircraftId={selectedAircraft?.id || ""}
            currentCounters={currentCounters}
          />
        );
      case "notifications":
        return (
          <ActiveNotificationsPanel
            userId={user!.id}
            aircraftId={selectedAircraft?.id || ""}
            currentCounters={currentCounters}
            onNotificationCompleted={fetchActiveNotificationsForAlerts}
            refreshKey={recordsRefreshKey}
            overdueOnly={notificationsOverdueOnly}
            onClearOverdueFilter={() => setNotificationsOverdueOnly(false)}
            focusRecordId={focusRecord?.view === "notifications" ? focusRecord.id : undefined}
            onFocusHandled={() => setFocusRecord(null)}
          />
        );
      case "history":
        return <HistoryPanel userId={user!.id} aircraftId={selectedAircraft?.id || ""} refreshKey={recordsRefreshKey} />;
      case "commitments":
        return (
          <SubscriptionsPanel
            userId={user!.id}
            aircraftId={selectedAircraft?.id || ""}
            onNotificationChanged={fetchActiveNotificationsForAlerts}
            onRecordChanged={() => setRecordsRefreshKey((k) => k + 1)}
          />
        );
      case "transactions":
        return (
          <TransactionsPanel
            userId={user!.id}
            aircraftId={selectedAircraft?.id || ""}
            onRecordChanged={() => setRecordsRefreshKey((k) => k + 1)}
            initialStatusFilter={transactionsStatusFilter}
            onClearStatusFilter={() => setTransactionsStatusFilter(undefined)}
            focusRecordId={focusRecord?.view === "transactions" ? focusRecord.id : undefined}
            onFocusHandled={() => setFocusRecord(null)}
          />
        );
      case "reserves":
        return (
          <ReservesPanel
            userId={user!.id}
            aircraftId={selectedAircraft?.id || ""}
            currentCounters={currentCounters}
            onRecordChanged={() => setRecordsRefreshKey((k) => k + 1)}
          />
        );
      case "insights":
        return <InsightsPanel />;
      case "equipment":
        return (
          <EquipmentPanel
            userId={user!.id}
            aircraftId={selectedAircraft?.id || ""}
            onRecordChanged={() => setRecordsRefreshKey((k) => k + 1)}
          />
        );
      case "maintenance":
        return (
          <MaintenanceLogsPanel
            userId={user!.id}
            aircraftId={selectedAircraft?.id || ""}
            counters={counters}
            onUpdateGlobalCounters={async (updates, changeDate, allCounterValues) => {
              await updateAllCounters(updates, "Maintenance Record", changeDate, allCounterValues);
              refetch();
            }}
            onRecordChanged={() => setRecordsRefreshKey((k) => k + 1)}
            focusRecordId={focusRecord?.view === "maintenance" ? focusRecord.id : undefined}
            onFocusHandled={() => setFocusRecord(null)}
          />
        );
      case "directives":
        return (
          <DirectivesPanel
            userId={user!.id}
            aircraftId={selectedAircraft?.id || ""}
            onRecordChanged={() => setRecordsRefreshKey((k) => k + 1)}
            focusRecordId={focusRecord?.view === "directives" ? focusRecord.id : undefined}
            onFocusHandled={() => setFocusRecord(null)}
          />
        );
      default:
        return null;
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-muted-foreground">Loading...</p>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  return (
    <SidebarProvider>
      <div className="min-h-screen flex flex-col w-full bg-background">
        <header className="border-b z-10 safe-top safe-x">
          <div className="px-3 sm:px-4 py-3 sm:py-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <SidebarTrigger className="mr-1 sm:mr-2 shrink-0" />
              <img src={slingologyIcon} alt="SlingologyMX" className="h-8 w-8 shrink-0" />
              <h1 className="text-2xl font-bold hidden sm:block">SlingologyMX</h1>
              <div className="ml-1 sm:ml-4 min-w-0">
                <AircraftSwitcher />
              </div>
            </div>
            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              {user && selectedAircraft?.id && (
                <HeaderReminderBell
                  userId={user.id}
                  aircraftId={selectedAircraft.id}
                  currentCounters={currentCounters}
                  onNavigate={(view, opts) => {
                    setNotificationsOverdueOnly(view === "notifications" && !!opts?.overdueOnly);
                    setTransactionsStatusFilter(view === "transactions" ? "Pending" : undefined);
                    setActiveView(view);
                  }}
                />
              )}
              <Button 
                variant="ghost" 
                size="sm" 
                onClick={() => {
                  if (isAdmin) {
                    markAsSeen("users");
                  }
                  navigate("/profile");
                }}
                className="relative px-2 sm:px-3"
                aria-label="Profile"
              >
                <UserIcon className="h-4 w-4 sm:mr-2" />
                <span className="hidden sm:inline">Profile</span>
                {isAdmin && adminNotifications.newUsers && (
                  <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-destructive" />
                )}
              </Button>
              <Button variant="ghost" size="sm" onClick={handleLogout} className="px-2 sm:px-3" aria-label="Logout">
                <LogOut className="h-4 w-4 sm:mr-2" />
                <span className="hidden sm:inline">Logout</span>
              </Button>
            </div>
          </div>
        </header>

        <div className="flex flex-1 overflow-hidden">
          <DashboardSidebar
            activeView={activeView}
            onViewChange={setActiveView}
            hasActiveAlerts={hasActiveAlerts}
            adminNotifications={isAdmin ? adminNotifications : undefined}
            onMarkNotificationSeen={isAdmin ? markAsSeen : undefined}
          />

          <main className="flex-1 p-3 sm:p-6 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-6 space-y-6 overflow-auto min-w-0 safe-x">
            <div className="min-w-0">
            <AircraftCountersDisplay
              counters={counters}
              loading={countersLoading}
              userId={user.id}
              aircraftId={selectedAircraft?.id || ""}
              onUpdateCounter={updateCounter}
              onUpdateAllCounters={(updates) => updateAllCounters(updates, "Dashboard")}
              onRefetch={refetch}
              tachCountdowns={tachCountdowns}
              onOpenNotification={openNotification}
            />

              <div className="bg-card rounded-lg border p-3 sm:p-6">
                {renderContent()}
              </div>
            </div>
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
};

export default Dashboard;
