import { demoRepository } from "./demoRepository";

export type { InventoryRepository } from "./types";

export { DemoRepository, demoRepository } from "./demoRepository";
export { SupabaseRepository, supabaseRepository } from "./supabaseRepository";

export const currentRepository = demoRepository;