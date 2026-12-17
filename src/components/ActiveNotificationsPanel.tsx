import { addRecurrence, isRecurring, recurrenceLabel, type RecurrenceSpec } from "@/lib/recurrence";
import { isRepeatingCommitment, nextCommitmentOccurrence } from "@/lib/commitmentSchedule";
import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { CheckCircle, Plus, Pencil, Trash2, AlertCircle, Link } from "lucide-react";
import { X } from "lucide-react";
import { toast } from "sonner";
import { useUndoDelete } from "@/hooks/useUndoDelete";
import { addDays, addMonths, format } from "date-fns";
import { cn, parseLocalDate } from "@/lib/utils";
import NotificationForm from "./NotificationForm";
import { useIsMobile } from "@/hooks/use-mobile";

interface ActiveNotificationsPanelProps {
  userId: string;
  aircraftId: string;
  currentCounters?: {
    hobbs: number;
    tach: number;
    airframe_total_time: number;
    engine_total_time: number;
    prop_total_time: number;
  };
  onNotificationCompleted?: () => void;
  refreshKey?: number;
  overdueOnly?: boolean;
  onClearOverdueFilter?: () => void;
  focusRecordId?: string;
  onFocusHandled?: () => void;
}

const counterTypeToFieldMap: Record<string, string> = {
  "Hobbs": "hobbs",
  "Tach": "tach",
  "Airframe TT": "airframe_total_time",
  "Engine TT": "engine_total_time",
  "Prop TT": "prop_total_time",
};

type AlertStatus = "normal" | "reminder" | "due";

const ActiveNotificationsPanel = ({ userId, aircraftId, currentCounters, onNotificationCompleted, refreshKey, overdueOnly, onClearOverdueFilter, focusRecordId, onFocusHandled }: ActiveNotificationsPanelProps) => {
  const [notifications, setNotifications] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingNotification, setEditingNotification] = useState<any>(null);
  const [activeTab, setActiveTab] = useState<"date" | "counter">("date");
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const isMobile = useIsMobile();

  const fetchActiveNotifications = async () => {
    try {
      const { data: notifData, error: notifError } = await supabase
        .from("notifications")
        .select("*")
        .eq("user_id", userId)
        .eq("aircraft_id", aircraftId)
        .eq("is_completed", false)
        .order("initial_date", { ascending: true });

      if (notifError) throw notifError;
      
      // Fetch subscriptions to derive recurrence for subscription-linked notifications
      const subscriptionIds = (notifData || [])
        .filter(n => n.subscription_id)
        .map(n => n.subscription_id);
      
      let subscriptionsMap: Record<string, any> = {};
      if (subscriptionIds.length > 0) {
        const { data: subData } = await supabase
          .from("subscriptions")
          .select("id, recurrence")
          .in("id", subscriptionIds);
        
        if (subData) {
          subscriptionsMap = subData.reduce((acc, sub) => {
            acc[sub.id] = sub;
            return acc;
          }, {} as Record<string, any>);
        }
      }
      
      // Enrich notifications with derived recurrence
      const enrichedData = (notifData || []).map(n => ({
        ...n,
        derived_recurrence: n.subscription_id && subscriptionsMap[n.subscription_id]
          ? subscriptionsMap[n.subscription_id].recurrence
          : n.recurrence
      }));
      
      setNotifications(enrichedData);
    } catch (error: any) {
      toast.error("Failed to load notifications");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (aircraftId) fetchActiveNotifications();
  }, [userId, aircraftId, refreshKey]);

  const visibleNotifications = overdueOnly
    ? notifications.filter(n => getAlertStatus(n) === "due")
    : notifications;
  const dateNotifications = visibleNotifications.filter(n => n.notification_basis === "Date" || !n.notification_basis);
  const counterNotifications = visibleNotifications.filter(n => n.notification_basis === "Counter");

  const hasActiveAlerts = notifications.some(notification => {
    const status = getAlertStatus(notification);
    return status === "reminder" || status === "due";
  });

  function getAlertStatus(notification: any): AlertStatus {
    if (notification.notification_basis === "Counter" || notification.counter_type) {
      if (!currentCounters || !notification.counter_type) return "normal";
      const field = counterTypeToFieldMap[notification.counter_type];
      const currentValue = currentCounters[field as keyof typeof currentCounters] || 0;
      const targetValue = notification.initial_counter_value || 0;
      const remaining = targetValue - currentValue;
      const alertHours = notification.alert_hours ?? 10;
      
      if (remaining <= 0) return "due";
      if (remaining <= alertHours) return "reminder";
      return "normal";
    } else {
      const dueDate = parseLocalDate(notification.initial_date);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      dueDate.setHours(0, 0, 0, 0);
      
      const diffDays = Math.ceil((dueDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      const alertDays = notification.alert_days ?? 7;
      
      if (diffDays <= 0) return "due";
      if (diffDays <= alertDays) return "reminder";
      return "normal";
    }
  }

  const calculateNextDate = (currentDate: string, spec: RecurrenceSpec): string =>
    format(addRecurrence(parseLocalDate(currentDate), spec), "yyyy-MM-dd");

  const handleMarkCompleted = async (id: string) => {
    try {
      const { data: notification, error: fetchError } = await supabase
        .from("notifications")
        .select("*")
        .eq("id", id)
        .single();

      if (fetchError) throw fetchError;

      const { error: updateError } = await supabase
        .from("notifications")
        .update({ is_completed: true, completed_at: new Date().toISOString() })
        .eq("id", id);

      if (updateError) throw updateError;

      // A Commitment's reminder moves to the Commitment's own next occurrence (the same
      // schedule its transactions use), never an earlier date than today.
      let effectiveRecurrence: RecurrenceSpec = notification;
      let commitmentNextDate: string | null = null;
      let commitmentEnded = false;
      if (notification.subscription_id && notification.recurrence === "None") {
        const { data: subscription } = await supabase
          .from("subscriptions")
          .select("recurrence, initial_date, final_date")
          .eq("id", notification.subscription_id)
          .single();

        if (subscription && isRepeatingCommitment(subscription.recurrence)) {
          const dayAfter = addDays(parseLocalDate(notification.initial_date), 1);
          const today = new Date();
          const next = nextCommitmentOccurrence(
            parseLocalDate(subscription.initial_date),
            subscription.recurrence,
            dayAfter > today ? dayAfter : today,
            subscription.final_date ? parseLocalDate(subscription.final_date) : null,
          );
          if (next) {
            effectiveRecurrence = { recurrence: subscription.recurrence };
            commitmentNextDate = format(next, "yyyy-MM-dd");
          } else {
            commitmentEnded = true;
          }
        }
      }

      if (!commitmentEnded && isRecurring(effectiveRecurrence)) {
        const nextDate = commitmentNextDate ?? calculateNextDate(notification.initial_date, effectiveRecurrence);
        
        const { error: createError } = await supabase
          .from("notifications")
          .insert({
            user_id: notification.user_id,
            aircraft_id: aircraftId,
            description: notification.description,
            type: notification.type,
            initial_date: nextDate,
            recurrence_interval: notification.recurrence_interval,
            recurrence_unit: notification.recurrence_unit,
            recurrence: notification.recurrence, // Keep original recurrence (None for subscription-linked)
            notes: notification.notes,
            is_completed: false,
            subscription_id: notification.subscription_id,
            notification_basis: notification.notification_basis,
            counter_type: notification.counter_type,
            initial_counter_value: notification.counter_step 
              ? (notification.initial_counter_value || 0) + notification.counter_step 
              : notification.initial_counter_value,
            counter_step: notification.counter_step,
            alert_days: notification.alert_days,
            alert_hours: notification.alert_hours,
          });

        if (createError) throw createError;
        
        await fetchActiveNotifications();
        onNotificationCompleted?.();
        toast.success("Notification completed and next instance created");
      } else if (notification.counter_step && !notification.maintenance_log_id && !notification.directive_id) {
        // Only create next instance for user-created counter notifications, not system-linked ones
        const { error: createError } = await supabase
          .from("notifications")
          .insert({
            user_id: notification.user_id,
            aircraft_id: aircraftId,
            description: notification.description,
            type: notification.type,
            initial_date: new Date().toISOString().split('T')[0],
            recurrence: "None",
            notes: notification.notes,
            is_completed: false,
            subscription_id: notification.subscription_id,
            notification_basis: notification.notification_basis,
            counter_type: notification.counter_type,
            initial_counter_value: (notification.initial_counter_value || 0) + notification.counter_step,
            counter_step: notification.counter_step,
            alert_days: notification.alert_days,
            alert_hours: notification.alert_hours,
          });

        if (createError) throw createError;
        
        await fetchActiveNotifications();
        onNotificationCompleted?.();
        toast.success("Notification completed and next instance created");
      } else {
        await fetchActiveNotifications();
        onNotificationCompleted?.();
        toast.success("Notification marked as completed");
      }
    } catch (error: any) {
      toast.error("Failed to update notification");
      await fetchActiveNotifications();
      onNotificationCompleted?.();
    }
  };

  const handleEdit = (notification: any) => {
    setEditingNotification(notification);
    setShowForm(true);
  };

  const { deleteWithUndo } = useUndoDelete({
    tableName: "notifications",
    onAfterDelete: () => {
      fetchActiveNotifications();
      onNotificationCompleted?.();
    },
    onAfterRestore: () => {
      fetchActiveNotifications();
      onNotificationCompleted?.();
    },
  });

  const handleDelete = async (id: string) => {
    const snapshot = notifications.find(n => n.id === id);
    if (!snapshot) return;
    // Remove enriched field
    const { derived_recurrence, ...cleanSnapshot } = snapshot;
    await deleteWithUndo(id, cleanSnapshot);
  };

  const handleFormSuccess = () => {
    setShowForm(false);
    setEditingNotification(null);
    fetchActiveNotifications();
    onNotificationCompleted?.();
  };

  useEffect(() => {
    if (!focusRecordId) return;
    const inDate = dateNotifications.some((n) => n.id === focusRecordId);
    const inCounter = counterNotifications.some((n) => n.id === focusRecordId);
    if (!inDate && !inCounter) return;
    setActiveTab(inCounter ? "counter" : "date");
    setShowForm(false);
    setHighlightId(focusRecordId);
    onFocusHandled?.();
    const timer = window.setTimeout(() => {
      const el =
        document.getElementById(`notification-row-${focusRecordId}`) ||
        document.getElementById(`notification-${focusRecordId}`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 120);
    const clear = window.setTimeout(() => setHighlightId(null), 6000);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(clear);
    };
  }, [focusRecordId, dateNotifications, counterNotifications]);

  const handleNewNotification = () => {
    setEditingNotification(null);
    setShowForm(true);
  };

  if (loading) {
    return <p className="text-muted-foreground">Loading...</p>;
  }

  const renderDateTable = () => (
    dateNotifications.length === 0 ? (
      <p className="text-muted-foreground">No active date-based notifications.</p>
    ) : (
      <>
        {/* Mobile card view */}
        <div className="md:hidden space-y-2">
          {dateNotifications.map((notification) => {
            const alertStatus = getAlertStatus(notification);
            const showLink = (notification.maintenance_log_id || notification.directive_id || notification.subscription_id) && !notification.user_modified;
            const cardClass = cn(
              "rounded-lg border p-3 bg-card",
              alertStatus === "reminder" && "bg-orange-500/10 border-orange-500/30",
              alertStatus === "due" && "bg-destructive/10 border-destructive/30",
              highlightId === notification.id && "ring-2 ring-primary"
            );
            return (
              <div key={notification.id} id={`notification-${notification.id}`} className={cardClass}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">
                      {notification.description}
                      {showLink && <Link className="inline-block ml-1 h-3.5 w-3.5 text-primary align-middle" />}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {parseLocalDate(notification.initial_date).toLocaleDateString()} · {notification.type}
                      {(notification.derived_recurrence || recurrenceLabel(notification)) ? ` · ${notification.derived_recurrence || recurrenceLabel(notification)}` : ""}
                    </p>
                  </div>
                </div>
                <div className="flex justify-end gap-1 mt-2">
                  <Button size="sm" onClick={() => handleMarkCompleted(notification.id)}>
                    <CheckCircle className="h-4 w-4" />
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => handleEdit(notification)}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => handleDelete(notification.id)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
        {/* Desktop table */}
        <div className="hidden md:block rounded-md border overflow-x-auto">
          <div className="min-w-[500px]">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Description</TableHead>
                {!isMobile && <TableHead>Type</TableHead>}
                <TableHead>Due Date</TableHead>
                {!isMobile && <TableHead>Recurrence</TableHead>}
                <TableHead className="w-[180px]">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {dateNotifications.map((notification) => {
                const alertStatus = getAlertStatus(notification);
                const rowClassName = cn(
                  alertStatus === "reminder" && "bg-orange-500/10 hover:bg-orange-500/20",
                  alertStatus === "due" && "bg-destructive/10 hover:bg-destructive/20",
                  highlightId === notification.id && "ring-2 ring-inset ring-primary"
                );
                
                return (
                  <TableRow key={notification.id} id={`notification-row-${notification.id}`} className={rowClassName}>
                    <TableCell className="font-medium">
                      {notification.description}
                      {(notification.maintenance_log_id || notification.directive_id || notification.subscription_id) && !notification.user_modified && (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span className="inline-block align-middle ml-1" style={{ width: 16, height: 16 }}>
                              <Link style={{ width: 16, height: 16 }} className="text-primary" />
                            </span>
                          </TooltipTrigger>
                          <TooltipContent>System-managed notification</TooltipContent>
                        </Tooltip>
                      )}
                    </TableCell>
                    {!isMobile && (
                      <TableCell>
                        <Badge variant="outline">{notification.type}</Badge>
                      </TableCell>
                    )}
                    <TableCell>{parseLocalDate(notification.initial_date).toLocaleDateString()}</TableCell>
                    {!isMobile && <TableCell>{notification.derived_recurrence || recurrenceLabel(notification)}</TableCell>}
                    <TableCell>
                      <div className="flex gap-1">
                        <Button
                          size="sm"
                          onClick={() => handleMarkCompleted(notification.id)}
                        >
                          <CheckCircle className="h-4 w-4 mr-1" />
                          Complete
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleEdit(notification)}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleDelete(notification.id)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          </div>
        </div>
      </>
    )
  );

  const renderCounterTable = () => (
    counterNotifications.length === 0 ? (
      <p className="text-muted-foreground">No active counter-based notifications.</p>
    ) : (
      <>
        {/* Mobile card view */}
        <div className="md:hidden space-y-2">
          {counterNotifications.map((notification) => {
            const alertStatus = getAlertStatus(notification);
            const field = counterTypeToFieldMap[notification.counter_type];
            const currentValue = currentCounters?.[field as keyof typeof currentCounters] || 0;
            const targetValue = notification.initial_counter_value || 0;
            const remaining = targetValue - currentValue;
            const isOverdue = remaining <= 0;
            const showLink = (notification.maintenance_log_id || notification.directive_id || notification.subscription_id) && !notification.user_modified;
            const cardClass = cn(
              "rounded-lg border p-3 bg-card",
              alertStatus === "reminder" && "bg-orange-500/10 border-orange-500/30",
              alertStatus === "due" && "bg-destructive/10 border-destructive/30",
              highlightId === notification.id && "ring-2 ring-primary"
            );
            return (
              <div key={notification.id} id={`notification-${notification.id}`} className={cardClass}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">
                      {notification.description}
                      {showLink && <Link className="inline-block ml-1 h-3.5 w-3.5 text-primary align-middle" />}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {notification.counter_type} · Due at {targetValue.toFixed(1)}
                      {notification.counter_step ? ` · Every ${notification.counter_step} hrs` : ""}
                    </p>
                    <p className={cn("text-xs mt-0.5", isOverdue ? "text-destructive font-medium" : "text-muted-foreground")}>
                      {remaining.toFixed(1)} hrs remaining
                    </p>
                  </div>
                </div>
                <div className="flex justify-end gap-1 mt-2">
                  <Button size="sm" onClick={() => handleMarkCompleted(notification.id)}>
                    <CheckCircle className="h-4 w-4" />
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => handleEdit(notification)}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => handleDelete(notification.id)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
        {/* Desktop table */}
        <div className="hidden md:block rounded-md border overflow-x-auto">
          <div className="min-w-[500px]">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Description</TableHead>
                {!isMobile && <TableHead>Type</TableHead>}
                <TableHead>Counter</TableHead>
                <TableHead>Due At</TableHead>
                <TableHead>Remaining</TableHead>
                {!isMobile && <TableHead>Recurrence</TableHead>}
                <TableHead className="w-[180px]">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {counterNotifications.map((notification) => {
                const alertStatus = getAlertStatus(notification);
                const rowClassName = cn(
                  alertStatus === "reminder" && "bg-orange-500/10 hover:bg-orange-500/20",
                  alertStatus === "due" && "bg-destructive/10 hover:bg-destructive/20",
                  highlightId === notification.id && "ring-2 ring-inset ring-primary"
                );
                
                const field = counterTypeToFieldMap[notification.counter_type];
                const currentValue = currentCounters?.[field as keyof typeof currentCounters] || 0;
                const targetValue = notification.initial_counter_value || 0;
                const remaining = targetValue - currentValue;
                
                return (
                  <TableRow key={notification.id} id={`notification-row-${notification.id}`} className={rowClassName}>
                    <TableCell className="font-medium">
                      {notification.description}
                      {(notification.maintenance_log_id || notification.directive_id || notification.subscription_id) && !notification.user_modified && (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span className="inline-block align-middle ml-1" style={{ width: 16, height: 16 }}>
                              <Link style={{ width: 16, height: 16 }} className="text-primary" />
                            </span>
                          </TooltipTrigger>
                          <TooltipContent>System-managed notification</TooltipContent>
                        </Tooltip>
                      )}
                    </TableCell>
                    {!isMobile && (
                      <TableCell>
                        <Badge variant="outline">{notification.type}</Badge>
                      </TableCell>
                    )}
                    <TableCell>{notification.counter_type}</TableCell>
                    <TableCell>{targetValue.toFixed(1)}</TableCell>
                    <TableCell>
                      <span className={remaining <= 0 ? "text-destructive font-medium" : ""}>
                        {remaining.toFixed(1)} hrs
                      </span>
                    </TableCell>
                    {!isMobile && (
                      <TableCell>
                        {notification.counter_step ? `Every ${notification.counter_step} hrs` : "None"}
                      </TableCell>
                    )}
                    <TableCell>
                      <div className="flex gap-1">
                        <Button
                          size="sm"
                          onClick={() => handleMarkCompleted(notification.id)}
                        >
                          <CheckCircle className="h-4 w-4 mr-1" />
                          Complete
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleEdit(notification)}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleDelete(notification.id)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          </div>
        </div>
      </>
    )
  );

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              Notifications
              {hasActiveAlerts && (
                <AlertCircle className="h-5 w-5 text-destructive" />
              )}
            </CardTitle>
            <CardDescription>Manage and track your maintenance notifications</CardDescription>
          </div>
          <Button onClick={handleNewNotification}>
            <Plus className="h-4 w-4" />
            <span className="sr-only">New Notification</span>
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {overdueOnly && (
          <div className="flex items-center gap-2">
            <Badge variant="destructive" className="gap-1">
              Showing overdue only
              <button
                type="button"
                aria-label="Clear overdue filter"
                onClick={() => onClearOverdueFilter?.()}
                className="ml-1 hover:opacity-80"
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          </div>
        )}
        {showForm ? (
          <NotificationForm
            userId={userId}
            aircraftId={aircraftId}
            onSuccess={handleFormSuccess}
            onCancel={() => { setShowForm(false); setEditingNotification(null); }}
            editingNotification={editingNotification}
            currentCounters={currentCounters}
            notificationBasis={activeTab === "counter" ? "Counter" : "Date"}
          />
        ) : notifications.length === 0 ? (
          <p className="text-muted-foreground">No active notifications. Click "New Notification" to create one.</p>
        ) : (
          <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as "date" | "counter")}>
            <TabsList>
              <TabsTrigger value="date">Date Based ({dateNotifications.length})</TabsTrigger>
              <TabsTrigger value="counter">Counter Based ({counterNotifications.length})</TabsTrigger>
            </TabsList>
            
            <TabsContent value="date" className="mt-4">
              {renderDateTable()}
            </TabsContent>
            
            <TabsContent value="counter" className="mt-4">
              {renderCounterTable()}
            </TabsContent>
          </Tabs>
        )}
      </CardContent>
    </Card>
  );
};

export default ActiveNotificationsPanel;
