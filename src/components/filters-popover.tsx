import type { ReactNode } from "react"
import { SlidersHorizontal } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover"

// Houses the secondary filter fields that don't stay directly visible on
// the page -- the always-visible fields (e.g. a search box, a date range)
// are rendered by the caller alongside this, not inside it.
export function FiltersPopover({ children }: { children: ReactNode }) {
    return (
        <Popover>
            <PopoverTrigger asChild>
                <Button type="button" variant="outline">
                    <SlidersHorizontal />Filters
                </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-80">
                <div className="flex flex-col gap-3">
                    {children}
                </div>
            </PopoverContent>
        </Popover>
    )
}
