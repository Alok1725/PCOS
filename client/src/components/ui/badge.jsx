import * as React from "react"
import { cva } from "class-variance-authority"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "inline-flex items-center border rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
  {
    variants: {
      variant: {
        default:
          "bg-primary border-transparent text-primary-foreground",
        secondary:
          "bg-secondary border-transparent text-secondary-foreground",
        destructive:
          "bg-destructive/10 border-destructive/30 text-destructive",
        warning:
          "bg-warning/10 border-warning/30 text-warning",
        success:
          "bg-success/10 border-success/30 text-success",
        outline: "border-border text-foreground",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Badge({ className, variant, ...props }) {
  return (
    (<div className={cn(badgeVariants({ variant }), className)} {...props} />)
  );
}

export { Badge }
