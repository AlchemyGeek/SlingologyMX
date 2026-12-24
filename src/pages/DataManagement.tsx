import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { User } from "@supabase/supabase-js";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { ArrowLeft, Download, Upload, FileJson, Check, AlertTriangle, Loader2, FileSpreadsheet, Plane } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import ExcelJS from "exceljs";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { notificationCompletionPatch, transactionStatusPatch } from "@/lib/restoreStatus";
import { useAircraft } from "@/contexts/AircraftContext";
import { 
  ExportData, 
  CURRENT_SCHEMA_VERSION, 
  migrateToCurrentVersion, 
  getVersionInfo 
} from "@/lib/schemaMigrations";
import {
  BACKUP_TABLES,
  backupTableLabels,
  countBackupRecords,
  emptyRecordCounts,
  totalRecords,
  type BackupTableKey,
  sanitizeBackupRecords,
  type RecordCounts,
  type UnrecognizedTable,
} from "@/lib/backupTables";
import { fetchBackupTables } from "@/lib/backupData";

const tableDisplayNames = backupTableLabels;

const DataManagement = () => {
  const navigate = useNavigate();
  const { aircraft, selectedAircraft, selectAircraft } = useAircraft();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [importing, setImporting] = useState(false);
  const [exportCounts, setExportCounts] = useState<RecordCounts | null>(null);
  const [importCounts, setImportCounts] = useState<RecordCounts | null>(null);
  const [importPreview, setImportPreview] = useState<ExportData | null>(null);
  const [unrecognizedTables, setUnrecognizedTables] = useState<UnrecognizedTable[]>([]);
  const [showImportConfirm, setShowImportConfirm] = useState(false);
  const [importResult, setImportResult] = useState<{ inserted: RecordCounts; skipped: RecordCounts; failed: RecordCounts; updated: RecordCounts } | null>(null);
  const [activeTab, setActiveTab] = useState("export");
  const [selectedAircraftId, setSelectedAircraftId] = useState<string>(selectedAircraft?.id || "");
  
  // Progress tracking
  const [importProgress, setImportProgress] = useState<{
    currentTable: string;
    currentIndex: number;
    totalInTable: number;
    tablesCompleted: number;
    totalTables: number;
  } | null>(null);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null);
      if (!session) {
        navigate("/auth");
      }
    });

    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
      setLoading(false);
      if (!session) {
        navigate("/auth");
      }
    });

    return () => subscription.unsubscribe();
  }, [navigate]);

  // Sync selectedAircraftId with selectedAircraft when it changes
  useEffect(() => {
    if (selectedAircraft?.id && !selectedAircraftId) {
      setSelectedAircraftId(selectedAircraft.id);
    }
  }, [selectedAircraft, selectedAircraftId]);

  const currentAircraft = aircraft.find(a => a.id === selectedAircraftId);

  const handleExport = async () => {
    if (!user?.id || !selectedAircraftId) return;

    setExporting(true);
    try {
      // Every record of every kind in the shared backup list, for the selected aircraft
      const fetched = await fetchBackupTables(user.id, selectedAircraftId);

      // Remove the owner id (replaced on import) and share-link secrets
      const sanitizeRecords = sanitizeBackupRecords;

      // Fetch aircraft identity (registration, model, serial number)
      const { data: aircraftRow } = await supabase
        .from("aircraft")
        .select("registration, model_make, serial_number, link_hobbs_to_tach, engine_overhaul_tach, engine_overhaul_hours, engine_overhaul_date, prop_overhaul_tach, prop_overhaul_hours, prop_overhaul_date, cylinder_count, compression_warning_threshold")
        .eq("id", selectedAircraftId)
        .single();

      const exportData: ExportData = {
        version: CURRENT_SCHEMA_VERSION,
        exportDate: new Date().toISOString(),
        aircraft: aircraftRow
          ? {
              registration: aircraftRow.registration,
              model_make: aircraftRow.model_make,
              serial_number: aircraftRow.serial_number,
              link_hobbs_to_tach: aircraftRow.link_hobbs_to_tach,
              engine_overhaul_tach: aircraftRow.engine_overhaul_tach,
              engine_overhaul_hours: aircraftRow.engine_overhaul_hours,
              engine_overhaul_date: aircraftRow.engine_overhaul_date,
              prop_overhaul_tach: aircraftRow.prop_overhaul_tach,
              prop_overhaul_hours: aircraftRow.prop_overhaul_hours,
              prop_overhaul_date: aircraftRow.prop_overhaul_date,
              cylinder_count: aircraftRow.cylinder_count,
              compression_warning_threshold: aircraftRow.compression_warning_threshold,
}
          : null,
        tables: Object.fromEntries(
          BACKUP_TABLES.map((t) => [t.key, sanitizeRecords(fetched[t.key])]),
        ) as ExportData["tables"],
      };

      // Set counts for display
      setExportCounts(countBackupRecords(exportData.tables));

      // Download file
      const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const aircraftReg = currentAircraft?.registration || "aircraft";
      a.download = `slingologymx-${aircraftReg}-export-${new Date().toISOString().split("T")[0]}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      toast.success("Data exported successfully!");
    } catch (error) {
      console.error("Export error:", error);
      toast.error("Failed to export data");
    } finally {
      setExporting(false);
    }
  };

  const handleExportExcel = async () => {
    if (!user?.id || !selectedAircraftId) return;

    setExportingExcel(true);
    try {
      // Same record list and fetch as the JSON backup
      const fetched = await fetchBackupTables(user.id, selectedAircraftId);
      const countersRes = { data: fetched.aircraft_counters };
      const counterHistoryRes = { data: fetched.aircraft_counter_history };
      const subscriptionsRes = { data: fetched.subscriptions };
      const notificationsRes = { data: fetched.notifications };
      const maintenanceLogsRes = { data: fetched.maintenance_logs };
      const directivesRes = { data: fetched.directives };
      const directiveStatusRes = { data: fetched.aircraft_directive_status };
      const directiveHistoryRes = { data: fetched.directive_history };
      const complianceRes = { data: fetched.maintenance_directive_compliance };
      const equipmentRes = { data: fetched.equipment };
      const transactionsRes = { data: fetched.transactions };
      const reservesRes = { data: fetched.reserves };
      const oilSamplesRes = { data: fetched.oil_analysis_samples };

      // Helper to create human-readable ID from UUID and created_at date
      const createHumanId = (prefix: string, id: string, createdAt: string, index: number): string => {
        const date = new Date(createdAt);
        const dateStr = `${String(date.getFullYear()).slice(-2)}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
        return `${prefix}-${dateStr}-${String(index + 1).padStart(3, '0')}`;
      };

      // Build ID mappings for all tables (UUID -> human-readable)
      const idMaps: Record<string, Record<string, string>> = {
        counters: {},
        counterHistory: {},
        subscriptions: {},
        notifications: {},
        maintenanceLogs: {},
        directives: {},
        directiveStatus: {},
        directiveHistory: {},
        compliance: {},
        equipment: {},
        transactions: {},
        reserves: {},
        oilSamples: {},
        shopDocuments: {},
      };

      // Sort records by created_at for consistent numbering and build mappings
      const sortByCreated = (a: any, b: any) => 
        new Date(a.created_at || a.change_date || 0).getTime() - new Date(b.created_at || b.change_date || 0).getTime();

      const counters = (countersRes.data || []).sort(sortByCreated);
      const counterHistory = (counterHistoryRes.data || []).sort(sortByCreated);
      const subscriptions = (subscriptionsRes.data || []).sort(sortByCreated);
      const notifications = (notificationsRes.data || []).sort(sortByCreated);
      const maintenanceLogs = (maintenanceLogsRes.data || []).sort(sortByCreated);
      const directives = (directivesRes.data || []).sort(sortByCreated);
      const directiveStatus = (directiveStatusRes.data || []).sort(sortByCreated);
      const directiveHistory = (directiveHistoryRes.data || []).sort(sortByCreated);
      const compliance = (complianceRes.data || []).sort(sortByCreated);
      const equipment = (equipmentRes.data || []).sort(sortByCreated);
      const transactions = (transactionsRes.data || []).sort(sortByCreated);
      const reserves = (reservesRes.data || []).sort(sortByCreated);
      const oilSamples = (oilSamplesRes.data || []).sort(sortByCreated);
      const shopDocuments = [...fetched.maintenance_documents].sort(sortByCreated);
      const shopComments = [...fetched.maintenance_document_comments].sort(sortByCreated);

      // Build ID maps
      counters.forEach((r, i) => { idMaps.counters[r.id] = createHumanId("CTR", r.id, r.created_at, i); });
      counterHistory.forEach((r, i) => { idMaps.counterHistory[r.id] = createHumanId("CHI", r.id, r.change_date || r.created_at, i); });
      subscriptions.forEach((r, i) => { idMaps.subscriptions[r.id] = createHumanId("SUB", r.id, r.created_at, i); });
      notifications.forEach((r, i) => { idMaps.notifications[r.id] = createHumanId("NTF", r.id, r.created_at, i); });
      maintenanceLogs.forEach((r, i) => { idMaps.maintenanceLogs[r.id] = createHumanId("MNT", r.id, r.created_at, i); });
      directives.forEach((r, i) => { idMaps.directives[r.id] = createHumanId("DIR", r.id, r.created_at, i); });
      directiveStatus.forEach((r, i) => { idMaps.directiveStatus[r.id] = createHumanId("ADS", r.id, r.created_at, i); });
      directiveHistory.forEach((r, i) => { idMaps.directiveHistory[r.id] = createHumanId("DHI", r.id, r.created_at, i); });
      compliance.forEach((r, i) => { idMaps.compliance[r.id] = createHumanId("CMP", r.id, r.created_at, i); });
      equipment.forEach((r, i) => { idMaps.equipment[r.id] = createHumanId("EQP", r.id, r.created_at, i); });
      transactions.forEach((r, i) => { idMaps.transactions[r.id] = createHumanId("TXN", r.id, r.created_at, i); });
      reserves.forEach((r, i) => { idMaps.reserves[r.id] = createHumanId("RSV", r.id, r.created_at, i); });

      oilSamples.forEach((r, i) => { idMaps.oilSamples[r.id] = createHumanId("OIL", r.id, r.created_at, i); });
      shopDocuments.forEach((r, i) => { idMaps.shopDocuments[r.id] = createHumanId("DOC", r.id, r.created_at, i); });

      // Transform records: replace UUIDs with human-readable IDs
      const transformRecord = (record: any, ownIdMap: Record<string, string>) => {
        const { user_id, ...rest } = record;
        const transformed: any = { ...rest };
        // Spreadsheet-friendly compression readings, e.g. "72/80, 74/80"
        if (Array.isArray(transformed.cylinder_compressions)) {
          transformed.cylinder_compressions = transformed.cylinder_compressions.map((n: number) => `${String(n).padStart(2, "0")}/80`).join(", ");
        }

        // Replace own ID
        if (transformed.id && ownIdMap[transformed.id]) {
          transformed.id = ownIdMap[transformed.id];
        }

        // Replace foreign key references
        if (transformed.directive_id && idMaps.directives[transformed.directive_id]) {
          transformed.directive_id = idMaps.directives[transformed.directive_id];
        }
        if (transformed.subscription_id && idMaps.subscriptions[transformed.subscription_id]) {
          transformed.subscription_id = idMaps.subscriptions[transformed.subscription_id];
        }
        if (transformed.maintenance_log_id && idMaps.maintenanceLogs[transformed.maintenance_log_id]) {
          transformed.maintenance_log_id = idMaps.maintenanceLogs[transformed.maintenance_log_id];
        }
        if (transformed.equipment_id && idMaps.equipment[transformed.equipment_id]) {
          transformed.equipment_id = idMaps.equipment[transformed.equipment_id];
        }
        if (transformed.maintenance_log_id && idMaps.maintenanceLogs[transformed.maintenance_log_id]) {
          transformed.maintenance_log_id = idMaps.maintenanceLogs[transformed.maintenance_log_id];
        }
        if (transformed.reference_id && idMaps.subscriptions[transformed.reference_id]) {
          transformed.reference_id = idMaps.subscriptions[transformed.reference_id];
        }
        if (transformed.reference_id && idMaps.maintenanceLogs[transformed.reference_id]) {
          transformed.reference_id = idMaps.maintenanceLogs[transformed.reference_id];
        }

        return transformed;
      };

      const tables = {
        "Aircraft Counters": counters.map(r => transformRecord(r, idMaps.counters)),
        "Counter History": counterHistory.map(r => transformRecord(r, idMaps.counterHistory)),
        "Subscriptions": subscriptions.map(r => transformRecord(r, idMaps.subscriptions)),
        "Notifications": notifications.map(r => transformRecord(r, idMaps.notifications)),
        "Maintenance Logs": maintenanceLogs.map(r => transformRecord(r, idMaps.maintenanceLogs)),
        "Directives": directives.map(r => transformRecord(r, idMaps.directives)),
        "Directive Status": directiveStatus.map(r => transformRecord(r, idMaps.directiveStatus)),
        "Directive History": directiveHistory.map(r => transformRecord(r, idMaps.directiveHistory)),
        "Compliance Records": compliance.map(r => transformRecord(r, idMaps.compliance)),
        "Equipment": equipment.map(r => transformRecord(r, idMaps.equipment)),
        "Transactions": transactions.map(r => transformRecord(r, idMaps.transactions)),
        "Reserves": reserves.map(r => transformRecord(r, idMaps.reserves)),
        "Oil Analysis Samples": oilSamples.map(r => transformRecord(r, idMaps.oilSamples)),
        // A spreadsheet cell holds about 32,000 characters; the JSON backup keeps the full text
        "Shop Documents": shopDocuments.map(r => ({
          id: idMaps.shopDocuments[r.id],
          maintenance_log_id: idMaps.maintenanceLogs[r.maintenance_log_id] ?? r.maintenance_log_id,
          title: r.title,
          content: String(r.content ?? "").slice(0, 32000),
          shared: r.share_enabled,
          created_at: r.created_at,
          updated_at: r.updated_at,
        })),
        "Shop Comments": shopComments.map(r => ({
          document_id: idMaps.shopDocuments[r.document_id] ?? r.document_id,
          section: r.section_heading ?? (r.section_id ? r.section_id : "Whole document"),
          is_reply: !!r.parent_id,
          author_name: r.author_name,
          from_owner: r.reviewer_id === null,
          body: r.body,
          status: r.parent_id ? "" : r.status,
          resolution_note: r.resolution_note ?? "",
          created_at: r.created_at,
        })),
      };

      // Create workbook with separate worksheets
      const workbook = new ExcelJS.Workbook();
      
      Object.entries(tables).forEach(([sheetName, data]) => {
        const worksheet = workbook.addWorksheet(sheetName);
        if (data.length > 0) {
          worksheet.columns = Object.keys(data[0]).map(key => ({ header: key, key }));
          data.forEach(row => worksheet.addRow(row));
        }
      });

      // Download file
      const aircraftReg = currentAircraft?.registration || "aircraft";
      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `slingologymx-${aircraftReg}-export-${new Date().toISOString().split("T")[0]}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);

      toast.success("Excel file exported successfully!");
    } catch (error) {
      console.error("Excel export error:", error);
      toast.error("Failed to export Excel file");
    } finally {
      setExportingExcel(false);
    }
  };

  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const rawData = JSON.parse(e.target?.result as string);
        
        // Run migration system
        const migrationResult = migrateToCurrentVersion(rawData);
        
        if (!migrationResult.success) {
          toast.error(migrationResult.error || "Invalid file format");
          return;
        }
        
        const data = migrationResult.data!;
        
        // Show migration info if any migrations were applied
        if (migrationResult.migrationsApplied.length > 0) {
          const versionInfo = getVersionInfo(rawData.version);
          if (versionInfo.requiresMigration) {
            toast.info(`File migrated from v${rawData.version} to v${CURRENT_SCHEMA_VERSION}`);
          }
          console.log("Migrations applied:", migrationResult.migrationsApplied);
        }

        setImportPreview(data);
        
        setImportCounts(countBackupRecords(data.tables));
        setUnrecognizedTables(migrationResult.unrecognizedTables ?? []);
        setImportResult(null);
      } catch (error) {
        console.error("Parse error:", error);
        toast.error("Failed to parse file");
      }
    };
    reader.readAsText(file);
  };

  const handleImport = async () => {
    if (!user?.id || !importPreview || !selectedAircraftId) return;

    setImporting(true);
    setShowImportConfirm(false);
    setImportProgress(null);
    setImportResult(null);

    try {
      const inserted = emptyRecordCounts();
      const skipped = emptyRecordCounts();
      const failed = emptyRecordCounts();
      // Existing records brought up to date from the file; they are also counted as already present
      const updated = emptyRecordCounts();

      // ID mapping for cross-user imports (old ID -> new ID)
      const idMap: Record<string, string> = {};

      // Helper to generate new UUID
      const generateId = () => crypto.randomUUID();

      // Helper to update progress
      const updateProgress = (tableName: string, index: number, total: number, tableIndex: number) => {
        setImportProgress({
          currentTable: tableDisplayNames[tableName] || tableName,
          currentIndex: index + 1,
          totalInTable: total,
          tablesCompleted: tableIndex,
          totalTables: BACKUP_TABLES.length,
        });
      };

      // One restore step per kind in the shared backup list. Each checks for an existing
      // record first, then inserts with fresh ids and remapped links.
      const restore: Record<BackupTableKey, (rows: any[], tableIndex: number) => Promise<void>> = {
        equipment: async (equipmentData, tableIndex) => {
      for (let i = 0; i < equipmentData.length; i++) {
        const record = equipmentData[i];
        updateProgress("equipment", i, equipmentData.length, tableIndex);
        
        // Check for duplicate based on name within same aircraft
        const { data: existing } = await supabase
          .from("equipment")
          .select("id")
          .eq("user_id", user.id)
          .eq("aircraft_id", selectedAircraftId)
          .eq("name", record.name)
          .maybeSingle();

        if (existing) {
          idMap[record.id] = existing.id;
          skipped.equipment++;
        } else {
          const newId = generateId();
          const { id: _oldId, aircraft_id: _oldAircraftId, ...recordWithoutId } = record;
          const { error } = await supabase
            .from("equipment")
            .insert({ ...recordWithoutId, id: newId, user_id: user.id, aircraft_id: selectedAircraftId });
          if (!error) {
            idMap[record.id] = newId;
            inserted.equipment++;
          } else {
            console.error("Insert equipment error:", error);
            failed.equipment++;
          }
        }
      }
        },

        aircraft_counters: async (countersData, tableIndex) => {
      for (let i = 0; i < countersData.length; i++) {
        const record = countersData[i];
        updateProgress("aircraft_counters", i, countersData.length, tableIndex);
        
        const { data: existing } = await supabase
          .from("aircraft_counters")
          .select("id")
          .eq("user_id", user.id)
          .eq("aircraft_id", selectedAircraftId)
          .maybeSingle();

        if (existing) {
          const { id: _oldId, aircraft_id: _oldAircraftId, ...recordWithoutId } = record;
          await supabase
            .from("aircraft_counters")
            .update({ ...recordWithoutId })
            .eq("id", existing.id);
          idMap[record.id] = existing.id;
          skipped.aircraft_counters++;
        } else {
          const newId = generateId();
          const { id: _oldId, aircraft_id: _oldAircraftId, ...recordWithoutId } = record;
          const { error } = await supabase
            .from("aircraft_counters")
            .insert({ ...recordWithoutId, id: newId, user_id: user.id, aircraft_id: selectedAircraftId });
          if (!error) {
            idMap[record.id] = newId;
            inserted.aircraft_counters++;
          } else {
            console.error("Insert aircraft_counters error:", error);
            failed.aircraft_counters++;
          }
        }
      }

      // Restore counter settings (Hobbs link, overhaul baselines) onto the selected aircraft
      if (importPreview.aircraft && importPreview.aircraft.link_hobbs_to_tach !== undefined) {
        const a = importPreview.aircraft;
        await supabase
          .from("aircraft")
          .update({
            link_hobbs_to_tach: !!a.link_hobbs_to_tach,
            engine_overhaul_tach: a.engine_overhaul_tach ?? null,
            engine_overhaul_hours: a.engine_overhaul_hours ?? 0,
            engine_overhaul_date: a.engine_overhaul_date ?? null,
            prop_overhaul_tach: a.prop_overhaul_tach ?? null,
            prop_overhaul_hours: a.prop_overhaul_hours ?? 0,
            prop_overhaul_date: a.prop_overhaul_date ?? null,
            cylinder_count: a.cylinder_count ?? 4,
            compression_warning_threshold: a.compression_warning_threshold ?? 60,
          })
          .eq("id", selectedAircraftId);
      }
        },

        aircraft_counter_history: async (counterHistoryData, tableIndex) => {
      for (let i = 0; i < counterHistoryData.length; i++) {
        const record = counterHistoryData[i];
        updateProgress("aircraft_counter_history", i, counterHistoryData.length, tableIndex);
        
        // Check for duplicate based on change_date and source
        const { data: existing } = await supabase
          .from("aircraft_counter_history")
          .select("id")
          .eq("user_id", user.id)
          .eq("aircraft_id", selectedAircraftId)
          .eq("change_date", record.change_date)
          .eq("source", record.source)
          .maybeSingle();

        if (existing) {
          idMap[record.id] = existing.id;
          skipped.aircraft_counter_history++;
        } else {
          const newId = generateId();
          const { id: _oldId, aircraft_id: _oldAircraftId, ...recordWithoutId } = record;
          const { error } = await supabase
            .from("aircraft_counter_history")
            .insert({ ...recordWithoutId, id: newId, user_id: user.id, aircraft_id: selectedAircraftId });
          if (!error) {
            idMap[record.id] = newId;
            inserted.aircraft_counter_history++;
          } else {
            console.error("Insert aircraft_counter_history error:", error);
            failed.aircraft_counter_history++;
          }
        }
      }
        },

        subscriptions: async (subscriptionsData, tableIndex) => {
      for (let i = 0; i < subscriptionsData.length; i++) {
        const record = subscriptionsData[i];
        updateProgress("subscriptions", i, subscriptionsData.length, tableIndex);
        
        // Check for duplicate based on subscription_name within same aircraft
        const { data: existing } = await supabase
          .from("subscriptions")
          .select("id")
          .eq("user_id", user.id)
          .eq("aircraft_id", selectedAircraftId)
          .eq("subscription_name", record.subscription_name)
          .maybeSingle();

        if (existing) {
          idMap[record.id] = existing.id;
          skipped.subscriptions++;
        } else {
          const newId = generateId();
          const { id: _oldId, aircraft_id: _oldAircraftId, ...recordWithoutId } = record;
          const { error } = await supabase
            .from("subscriptions")
            .insert({ ...recordWithoutId, id: newId, user_id: user.id, aircraft_id: selectedAircraftId });
          if (!error) {
            idMap[record.id] = newId;
            inserted.subscriptions++;
          } else {
            console.error("Insert subscriptions error:", error);
            failed.subscriptions++;
          }
        }
      }
        },

        directives: async (directivesData, tableIndex) => {
      for (let i = 0; i < directivesData.length; i++) {
        const record = directivesData[i];
        updateProgress("directives", i, directivesData.length, tableIndex);
        
        // Check for duplicate based on directive_code within same aircraft
        const { data: existing } = await supabase
          .from("directives")
          .select("id")
          .eq("user_id", user.id)
          .eq("aircraft_id", selectedAircraftId)
          .eq("directive_code", record.directive_code)
          .maybeSingle();

        if (existing) {
          idMap[record.id] = existing.id;
          skipped.directives++;
        } else {
          const newId = generateId();
          const { id: _oldId, aircraft_id: _oldAircraftId, equipment_id, ...recordWithoutId } = record;
          const mappedEquipmentId = equipment_id ? (idMap[equipment_id] || null) : null;
          const { error } = await supabase
            .from("directives")
            .insert({ ...recordWithoutId, id: newId, user_id: user.id, aircraft_id: selectedAircraftId, equipment_id: mappedEquipmentId });
          if (!error) {
            idMap[record.id] = newId;
            inserted.directives++;
          } else {
            console.error("Insert directives error:", error);
            failed.directives++;
          }
        }
      }
        },

        maintenance_logs: async (maintenanceLogsData, tableIndex) => {
      for (let i = 0; i < maintenanceLogsData.length; i++) {
        const record = maintenanceLogsData[i];
        updateProgress("maintenance_logs", i, maintenanceLogsData.length, tableIndex);
        
        // Check for duplicate based on entry_title and date_started within same aircraft
        const { data: existing } = await supabase
          .from("maintenance_logs")
          .select("id")
          .eq("user_id", user.id)
          .eq("aircraft_id", selectedAircraftId)
          .eq("entry_title", record.entry_title)
          .eq("date_started", record.date_started)
          .maybeSingle();

        if (existing) {
          idMap[record.id] = existing.id;
          skipped.maintenance_logs++;
        } else {
          const newId = generateId();
          const { id: _oldId, aircraft_id: _oldAircraftId, ...recordWithoutId } = record;
          const { error } = await supabase
            .from("maintenance_logs")
            .insert({ ...recordWithoutId, id: newId, user_id: user.id, aircraft_id: selectedAircraftId });
          if (!error) {
            idMap[record.id] = newId;
            inserted.maintenance_logs++;
          } else {
            console.error("Insert maintenance_logs error:", error);
            failed.maintenance_logs++;
          }
        }
      }
        },

        notifications: async (notificationsData, tableIndex) => {
      for (let i = 0; i < notificationsData.length; i++) {
        const record = notificationsData[i];
        updateProgress("notifications", i, notificationsData.length, tableIndex);
        
        // Check for duplicate based on description, initial_date, type within same aircraft
        const { data: existing } = await supabase
          .from("notifications")
          .select("id, is_completed")
          .eq("user_id", user.id)
          .eq("aircraft_id", selectedAircraftId)
          .eq("description", record.description)
          .eq("initial_date", record.initial_date)
          .eq("type", record.type)
          .maybeSingle();

        if (existing) {
          idMap[record.id] = existing.id;
          skipped.notifications++;
          const patch = notificationCompletionPatch(existing, record);
          if (patch) {
            const { error } = await supabase.from("notifications").update(patch).eq("id", existing.id);
            if (error) console.error("Update notifications error:", error);
            else updated.notifications++;
          }
        } else {
          const newId = generateId();
          const { id: _oldId, aircraft_id: _oldAircraftId, subscription_id, directive_id, maintenance_log_id, equipment_id, ...recordWithoutId } = record;
          
          const mappedRecord = {
            ...recordWithoutId,
            id: newId,
            user_id: user.id,
            aircraft_id: selectedAircraftId,
            subscription_id: subscription_id ? (idMap[subscription_id] || null) : null,
            directive_id: directive_id ? (idMap[directive_id] || null) : null,
            maintenance_log_id: maintenance_log_id ? (idMap[maintenance_log_id] || null) : null,
            equipment_id: equipment_id ? (idMap[equipment_id] || null) : null,
          };

          const { error } = await supabase
            .from("notifications")
            .insert(mappedRecord);
          if (!error) {
            idMap[record.id] = newId;
            inserted.notifications++;
          } else {
            console.error("Insert notifications error:", error);
            failed.notifications++;
          }
        }
      }
        },

        aircraft_directive_status: async (directiveStatusData, tableIndex) => {
      for (let i = 0; i < directiveStatusData.length; i++) {
        const record = directiveStatusData[i];
        updateProgress("aircraft_directive_status", i, directiveStatusData.length, tableIndex);
        
        const { id: _oldId, aircraft_id: _oldAircraftId, directive_id, ...recordWithoutId } = record;
        const mappedDirectiveId = directive_id ? idMap[directive_id] : null;
        
        if (!mappedDirectiveId) {
          console.error("Directive not found for aircraft_directive_status:", directive_id);
          skipped.aircraft_directive_status++;
          continue;
        }

        // Check for duplicate based on directive_id within same aircraft
        const { data: existing } = await supabase
          .from("aircraft_directive_status")
          .select("id")
          .eq("user_id", user.id)
          .eq("aircraft_id", selectedAircraftId)
          .eq("directive_id", mappedDirectiveId)
          .maybeSingle();

        if (existing) {
          idMap[record.id] = existing.id;
          skipped.aircraft_directive_status++;
        } else {
          const newId = generateId();
          const { error } = await supabase
            .from("aircraft_directive_status")
            .insert({ ...recordWithoutId, id: newId, user_id: user.id, aircraft_id: selectedAircraftId, directive_id: mappedDirectiveId });
          if (!error) {
            idMap[record.id] = newId;
            inserted.aircraft_directive_status++;
          } else {
            console.error("Insert aircraft_directive_status error:", error);
            failed.aircraft_directive_status++;
          }
        }
      }
        },

        directive_history: async (directiveHistoryData, tableIndex) => {
      for (let i = 0; i < directiveHistoryData.length; i++) {
        const record = directiveHistoryData[i];
        updateProgress("directive_history", i, directiveHistoryData.length, tableIndex);
        
        // Check for duplicate based on directive_code, action_type, created_at within same aircraft
        const { data: existing } = await supabase
          .from("directive_history")
          .select("id")
          .eq("user_id", user.id)
          .eq("aircraft_id", selectedAircraftId)
          .eq("directive_code", record.directive_code)
          .eq("action_type", record.action_type)
          .eq("created_at", record.created_at)
          .maybeSingle();

        if (existing) {
          idMap[record.id] = existing.id;
          skipped.directive_history++;
        } else {
          const newId = generateId();
          const { id: _oldId, aircraft_id: _oldAircraftId, directive_id, ...recordWithoutId } = record;
          const mappedDirectiveId = directive_id ? (idMap[directive_id] || null) : null;

          const { error } = await supabase
            .from("directive_history")
            .insert({ ...recordWithoutId, id: newId, user_id: user.id, aircraft_id: selectedAircraftId, directive_id: mappedDirectiveId });
          if (!error) {
            idMap[record.id] = newId;
            inserted.directive_history++;
          } else {
            console.error("Insert directive_history error:", error);
            failed.directive_history++;
          }
        }
      }
        },

        maintenance_directive_compliance: async (complianceData, tableIndex) => {
      for (let i = 0; i < complianceData.length; i++) {
        const record = complianceData[i];
        updateProgress("maintenance_directive_compliance", i, complianceData.length, tableIndex);
        
        const { id: _oldId, aircraft_id: _oldAircraftId, directive_id, maintenance_log_id, ...recordWithoutId } = record;
        const mappedDirectiveId = directive_id ? idMap[directive_id] : null;
        const mappedMaintenanceLogId = maintenance_log_id ? (idMap[maintenance_log_id] || null) : null;

        if (!mappedDirectiveId) {
          console.error("Directive not found for compliance:", directive_id);
          skipped.maintenance_directive_compliance++;
          continue;
        }

        // Check for duplicate based on directive_id and compliance_date within same aircraft
        const { data: existing } = await supabase
          .from("maintenance_directive_compliance")
          .select("id")
          .eq("user_id", user.id)
          .eq("aircraft_id", selectedAircraftId)
          .eq("directive_id", mappedDirectiveId)
          .eq("compliance_date", record.compliance_date)
          .maybeSingle();

        if (existing) {
          idMap[record.id] = existing.id;
          skipped.maintenance_directive_compliance++;
        } else {
          const newId = generateId();
          const { error } = await supabase
            .from("maintenance_directive_compliance")
            .insert({ 
              ...recordWithoutId, 
              id: newId, 
              user_id: user.id, 
              aircraft_id: selectedAircraftId,
              directive_id: mappedDirectiveId,
              maintenance_log_id: mappedMaintenanceLogId 
            });
          if (!error) {
            idMap[record.id] = newId;
            inserted.maintenance_directive_compliance++;
          } else {
            console.error("Insert maintenance_directive_compliance error:", error);
            failed.maintenance_directive_compliance++;
          }
        }
      }
        },

        transactions: async (transactionsData, tableIndex) => {
      for (let i = 0; i < transactionsData.length; i++) {
        const record = transactionsData[i];
        updateProgress("transactions", i, transactionsData.length, tableIndex);
        
        // Check for duplicate: externally-imported records match on external_id
        // (unique per aircraft), others on title + transaction_date
        let existing: { id: string; status: string } | null = null;
        if (record.external_id) {
          const { data } = await supabase
            .from("transactions")
            .select("id, status")
            .eq("aircraft_id", selectedAircraftId)
            .eq("external_id", record.external_id)
            .maybeSingle();
          existing = data ?? null;
        }
        if (!existing) {
          const { data } = await supabase
            .from("transactions")
            .select("id, status")
            .eq("user_id", user.id)
            .eq("aircraft_id", selectedAircraftId)
            .eq("title", record.title)
            .eq("transaction_date", record.transaction_date)
            .maybeSingle();
          existing = data ?? null;
        }

        if (existing) {
          idMap[record.id] = existing.id;
          skipped.transactions++;
          const patch = transactionStatusPatch(existing, record);
          if (patch) {
            const { error } = await supabase.from("transactions").update(patch as any).eq("id", existing.id);
            if (error) console.error("Update transactions error:", error);
            else updated.transactions++;
          }
        } else {
          const newId = generateId();
          const { id: _oldId, aircraft_id: _oldAircraftId, reference_id, ...recordWithoutId } = record;
          
          // Map reference_id based on reference_type
          let mappedReferenceId = null;
          if (reference_id) {
            mappedReferenceId = idMap[reference_id] || null;
          }

          const { error } = await supabase
            .from("transactions")
            .insert({ 
              ...recordWithoutId, 
              id: newId, 
              user_id: user.id, 
              aircraft_id: selectedAircraftId,
              reference_id: mappedReferenceId 
            });
          if (!error) {
            idMap[record.id] = newId;
            inserted.transactions++;
          } else {
            console.error("Insert transactions error:", error);
            failed.transactions++;
          }
        }
      }
        },

        reserves: async (reservesData, tableIndex) => {
      for (let i = 0; i < reservesData.length; i++) {
        const record = reservesData[i];
        updateProgress("reserves", i, reservesData.length, tableIndex);
        
        // Check for duplicate based on title within same aircraft
        const { data: existing } = await supabase
          .from("reserves")
          .select("id")
          .eq("user_id", user.id)
          .eq("aircraft_id", selectedAircraftId)
          .eq("title", record.title)
          .maybeSingle();

        if (existing) {
          idMap[record.id] = existing.id;
          skipped.reserves++;
        } else {
          const newId = generateId();
          const { id: _oldId, aircraft_id: _oldAircraftId, equipment_id, maintenance_log_id, ...recordWithoutId } = record;
          
          // Map foreign keys
          const mappedEquipmentId = equipment_id ? (idMap[equipment_id] || null) : null;
          const mappedMaintenanceLogId = maintenance_log_id ? (idMap[maintenance_log_id] || null) : null;

          const { error } = await supabase
            .from("reserves")
            .insert({ 
              ...recordWithoutId, 
              id: newId, 
              user_id: user.id, 
              aircraft_id: selectedAircraftId,
              equipment_id: mappedEquipmentId,
              maintenance_log_id: mappedMaintenanceLogId 
            });
          if (!error) {
            idMap[record.id] = newId;
            inserted.reserves++;
          } else {
            console.error("Insert reserves error:", error);
            failed.reserves++;
          }
        }
      }
        },

        oil_analysis_samples: async (oilSamplesData, tableIndex) => {
      for (let i = 0; i < oilSamplesData.length; i++) {
        const record = oilSamplesData[i];
        updateProgress("oil_analysis_samples", i, oilSamplesData.length, tableIndex);
        let lookup = supabase.from("oil_analysis_samples").select("id")
          .eq("user_id", user.id).eq("aircraft_id", selectedAircraftId)
          .eq("sample_date", record.sample_date).ilike("lab_name", record.lab_name || "");
        lookup = record.lab_number
          ? lookup.ilike("lab_number", record.lab_number)
          : (record.hours_on_oil == null ? lookup.is("hours_on_oil", null) : lookup.eq("hours_on_oil", record.hours_on_oil)).eq("lab_number", "");
        const { data: matches, error: lookupError } = await lookup.limit(1);
        if (lookupError) throw lookupError;
        const existing = matches?.[0];
        if (existing) { idMap[record.id] = existing.id; skipped.oil_analysis_samples++; continue; }
        const { id, user_id, aircraft_id, maintenance_log_id, ...rest } = record;
        const newId = generateId();
        const { error } = await supabase.from("oil_analysis_samples").insert({ ...rest, id: newId,
          user_id: user.id, aircraft_id: selectedAircraftId,
          maintenance_log_id: maintenance_log_id ? idMap[maintenance_log_id] || null : null });
        if (error) throw error;
        idMap[id] = newId; inserted.oil_analysis_samples++;
      }
        },

        // Shop documents come back private: their share links are not in a backup, so
        // each restored document gets a new link that the owner turns on again.
        maintenance_documents: async (rows, tableIndex) => {
          for (let i = 0; i < rows.length; i++) {
            const record = rows[i];
            updateProgress("maintenance_documents", i, rows.length, tableIndex);
            const logId = idMap[record.maintenance_log_id];
            if (!logId) { failed.maintenance_documents++; continue; }
            const { data: matches, error: lookupError } = await supabase.from("maintenance_documents").select("id")
              .eq("user_id", user.id).eq("aircraft_id", selectedAircraftId)
              .eq("maintenance_log_id", logId).eq("title", record.title).limit(1);
            if (lookupError) throw lookupError;
            if (matches?.[0]) { idMap[record.id] = matches[0].id; skipped.maintenance_documents++; continue; }
            const { id, user_id, aircraft_id, maintenance_log_id, share_token, share_enabled, ...rest } = record;
            const newId = generateId();
            const { error } = await supabase.from("maintenance_documents").insert({
              ...rest, id: newId, user_id: user.id, aircraft_id: selectedAircraftId, maintenance_log_id: logId, share_enabled: false,
            });
            if (error) { console.error("Insert maintenance_documents error:", error); failed.maintenance_documents++; continue; }
            idMap[id] = newId; inserted.maintenance_documents++;
          }
        },

        maintenance_document_reviewers: async (rows, tableIndex) => {
          for (let i = 0; i < rows.length; i++) {
            const record = rows[i];
            updateProgress("maintenance_document_reviewers", i, rows.length, tableIndex);
            const documentId = idMap[record.document_id];
            if (!documentId) { failed.maintenance_document_reviewers++; continue; }
            const { data: matches, error: lookupError } = await supabase.from("maintenance_document_reviewers").select("id")
              .eq("document_id", documentId).eq("email", record.email).limit(1);
            if (lookupError) throw lookupError;
            if (matches?.[0]) { idMap[record.id] = matches[0].id; skipped.maintenance_document_reviewers++; continue; }
            const { id, user_id, aircraft_id, document_id, device_token_hashes, ...rest } = record;
            const newId = generateId();
            const { error } = await supabase.from("maintenance_document_reviewers").insert({
              ...rest, id: newId, user_id: user.id, aircraft_id: selectedAircraftId, document_id: documentId,
            });
            if (error) { console.error("Insert maintenance_document_reviewers error:", error); failed.maintenance_document_reviewers++; continue; }
            idMap[id] = newId; inserted.maintenance_document_reviewers++;
          }
        },

        maintenance_document_comments: async (rows, tableIndex) => {
          // Top-level comments first, so every reply finds the comment it answers
          const ordered = [...rows.filter((r) => !r.parent_id), ...rows.filter((r) => r.parent_id)];
          for (let i = 0; i < ordered.length; i++) {
            const record = ordered[i];
            updateProgress("maintenance_document_comments", i, ordered.length, tableIndex);
            const documentId = idMap[record.document_id];
            const parentId = record.parent_id ? idMap[record.parent_id] : null;
            if (!documentId || (record.parent_id && !parentId)) { failed.maintenance_document_comments++; continue; }
            const { data: matches, error: lookupError } = await supabase.from("maintenance_document_comments").select("id")
              .eq("document_id", documentId).eq("created_at", record.created_at)
              .eq("author_name", record.author_name).limit(1);
            if (lookupError) throw lookupError;
            if (matches?.[0]) { idMap[record.id] = matches[0].id; skipped.maintenance_document_comments++; continue; }
            const { id, user_id, aircraft_id, document_id, parent_id, reviewer_id, ...rest } = record;
            const newId = generateId();
            const { error } = await supabase.from("maintenance_document_comments").insert({
              ...rest, id: newId, user_id: user.id, aircraft_id: selectedAircraftId, document_id: documentId,
              parent_id: parentId, reviewer_id: reviewer_id ? idMap[reviewer_id] || null : null,
            });
            if (error) { console.error("Insert maintenance_document_comments error:", error); failed.maintenance_document_comments++; continue; }
            idMap[id] = newId; inserted.maintenance_document_comments++;
          }
        },

      };

      const fileTables = importPreview.tables;
      for (const [tableIndex, table] of BACKUP_TABLES.entries()) {
        await restore[table.key](fileTables[table.key] || [], tableIndex);
      }

      // Anything in the file that was neither added nor matched to an existing record
      const unaccounted = BACKUP_TABLES
        .map((t) => ({ label: t.label, missing: (fileTables[t.key] || []).length - inserted[t.key] - skipped[t.key] }))
        .filter((t) => t.missing > 0);

      setImportProgress(null);
      setImportResult({ inserted, skipped, failed, updated });
      if (unaccounted.length > 0) {
        toast.error(
          `Restore finished, but some records were not restored: ${unaccounted.map((t) => `${t.label} (${t.missing})`).join(", ")}`,
          { duration: 15000 },
        );
      } else {
        toast.success("Data imported successfully!");
      }
    } catch (error) {
      console.error("Import error:", error);
      toast.error("Failed to import data");
      setImportProgress(null);
    } finally {
      setImporting(false);
    }
  };

  const getTotalRecords = (counts: RecordCounts | null) => totalRecords(counts);
  // Mirrors the restore step: settings are applied when the file's aircraft block carries them
  const restoresAircraftSettings =
    !!importPreview?.aircraft && importPreview.aircraft.link_hobbs_to_tach !== undefined;

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-muted-foreground">Loading...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b">
        <div className="container mx-auto px-4 py-4 flex items-center gap-4">
          <Button variant="ghost" size="sm" onClick={() => navigate("/dashboard")}>
            <ArrowLeft className="h-4 w-4 sm:mr-2" />
            <span className="hidden sm:inline">Back to Dashboard</span>
          </Button>
          <div className="flex items-center gap-2">
            <FileJson className="h-6 w-6" />
            <h1 className="text-2xl font-bold">Data Management</h1>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-6 max-w-4xl">
        {/* Aircraft Selector */}
        <Card className="mb-6">
          <CardContent className="pt-6">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2">
                <Plane className="h-5 w-5 text-muted-foreground" />
                <Label htmlFor="aircraft-select" className="text-sm font-medium">
                  Aircraft:
                </Label>
              </div>
              <Select value={selectedAircraftId} onValueChange={setSelectedAircraftId}>
                <SelectTrigger className="w-[250px]" id="aircraft-select">
                  <SelectValue placeholder="Select aircraft" />
                </SelectTrigger>
                <SelectContent>
                  {aircraft.map((ac) => (
                    <SelectItem key={ac.id} value={ac.id}>
                      {ac.registration} {ac.model_make && `- ${ac.model_make}`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="export" className="flex items-center gap-2">
              <Download className="h-4 w-4" />
              Export Data
            </TabsTrigger>
            <TabsTrigger value="import" className="flex items-center gap-2">
              <Upload className="h-4 w-4" />
              Import Data
            </TabsTrigger>
          </TabsList>

          <TabsContent value="export" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Download className="h-5 w-5" />
                  Export Your Data
                </CardTitle>
                <CardDescription>
                  Download all your maintenance records, notifications, subscriptions, directives, 
                  and counter data as a JSON file. This file can be used to backup your data or 
                  share it with another user. Export schema version: v{CURRENT_SCHEMA_VERSION}.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="bg-muted/50 p-4 rounded-lg">
                  <h4 className="font-medium mb-2">What's included:</h4>
                  <ul className="text-sm text-muted-foreground space-y-1">
                    <li>• Aircraft counters and counter history</li>
                    <li>• Subscriptions and notifications</li>
                    <li>• Maintenance logs, oil analysis samples and compliance records</li>
                    <li>• Directives, directive status, and history</li>
                    <li>• Shop documents with their reviewers and comments (share links are not exported)</li>
                  </ul>
                  <p className="text-sm text-muted-foreground mt-3">
                    <strong>Not included:</strong> Bug reports, feature requests, and profile information.
                  </p>
                </div>

                <div className="flex gap-2">
                  <Button onClick={handleExport} disabled={exporting || exportingExcel} className="flex-1">
                    <FileJson className="h-4 w-4 mr-2" />
                    {exporting ? "Exporting..." : "Export as JSON"}
                  </Button>
                  <Button onClick={handleExportExcel} disabled={exporting || exportingExcel} variant="outline" className="flex-1">
                    <FileSpreadsheet className="h-4 w-4 mr-2" />
                    {exportingExcel ? "Exporting..." : "Export as Excel"}
                  </Button>
                </div>

                {exportCounts && (
                  <Card className="border-primary/20">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-base flex items-center gap-2">
                        <Check className="h-4 w-4 text-primary" />
                        Export Complete
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Table</TableHead>
                            <TableHead className="text-right">Records Exported</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {Object.entries(exportCounts).map(([table, count]) => (
                            <TableRow key={table}>
                              <TableCell>{tableDisplayNames[table]}</TableCell>
                              <TableCell className="text-right font-mono">{count}</TableCell>
                            </TableRow>
                          ))}
                          <TableRow className="font-bold border-t-2">
                            <TableCell>Total</TableCell>
                            <TableCell className="text-right font-mono">
                              {getTotalRecords(exportCounts)}
                            </TableCell>
                          </TableRow>
                        </TableBody>
                      </Table>
                    </CardContent>
                  </Card>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="import" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Upload className="h-5 w-5" />
                  Import Data
                </CardTitle>
                <CardDescription>
                  Import data from a previously exported JSON file. Duplicate records 
                  (matching by ID) will be skipped to prevent conflicts.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="bg-amber-500/10 border border-amber-500/20 p-4 rounded-lg">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="h-5 w-5 text-amber-500 mt-0.5" />
                    <div>
                      <h4 className="font-medium text-amber-700 dark:text-amber-400">Important</h4>
                      <p className="text-sm text-muted-foreground">
                        Records with existing IDs will be skipped. Counter data will update 
                        your current values if you already have counter records.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="import-file">Select JSON File</Label>
                  <Input
                    id="import-file"
                    type="file"
                    accept=".json"
                    onChange={handleFileSelect}
                    className="cursor-pointer"
                  />
                </div>

                {importPreview && importCounts && (
                  <Card className="border-primary/20">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-base">What will be restored</CardTitle>
                      <CardDescription>
                        Into {currentAircraft?.registration || "the selected aircraft"} · Exported on {new Date(importPreview.exportDate).toLocaleDateString()}
                        {importPreview.aircraft?.registration ? <> from {importPreview.aircraft.registration}</> : null}
                        {" "}· File schema version: v{importPreview.version}
                        {importPreview.version !== CURRENT_SCHEMA_VERSION && (
                          <> (will be upgraded to v{CURRENT_SCHEMA_VERSION} on import)</>
                        )}
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Record type</TableHead>
                            <TableHead className="text-right">In this file</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {BACKUP_TABLES.map((t) => (
                            <TableRow key={t.key} className={importCounts[t.key] === 0 ? "text-muted-foreground" : undefined}>
                              <TableCell>{t.label}</TableCell>
                              <TableCell className="text-right font-mono">{importCounts[t.key]}</TableCell>
                            </TableRow>
                          ))}
                          <TableRow className="font-bold border-t-2">
                            <TableCell>Total</TableCell>
                            <TableCell className="text-right font-mono">
                              {getTotalRecords(importCounts)}
                            </TableCell>
                          </TableRow>
                        </TableBody>
                      </Table>

                      <ul className="mt-3 space-y-1 text-sm text-muted-foreground list-disc pl-5">
                        <li>Records already on this aircraft are kept and counted as already present. A pending transaction or open reminder that the file shows as confirmed or completed is brought up to date.</li>
                        {importCounts.aircraft_counters > 0 && (
                          <li>The aircraft's current counter values are replaced by the ones in this file.</li>
                        )}
                        {restoresAircraftSettings && (
                          <li>Aircraft settings in this file (Hobbs tracking, engine and propeller overhaul, cylinder count and compression warning) are applied to this aircraft.</li>
                        )}
                      </ul>

                      {unrecognizedTables.length > 0 && (
                        <div className="mt-3 flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
                          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-destructive" />
                          <div>
                            <p className="font-medium">Part of this file cannot be restored</p>
                            <p className="text-muted-foreground">
                              It holds records this version of MX does not recognise, which will be left out:{" "}
                              {unrecognizedTables.map((t) => `${t.name} (${t.records})`).join(", ")}.
                            </p>
                          </div>
                        </div>
                      )}

                      <Button
                        onClick={() => setShowImportConfirm(true)}
                        disabled={importing}
                        className="w-full mt-4"
                      >
                        {importing ? "Importing..." : "Import Data"}
                      </Button>
                    </CardContent>
                  </Card>
                )}

                {importing && importProgress && (
                  <Card className="border-primary/20">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-base flex items-center gap-2">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Importing Data...
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="space-y-2">
                        <div className="flex justify-between text-sm">
                          <span>Overall Progress</span>
                          <span className="font-mono">
                            {importProgress.tablesCompleted + 1} / {importProgress.totalTables} tables
                          </span>
                        </div>
                        <Progress 
                          value={(importProgress.tablesCompleted / importProgress.totalTables) * 100} 
                          className="h-2"
                        />
                      </div>
                      
                      <div className="space-y-2">
                        <div className="flex justify-between text-sm">
                          <span className="font-medium">{importProgress.currentTable}</span>
                          <span className="font-mono text-muted-foreground">
                            {importProgress.currentIndex} / {importProgress.totalInTable}
                          </span>
                        </div>
                        <Progress 
                          value={importProgress.totalInTable > 0 
                            ? (importProgress.currentIndex / importProgress.totalInTable) * 100 
                            : 0
                          } 
                          className="h-2"
                        />
                      </div>
                    </CardContent>
                  </Card>
                )}

                {importResult && (
                  <Card className="border-primary/20">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-base flex items-center gap-2">
                        <Check className="h-4 w-4 text-primary" />
                        Import Complete
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Table</TableHead>
                            <TableHead className="text-right">Added</TableHead>
                            <TableHead className="text-right">Already present</TableHead>
                            {getTotalRecords(importResult.failed) > 0 && (
                              <TableHead className="text-right">Failed</TableHead>
                            )}
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {BACKUP_TABLES.map(({ key: table, label }) => (
                            <TableRow key={table}>
                              <TableCell>{label}</TableCell>
                              <TableCell className="text-right font-mono text-primary">
                                {importResult.inserted[table]}
                              </TableCell>
                              <TableCell className="text-right font-mono text-muted-foreground">
                                {importResult.skipped[table]}
                              </TableCell>
                              {getTotalRecords(importResult.failed) > 0 && (
                                <TableCell className="text-right font-mono text-destructive">
                                  {importResult.failed[table]}
                                </TableCell>
                              )}
                            </TableRow>
                          ))}
                          <TableRow className="font-bold border-t-2">
                            <TableCell>Total</TableCell>
                            <TableCell className="text-right font-mono text-primary">
                              {getTotalRecords(importResult.inserted)}
                            </TableCell>
                            <TableCell className="text-right font-mono text-muted-foreground">
                              {getTotalRecords(importResult.skipped)}
                            </TableCell>
                            {getTotalRecords(importResult.failed) > 0 && (
                              <TableCell className="text-right font-mono text-destructive">
                                {getTotalRecords(importResult.failed)}
                              </TableCell>
                            )}
                          </TableRow>
                        </TableBody>
                      </Table>
                      {getTotalRecords(importResult.updated) > 0 && (
                        <p className="mt-3 text-sm text-muted-foreground">
                          Brought up to date from the file: {importResult.updated.transactions} transaction(s) confirmed, {importResult.updated.notifications} reminder(s) completed.
                        </p>
                      )}
                    </CardContent>
                  </Card>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </main>

      <AlertDialog open={showImportConfirm} onOpenChange={setShowImportConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Restore into {currentAircraft?.registration || "this aircraft"}?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3 text-sm text-muted-foreground">
                <p>
                  This file holds {importCounts ? getTotalRecords(importCounts) : 0} records. These will be restored:
                </p>
                {importCounts && (
                  <ul className="max-h-56 overflow-y-auto rounded-md border divide-y">
                    {BACKUP_TABLES.filter((t) => importCounts[t.key] > 0).map((t) => (
                      <li key={t.key} className="flex justify-between px-3 py-1.5">
                        <span>{t.label}</span>
                        <span className="font-mono">{importCounts[t.key]}</span>
                      </li>
                    ))}
                    {restoresAircraftSettings && (
                      <li className="flex justify-between px-3 py-1.5">
                        <span>Aircraft settings</span>
                        <span>applied</span>
                      </li>
                    )}
                    {getTotalRecords(importCounts) === 0 && !restoresAircraftSettings && (
                      <li className="px-3 py-1.5">Nothing in this file to restore.</li>
                    )}
                  </ul>
                )}
                {unrecognizedTables.length > 0 && (
                  <p className="text-destructive">
                    Left out, not recognised by this version: {unrecognizedTables.map((t) => `${t.name} (${t.records})`).join(", ")}.
                  </p>
                )}
                <p>Records already on this aircraft are kept; pending transactions and open reminders the file shows as done are marked done. This action cannot be undone.</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleImport}>
              Import Data
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default DataManagement;
