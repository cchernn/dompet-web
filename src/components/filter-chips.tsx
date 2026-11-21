import { X } from "lucide-react"
import { Badge } from "@/components/ui/badge"

export interface FilterChip {
    key: string
    label: string
    value: string
    onRemove: () => void
}

export function FilterChips({ chips }: { chips: FilterChip[] }) {
    if (chips.length === 0) return null
    return (
        <div className="flex flex-wrap gap-2 mt-3">
            {chips.map((chip) => (
                <Badge key={chip.key} variant="secondary" className="gap-1 pr-1">
                    <span className="text-muted-foreground">{chip.label}:</span> {chip.value}
                    <button type="button" onClick={chip.onRemove} className="ml-1 hover:text-destructive">
                        <X className="size-3" />
                    </button>
                </Badge>
            ))}
        </div>
    )
}
