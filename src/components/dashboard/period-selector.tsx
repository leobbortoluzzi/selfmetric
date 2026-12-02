import { type DateRange } from "@/lib/dashboard-dates"
import { type Period } from "@/lib/dashboard-types"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { isPeriodSelected } from "@/lib/chart-dates"
import { periodOptions } from "@/lib/dashboard-config"
import { DateRangeControl } from "@/components/dashboard/date-range-control"

export function PeriodSelector({
  value,
  period,
  onPeriodChange,
  onDateRangeApply,
  ariaLabel,
  dateRangeClassName,
}: {
  value: DateRange
  period: Period
  onPeriodChange: (period: Period) => void
  onDateRangeApply: (range: DateRange) => void
  ariaLabel: string
  dateRangeClassName?: string
}) {
  return (
    <div className="period-switch">
      <ToggleGroup
        aria-label={ariaLabel}
        className="period-toggle"
        value={isPeriodSelected(value, period) ? [String(period)] : []}
        onValueChange={(selected) => {
          if (selected[0]) onPeriodChange(Number(selected[0]))
        }}
      >
        {periodOptions.map((days) => (
          <ToggleGroupItem key={days} value={String(days)}>
            {days} dias
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <DateRangeControl
        className={dateRangeClassName}
        onApply={onDateRangeApply}
        value={value}
      />
    </div>
  )
}
