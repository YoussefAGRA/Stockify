import { useContext } from "react";
import {
  OrganizationContext,
  type OrganizationContextValue,
} from "@/contexts/OrganizationContext";

export function useOrganization(): OrganizationContextValue {
  const ctx = useContext(OrganizationContext);
  if (!ctx) {
    throw new Error("useOrganization must be used within an <OrganizationProvider>.");
  }
  return ctx;
}
