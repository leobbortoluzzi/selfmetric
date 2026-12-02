import { cn } from "cn"

export function MetricCard({
  label,
  value,
  detail,
  emphasis,
  tone,
}: {
  label: string
  value: string
  detail: string
  emphasis?: boolean
  tone?: "negative"
}) {
  return (
    <div className={cn("metric-card", emphasis && "metric-card-emphasis")}>
      <dt className="metric-label">{label}</dt>
      <dd
        className={cn(
          "metric-value",
          tone === "negative" && "metric-value-negative"
        )}
      >
        {value}
      </dd>
      <dd className="metric-description">{detail}</dd>
    </div>
  )
}
