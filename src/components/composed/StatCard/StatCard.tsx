import { MinusIcon, TrendingDownIcon, TrendingUpIcon } from "lucide-react";
import * as React from "react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { withRef } from "@/lib/react18-compat";
import { cn } from "@/lib/utils";

export type StatCardTrend = "up" | "down" | "neutral";

export interface StatCardProps extends React.ComponentProps<"div"> {
  label: string;
  value: string | number;
  delta?: string | number;
  deltaLabel?: string;
  trend?: StatCardTrend;
  description?: string;
  /** Card density: `sm` tightens padding and steps the text down one size. */
  size?: "default" | "sm";
}

const TREND_ICON: Record<StatCardTrend, React.ElementType> = {
  up: TrendingUpIcon,
  down: TrendingDownIcon,
  neutral: MinusIcon,
};

const TREND_CLASS: Record<StatCardTrend, string> = {
  up: "text-positive",
  down: "text-destructive",
  neutral: "text-muted-foreground",
};

function StatCard({
  label,
  value,
  delta,
  deltaLabel,
  trend = "neutral",
  description,
  size = "default",
  className,
  ...props
}: StatCardProps) {
  const TrendIcon = TREND_ICON[trend];
  const trendClass = TREND_CLASS[trend];
  const isSmall = size === "sm";

  return (
    <div data-slot="stat-card" data-size={size} className={cn("w-full", className)} {...props}>
      <Card size={size}>
        <CardHeader>
          <CardTitle className="text-sm font-medium text-muted-foreground group-data-[size=sm]/card:text-xs">
            {label}
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <p className={cn("font-semibold tabular-nums", isSmall ? "text-2xl" : "text-3xl")}>{value}</p>
          {description && <p className={cn("text-muted-foreground", isSmall ? "text-xs" : "text-sm")}>{description}</p>}
          {delta !== undefined && (
            <div className={cn("flex items-center gap-1", isSmall ? "text-xs" : "text-sm", trendClass)}>
              <TrendIcon className={cn("shrink-0", isSmall ? "size-3.5" : "size-4")} />
              <span className="font-medium">{delta}</span>
              {deltaLabel && <span className="text-muted-foreground">{deltaLabel}</span>}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// React 18 compatibility: forwards `ref` on React 18. Deprecated in a future release.
const StatCardWithRef = withRef("StatCard", StatCard);
export { StatCardWithRef as StatCard };
