import { useAircraft } from "@/contexts/AircraftContext";
import { CompressionReadings } from "./CylinderCompressionInput";
import { readCompressions } from "@/lib/compression";
import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { format } from "date-fns";
import { ArrowLeft, Pencil, Trash2, FileCheck } from "lucide-react";
import { parseLocalDate } from "@/lib/utils";
import { formatCurrency } from "@/lib/currency";
import { supabase } from "@/integrations/supabase/client";
import { ShopDocumentsCard } from "./shop-documents/ShopDocumentsCard";
import { getMaintenanceStatus, getShopTimeLabel } from "@/lib/maintenanceStatus";

interface ComplianceEntry {
  id: string;
  directive_id: string;
  compliance_date: string;
  compliance_status: string;
  counter_type: string | null;
  counter_value: number | null;
  owner_notes: string | null;
  directive?: {
    directive_code: string;
    title: string;
  };
}

interface MaintenanceLogDetailProps {
  log: any;
  onClose: () => void;
  onEdit: (log: any) => void;
  onDelete: (logId: string) => void;
  userCurrency?: string;
}

const MaintenanceLogDetail = ({ log, onClose, onEdit, onDelete, userCurrency = "USD" }: MaintenanceLogDetailProps) => {
  const { selectedAircraft } = useAircraft();
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [complianceEntries, setComplianceEntries] = useState<ComplianceEntry[]>([]);

  useEffect(() => {
    const fetchComplianceEntries = async () => {
      const { data, error } = await supabase
        .from("maintenance_directive_compliance")
        .select(`
          id,
          directive_id,
          compliance_date,
          compliance_status,
          counter_type,
          counter_value,
          owner_notes,
          directives (
            directive_code,
            title
          )
        `)
        .eq("maintenance_log_id", log.id);

      if (!error && data) {
        setComplianceEntries(data.map(entry => ({
          ...entry,
          directive: entry.directives as { directive_code: string; title: string } | undefined
        })));
      }
    };

    if (log?.id) {
      fetchComplianceEntries();
    }
  }, [log?.id]);

  return (
    <div className="space-y-6 p-6">
      <div className="flex justify-between items-center">
        <Button variant="ghost" onClick={onClose}>
          <ArrowLeft className="h-4 w-4 sm:mr-2" />
          <span className="hidden sm:inline">Back to List</span>
        </Button>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => onEdit(log)}>
            <Pencil className="h-4 w-4 sm:mr-2" />
            <span className="hidden sm:inline">Edit</span>
          </Button>
          <Button
            variant="destructive"
            onClick={() => setShowDeleteDialog(true)}
          >
            <Trash2 className="h-4 w-4 sm:mr-2" />
            <span className="hidden sm:inline">Delete</span>
          </Button>
        </div>
      </div>

      <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Maintenance Log</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this maintenance log? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => onDelete(log.id)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <div className="space-y-4">
        {/* Header */}
        <Card>
          <CardHeader>
            <CardTitle>{log.entry_title}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="flex gap-2 flex-wrap">
              <Badge>{log.category}</Badge>
              <Badge variant="secondary">{log.subcategory}</Badge>
              {log.tags.map((tag: string, index: number) => (
                <Badge key={index} variant="outline">
                  {tag}
                </Badge>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant={
                  getMaintenanceStatus(log.date_started, log.date_completed) === "Completed"
                    ? "default"
                    : getMaintenanceStatus(log.date_started, log.date_completed) === "In Progress"
                      ? "secondary"
                      : "outline"
                }
              >
                {getMaintenanceStatus(log.date_started, log.date_completed)}
              </Badge>
              {getShopTimeLabel(log.date_started, log.date_completed) && (
                <span className="text-sm text-muted-foreground">
                  {getShopTimeLabel(log.date_started, log.date_completed)}
                </span>
              )}
            </div>
            <p className="text-muted-foreground">
              Started {format(parseLocalDate(log.date_started), "MMMM dd, yyyy")}
              {log.date_completed
                ? ` · Completed ${format(parseLocalDate(log.date_completed), "MMMM dd, yyyy")}`
                : " · Not completed yet"}
            </p>
          </CardContent>
        </Card>

        {/* Time & Usage */}
        {(log.hobbs_at_event || log.tach_at_event || log.airframe_total_time || log.engine_total_time || log.prop_total_time) && (
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Time & Usage</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 md:grid-cols-3 gap-4">
              {log.hobbs_at_event && (
                <div>
                  <p className="text-sm text-muted-foreground">Hobbs at Event</p>
                  <p className="font-medium">{log.hobbs_at_event}</p>
                </div>
              )}
              {log.tach_at_event && (
                <div>
                  <p className="text-sm text-muted-foreground">Tach at Event</p>
                  <p className="font-medium">{log.tach_at_event}</p>
                </div>
              )}
              {log.airframe_total_time && (
                <div>
                  <p className="text-sm text-muted-foreground">Airframe Total Time</p>
                  <p className="font-medium">{log.airframe_total_time}</p>
                </div>
              )}
              {log.engine_total_time && (
                <div>
                  <p className="text-sm text-muted-foreground">Engine Total Time</p>
                  <p className="font-medium">{log.engine_total_time}</p>
                </div>
              )}
              {log.prop_total_time && (
                <div>
                  <p className="text-sm text-muted-foreground">Prop Total Time</p>
                  <p className="font-medium">{log.prop_total_time}</p>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {readCompressions((log as any).cylinder_compressions) && (
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Cylinder Compression</CardTitle>
            </CardHeader>
            <CardContent>
              <CompressionReadings readings={readCompressions((log as any).cylinder_compressions)!} threshold={selectedAircraft?.compression_warning_threshold ?? 60} />
            </CardContent>
          </Card>
        )}

        {/* Shop communication */}
        <ShopDocumentsCard log={log} />

        {/* Linked Compliance Entries */}
        {complianceEntries.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <FileCheck className="h-5 w-5" />
                Linked Directive Compliance
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {complianceEntries.map((entry) => (
                <div key={entry.id} className="border rounded-lg p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-medium">{entry.directive?.directive_code}</p>
                      <p className="text-sm text-muted-foreground">{entry.directive?.title}</p>
                    </div>
                    <Badge variant={entry.compliance_status === "Complied" ? "default" : "secondary"}>
                      {entry.compliance_status}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-2 gap-4 text-sm">
                    <div>
                      <p className="text-muted-foreground">Compliance Date</p>
                      <p className="font-medium">{format(parseLocalDate(entry.compliance_date), "MMM dd, yyyy")}</p>
                    </div>
                    {entry.counter_type && entry.counter_value && (
                      <div>
                        <p className="text-muted-foreground">{entry.counter_type}</p>
                        <p className="font-medium">{entry.counter_value}</p>
                      </div>
                    )}
                  </div>
                  {entry.owner_notes && (
                    <div className="text-sm">
                      <p className="text-muted-foreground">Notes</p>
                      <p>{entry.owner_notes}</p>
                    </div>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        {/* Compliance */}
        {log.has_compliance_item && (
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Compliance Information</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <div>
                <p className="text-sm text-muted-foreground">Compliance Type</p>
                <p className="font-medium">{log.compliance_type}</p>
              </div>
              {log.compliance_reference && (
                <div>
                  <p className="text-sm text-muted-foreground">Reference</p>
                  <p className="font-medium">{log.compliance_reference}</p>
                </div>
              )}
              <div>
                <p className="text-sm text-muted-foreground">Recurring</p>
                <p className="font-medium">{log.recurring_compliance ? "Yes" : "No"}</p>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Next-Due Tracking */}
        {log.is_recurring_task && (
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Next-Due Tracking</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-sm text-muted-foreground">Interval Type</p>
                <p className="font-medium">{log.interval_type}</p>
              </div>
              {log.interval_hours && (
                <div>
                  <p className="text-sm text-muted-foreground">Interval Hours</p>
                  <p className="font-medium">{log.interval_hours}</p>
                </div>
              )}
              {log.interval_months && (
                <div>
                  <p className="text-sm text-muted-foreground">Interval Months</p>
                  <p className="font-medium">{log.interval_months}</p>
                </div>
              )}
              {log.next_due_hours && (
                <div>
                  <p className="text-sm text-muted-foreground">Next Due Hours</p>
                  <p className="font-medium">{log.next_due_hours}</p>
                </div>
              )}
              {log.next_due_date && (
                <div>
                  <p className="text-sm text-muted-foreground">Next Due Date</p>
                  <p className="font-medium">{format(parseLocalDate(log.next_due_date), "MMM dd, yyyy")}</p>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* Performed By */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Performed By</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <div>
              <p className="text-sm text-muted-foreground">Type</p>
              <p className="font-medium">{log.performed_by_type}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Name</p>
              <p className="font-medium">{log.performed_by_name}</p>
            </div>
            {log.organization && (
              <div>
                <p className="text-sm text-muted-foreground">Organization</p>
                <p className="font-medium">{log.organization}</p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Cost Information */}
        {(log.parts_cost || log.labor_cost || log.other_cost || log.total_cost) && (
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Cost Information</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {log.parts_cost && (
                <div>
                  <p className="text-sm text-muted-foreground">Parts Cost</p>
                  <p className="font-medium">{formatCurrency(log.parts_cost, userCurrency)}</p>
                </div>
              )}
              {log.labor_cost && (
                <div>
                  <p className="text-sm text-muted-foreground">Labor Cost</p>
                  <p className="font-medium">{formatCurrency(log.labor_cost, userCurrency)}</p>
                </div>
              )}
              {log.other_cost && (
                <div>
                  <p className="text-sm text-muted-foreground">Other Cost</p>
                  <p className="font-medium">{formatCurrency(log.other_cost, userCurrency)}</p>
                </div>
              )}
              {log.total_cost && (
                <div>
                  <p className="text-sm text-muted-foreground">Total Cost</p>
                  <p className="font-medium">{formatCurrency(log.total_cost, userCurrency)}</p>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* Attachments */}
        {log.attachment_urls && log.attachment_urls.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Attachments</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-2">
                {log.attachment_urls.map((attachment: { url: string; description?: string }, index: number) => (
                  <li key={index}>
                    <a
                      href={attachment.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary hover:underline text-sm font-medium"
                    >
                      {attachment.description || attachment.url}
                    </a>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )}

        {/* Internal Notes */}
        {log.internal_notes && (
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Internal Notes</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="whitespace-pre-wrap">{log.internal_notes}</p>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
};

export default MaintenanceLogDetail;
