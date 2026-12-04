import { createContext, useContext, useState, useEffect, useCallback, ReactNode, type Context } from "react";
import { supabase } from "@/integrations/supabase/client";
import { User } from "@supabase/supabase-js";

export type TtTrackingMode = 'hobbs' | 'tach' | 'manual';

export interface Aircraft {
  id: string;
  user_id: string;
  registration: string;
  model_make: string | null;
  serial_number: string | null;
  is_primary: boolean;
  airframe_tt_mode: TtTrackingMode;
  engine_tt_mode: TtTrackingMode;
  prop_tt_mode: TtTrackingMode;
  initial_hobbs: number | null;
  initial_tach: number | null;
  initial_airframe_total_time: number | null;
  initial_engine_total_time: number | null;
  initial_prop_total_time: number | null;
  /** When true, Hobbs is hidden and mirrors Tach. */
  link_hobbs_to_tach: boolean;
  engine_overhaul_tach: number | null;
  engine_overhaul_hours: number;
  engine_overhaul_date: string | null;
  prop_overhaul_tach: number | null;
  prop_overhaul_hours: number;
  prop_overhaul_date: string | null;
  cylinder_count: number;
  compression_warning_threshold: number;
  created_at: string;
  updated_at: string;
}

interface AircraftContextType {
  aircraft: Aircraft[];
  selectedAircraft: Aircraft | null;
  loading: boolean;
  selectAircraft: (aircraftId: string) => void;
  refetchAircraft: () => Promise<void>;
  canAddMore: boolean;
  maxAircraft: number;
}

// Keep one context instance across hot reloads so the provider and consumers
// never end up holding different context objects (blank screen during dev).
const globalForCtx = globalThis as unknown as {
  __aircraftContext?: Context<AircraftContextType | undefined>;
};
const AircraftContext =
  globalForCtx.__aircraftContext ??
  (globalForCtx.__aircraftContext = createContext<AircraftContextType | undefined>(undefined));

const MAX_AIRCRAFT = 4;
const SELECTED_AIRCRAFT_KEY = "selectedAircraftId";

export function AircraftProvider({ children, user }: { children: ReactNode; user: User | null }) {
  const [aircraft, setAircraft] = useState<Aircraft[]>([]);
  const [selectedAircraftId, setSelectedAircraftId] = useState<string | null>(() => {
    // Try to restore from localStorage
    return localStorage.getItem(SELECTED_AIRCRAFT_KEY);
  });
  const [loading, setLoading] = useState(true);

  const fetchAircraft = useCallback(async () => {
    if (!user?.id) {
      setAircraft([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const { data, error } = await supabase
      .from("aircraft")
      .select("*")
      .eq("user_id", user.id)
      .order("is_primary", { ascending: false })
      .order("created_at", { ascending: true });

    if (error) {
      console.error("Error fetching aircraft:", error);
      setAircraft([]);
    } else {
      setAircraft((data || []).map(d => ({
        ...d,
        // Airframe, Engine and Prop TT are always derived from Tach.
        airframe_tt_mode: "tach" as TtTrackingMode,
        engine_tt_mode: "tach" as TtTrackingMode,
        prop_tt_mode: "tach" as TtTrackingMode,
        link_hobbs_to_tach: !!d.link_hobbs_to_tach,
        engine_overhaul_tach: d.engine_overhaul_tach ?? null,
        engine_overhaul_hours: Number(d.engine_overhaul_hours ?? 0),
        engine_overhaul_date: d.engine_overhaul_date ?? null,
        prop_overhaul_tach: d.prop_overhaul_tach ?? null,
        prop_overhaul_hours: Number(d.prop_overhaul_hours ?? 0),
        prop_overhaul_date: d.prop_overhaul_date ?? null,
        cylinder_count: Number(d.cylinder_count ?? 4),
        compression_warning_threshold: Number(d.compression_warning_threshold ?? 60),
        initial_hobbs: d.initial_hobbs ?? null,
        initial_tach: d.initial_tach ?? null,
        initial_airframe_total_time: d.initial_airframe_total_time ?? null,
        initial_engine_total_time: d.initial_engine_total_time ?? null,
        initial_prop_total_time: d.initial_prop_total_time ?? null,
      })));
    }
    setLoading(false);
  }, [user?.id]);

  useEffect(() => {
    fetchAircraft();
  }, [fetchAircraft]);

  // Auto-select primary aircraft if none selected or selection is invalid
  useEffect(() => {
    if (loading) return;

    const currentSelection = aircraft.find((a) => a.id === selectedAircraftId);
    
    if (!currentSelection && aircraft.length > 0) {
      // Select primary aircraft or first one
      const primaryAircraft = aircraft.find((a) => a.is_primary) || aircraft[0];
      setSelectedAircraftId(primaryAircraft.id);
      localStorage.setItem(SELECTED_AIRCRAFT_KEY, primaryAircraft.id);
    }
  }, [aircraft, selectedAircraftId, loading]);

  const selectAircraft = useCallback((aircraftId: string) => {
    setSelectedAircraftId(aircraftId);
    localStorage.setItem(SELECTED_AIRCRAFT_KEY, aircraftId);
  }, []);

  const selectedAircraft = aircraft.find((a) => a.id === selectedAircraftId) || null;

  return (
    <AircraftContext.Provider
      value={{
        aircraft,
        selectedAircraft,
        loading,
        selectAircraft,
        refetchAircraft: fetchAircraft,
        canAddMore: aircraft.length < MAX_AIRCRAFT,
        maxAircraft: MAX_AIRCRAFT,
      }}
    >
      {children}
    </AircraftContext.Provider>
  );
}

export function useAircraft() {
  const context = useContext(AircraftContext);
  if (context === undefined) {
    throw new Error("useAircraft must be used within an AircraftProvider");
  }
  return context;
}

/** True when the selected aircraft tracks Tach only (Hobbs hidden and mirrors Tach). */
export function useHobbsLinked(): boolean {
  const context = useContext(AircraftContext);
  return !!context?.selectedAircraft?.link_hobbs_to_tach;
}
