import { cn } from "cn"

export function MetricCard({
  label,
  value,
  detail,
  emphasis,
}: {
  label: string
  value: string
  detail: string
  emphasis?: boolean
}) {
  return (
    <div className={cn("metric-card", emphasis && "metric-card-emphasis")}>
      <dt className="metric-label">{label}</dt>
      <dd className="metric-value">{value}</dd>
      <dd className="metric-description">{detail}</dd>
    </div>
  )
}
