// Re-export from the canonical client to avoid duplicate instances.
// All modules should prefer importing directly from "@/lib/supabase/client".
export { supabase } from "./supabase/client";