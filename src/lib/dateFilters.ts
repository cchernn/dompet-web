import { format, parse } from "date-fns"

// A stored "YYYY-MM-DD" string must never go through `new Date(str)` — that
// parses as UTC midnight and can render as the wrong local day. Build the
// Date from its literal year/month/day components instead.
export const parseFilterDate = (value?: string) => (value ? parse(value, "yyyy-MM-dd", new Date()) : undefined)

export function formatDateRangeLabel(from: string | undefined, to: string | undefined, emptyLabel = "All dates") {
    const fromDate = parseFilterDate(from)
    const toDate = parseFilterDate(to)
    if (!fromDate && !toDate) return emptyLabel
    if (fromDate && toDate) {
        return fromDate.getFullYear() === toDate.getFullYear()
            ? `${format(fromDate, "d MMM")} – ${format(toDate, "d MMM yyyy")}`
            : `${format(fromDate, "d MMM yyyy")} – ${format(toDate, "d MMM yyyy")}`
    }
    if (fromDate) return `From ${format(fromDate, "d MMM yyyy")}`
    return `Until ${format(toDate!, "d MMM yyyy")}`
}
