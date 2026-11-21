import { useState } from "react"
import type { DateRange } from "react-day-picker"
import { CalendarIcon } from "lucide-react"
import { format, startOfMonth } from "date-fns"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover"
import { Calendar } from "@/components/ui/calendar"
import { parseFilterDate, formatDateRangeLabel } from "@/lib/dateFilters"

interface DateRangeFilterProps {
    label: string
    from?: string
    to?: string
    onChange: (from: string, to: string) => void
    emptyLabel?: string
}

export function DateRangeFilter({ label, from, to, onChange, emptyLabel }: DateRangeFilterProps) {
    const [open, setOpen] = useState(false)
    const fromDate = parseFilterDate(from)
    const toDate = parseFilterDate(to)

    // react-day-picker's range onSelect fires once with {from, to: undefined}
    // after the first click, then {from, to} after the second -- only close
    // the popover once both ends are picked.
    const handleSelect = (range: DateRange | undefined) => {
        onChange(
            range?.from ? format(range.from, "yyyy-MM-dd") : "",
            range?.to ? format(range.to, "yyyy-MM-dd") : "",
        )
        if (range?.from && range?.to) setOpen(false)
    }

    const handleClear = () => {
        onChange("", "")
        setOpen(false)
    }

    return (
        <div className="flex flex-col gap-1">
            <Label>{label}</Label>
            <Popover open={open} onOpenChange={setOpen}>
                <PopoverTrigger asChild>
                    <Button type="button" variant="outline" className="w-64 justify-start font-normal">
                        <CalendarIcon className="size-4" />
                        {formatDateRangeLabel(from, to, emptyLabel)}
                    </Button>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-auto p-0">
                    <Calendar
                        mode="range"
                        selected={{ from: fromDate, to: toDate }}
                        onSelect={handleSelect}
                        defaultMonth={fromDate ?? startOfMonth(new Date())}
                        initialFocus
                    />
                    <div className="p-2 border-t flex justify-end">
                        <Button type="button" variant="ghost" size="sm" onClick={handleClear}>Clear</Button>
                    </div>
                </PopoverContent>
            </Popover>
        </div>
    )
}
