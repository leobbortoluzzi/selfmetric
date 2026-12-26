import { Input } from "@/components/ui/input"
import { Field, FieldLabel } from "@/components/ui/field"
import { Button } from "@/components/ui/button"
import { useState } from "react"
import { CalendarDays, ChevronDown } from "lucide-react"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
  PopoverTitle,
} from "@/components/ui/popover"
import { isDateRangeWithinLimit, MAX_DATE_RANGE_DAYS } from "@/lib/date-range"
import {
  dateRangeForDays,
  formatRange,
  type DateRange,
} from "@/lib/dashboard-dates"

type DateRangeControlProps = {
  value: DateRange
  onApply: (value: DateRange) => void
  className?: string
}

export function DateRangeControl({
  value,
  onApply,
  className = "",
}: DateRangeControlProps) {
  const [open, setOpen] = useState(false)
  const rangeLabel = formatRange(value)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={`Selecionar intervalo de datas: ${rangeLabel}`}
        className={`date-range-button ${className}`}
      >
        <CalendarDays size={15} />
        <span>{rangeLabel}</span>
        <ChevronDown size={13} />
      </PopoverTrigger>
      <PopoverContent align="end" className="date-range-panel">
        <PopoverTitle>Período personalizado</PopoverTitle>
        <DateRangeForm
          value={value}
          onApply={(range) => {
            onApply(range)
            setOpen(false)
          }}
        />
      </PopoverContent>
    </Popover>
  )
}

function DateRangeForm({
  value,
  onApply,
}: {
  value: DateRange
  onApply: (range: DateRange) => void
}) {
  const [from, setFrom] = useState(value.from)
  const [to, setTo] = useState(value.to)
  const valid = isValidRange(from, to)

  return (
    <form
      className="date-range-form"
      onSubmit={(event) => {
        event.preventDefault()
        if (valid) onApply({ from, to })
      }}
    >
      <Field>
        <FieldLabel htmlFor="period-from">Data inicial</FieldLabel>
        <Input
          id="period-from"
          max={to || undefined}
          onChange={(event) => setFrom(event.target.value)}
          required
          type="date"
          name="from"
          value={from}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="period-to">Data final</FieldLabel>
        <Input
          id="period-to"
          min={from || undefined}
          max={today()}
          onChange={(event) => setTo(event.target.value)}
          required
          type="date"
          name="to"
          value={to}
        />
      </Field>
      <p aria-live="polite" className={valid ? "range-hint" : "range-error"}>
        {valid
          ? `Escolha um intervalo de até ${MAX_DATE_RANGE_DAYS} dias.`
          : `Informe datas válidas em um intervalo máximo de ${MAX_DATE_RANGE_DAYS} dias.`}
      </p>
      <Button disabled={!valid} type="submit">
        Aplicar período
      </Button>
    </form>
  )
}

function isValidRange(from: string, to: string) {
  if (!from || !to || from > to || to > today()) return false
  return isDateRangeWithinLimit(from, to)
}

function today() {
  return dateRangeForDays(1).to
}
