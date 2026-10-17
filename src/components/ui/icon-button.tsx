import * as React from "react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface IconButtonProps extends Omit<ButtonProps, "aria-label" | "size"> {
  label: string;
  size?: "sm" | "md" | "lg";
}

const SIZE_MAP = {
  sm: "icon-sm",
  md: "icon",
  lg: "icon-lg",
} as const;

export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ label, size = "md", className, children, ...props }, ref) => (
    <Button
      ref={ref}
      size={SIZE_MAP[size]}
      className={cn("shrink-0", className)}
      aria-label={label}
      title={props.title}
      {...props}
    >
      {children}
    </Button>
  ),
);

IconButton.displayName = "IconButton";
