import { useState } from "react"
import { useNavigate } from "react-router-dom"
import { FilePlus, X, Repeat, AlertTriangle, FileWarning } from "lucide-react"
import { format, parse } from "date-fns"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import {
    Table,
    TableCaption,
    TableHeader,
    TableBody,
    TableHead,
    TableRow,
    TableCell,
} from "@/components/ui/table"
import { Card } from "@/components/ui/card"
import {
    Pagination,
    PaginationContent,
    PaginationItem,
    PaginationLink,
    PaginationNext,
    PaginationPrevious,
} from "@/components/ui/pagination"
import { Input } from "@/components/ui/input"
import { LoadingState } from "@/components/loading-state"
import { Badge } from "@/components/ui/badge"
import { Combobox, type ComboboxOption } from "@/components/ui/combobox"
import { FiltersPopover } from "@/components/filters-popover"
import { FilterChips, type FilterChip } from "@/components/filter-chips"
import { searchBillGroups } from "@/api/billGroups"
import { searchCategories } from "@/api/categories"
import { searchAccounts } from "@/api/accounts"
import { usePaginatedList } from "@/hooks/use-paginated-list"
import { useCachedResource } from "@/hooks/use-cached-resource"
import { CURRENCIES } from "@/lib/currencies"
import { ALL, FILTER_OPTIONS_PAGE_SIZE } from "@/lib/filterConstants"
import type { BillGroup, BillGroupKind, BillStatus } from "@/api/types"

const STATUS_LABELS: Record<BillStatus, string> = {
    unpaid: "Unpaid",
    partial: "Partially Paid",
    paid: "Paid",
}

const STATUS_BADGE_CLASS: Record<BillStatus, string> = {
    unpaid: "",
    partial: "bg-yellow-600 text-white border-yellow-600",
    paid: "bg-green-600 text-white border-green-600",
}

const RECURRENCE_UNIT_LABELS: Record<string, string> = {
    day: "day", week: "week", month: "month", year: "year",
}

interface Filters {
    q: string
    category: string
    account: string
    kind: BillGroupKind | ""
    overdue: "" | "true" | "false"
    includePaid: "" | "true"
}

const EMPTY_FILTERS: Filters = { q: "", category: "", account: "", kind: "", overdue: "", includePaid: "" }

function formatRecurrence(group: BillGroup) {
    if (!group.recurrence_unit) return null
    const count = group.recurrence_count ?? 1
    const unit = RECURRENCE_UNIT_LABELS[group.recurrence_unit] ?? group.recurrence_unit
    return count === 1 ? `Every ${unit}` : `Every ${count} ${unit}s`
}

function BillGroupListPage() {
    const navigate = useNavigate()

    const { data: categoriesData } = useCachedResource("categories:search", () => searchCategories({ pageSize: FILTER_OPTIONS_PAGE_SIZE }))
    const { data: accountsData } = useCachedResource("accounts:search", () => searchAccounts({ pageSize: FILTER_OPTIONS_PAGE_SIZE }))
    const categoryOptions: ComboboxOption[] = [
        { value: ALL, label: "All categories" },
        ...(categoriesData ?? []).map((c) => ({ value: c.name, label: c.name })),
    ]
    const accountOptions: ComboboxOption[] = [
        { value: ALL, label: "All accounts" },
        ...(accountsData ?? []).map((a) => ({ value: a.name, label: a.name })),
    ]

    const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS)

    const {
        items: groups,
        loading,
        page,
        setPage,
        totalPages,
        totalCount,
        nextPage,
        previousPage,
        reload,
    } = usePaginatedList(({ page, pageSize }) => searchBillGroups({
        page, pageSize,
        q: filters.q || undefined,
        category: filters.category || undefined,
        account: filters.account || undefined,
        kind: filters.kind || undefined,
        isOverdue: filters.overdue === "" ? undefined : filters.overdue === "true",
        includePaid: filters.includePaid === "true",
    }))

    const updateFilter = <K extends keyof Filters>(key: K, value: Filters[K]) => {
        setFilters((prev) => ({ ...prev, [key]: value }))
        setPage(1)
        reload()
    }

    const clearFilters = () => {
        setFilters(EMPTY_FILTERS)
        setPage(1)
        reload()
    }

    const hasFilters = filters.q || filters.category || filters.account || filters.kind || filters.overdue || filters.includePaid

    const chips: FilterChip[] = (
        [
            filters.q && { key: "q", label: "Name", value: filters.q, onRemove: () => updateFilter("q", "") },
            filters.category && { key: "category", label: "Category", value: filters.category, onRemove: () => updateFilter("category", "") },
            filters.account && { key: "account", label: "Account", value: filters.account, onRemove: () => updateFilter("account", "") },
            filters.kind && { key: "kind", label: "Type", value: filters.kind === "series" ? "Recurring" : "One-off", onRemove: () => updateFilter("kind", "") },
            filters.overdue && { key: "overdue", label: "Overdue", value: filters.overdue === "true" ? "Yes" : "No", onRemove: () => updateFilter("overdue", "") },
            filters.includePaid && { key: "includePaid", label: "Fully paid", value: "Included", onRemove: () => updateFilter("includePaid", "") },
        ] as (FilterChip | "" | false)[]
    ).filter((chip): chip is FilterChip => Boolean(chip))

    const handleAdd = () => navigate("/bills/add")

    const openGroup = (group: BillGroup) => {
        navigate(group.kind === "series" ? `/bills?series_id=${group.id}` : `/bills?bill_id=${group.id}`)
    }

    return (
        <div className="min-h-svh m-2">
            <div className="flex items-baseline gap-3 m-2">
                <h1 className="text-2xl font-semibold tracking-tight">Bills</h1>
                <span className="text-2xl font-semibold text-muted-foreground">{totalCount.toLocaleString()}</span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-4 m-2">
                <Button className="min-w-[12rem]" onClick={handleAdd}><FilePlus />Add bill</Button>
            </div>

            <Card className="p-4 m-2 rounded-2xl shadow-md border">
                <div className="flex flex-wrap items-end gap-4">
                    <div className="flex flex-col gap-1 w-48">
                        <Label>Name</Label>
                        <Input
                            placeholder="Search by name"
                            value={filters.q}
                            onChange={(e) => updateFilter("q", e.target.value)}
                        />
                    </div>

                    <div className="flex flex-col gap-1 w-40">
                        <Label>Type</Label>
                        <Combobox
                            options={[
                                { value: ALL, label: "All bills" },
                                { value: "series", label: "Recurring only" },
                                { value: "one_off", label: "One-off only" },
                            ]}
                            value={filters.kind || ALL}
                            onChange={(value) => updateFilter("kind", value === ALL ? "" : value as BillGroupKind)}
                            placeholder="All bills"
                        />
                    </div>

                    <FiltersPopover>
                        <div className="flex flex-col gap-1">
                            <Label>Category</Label>
                            <Combobox
                                options={categoryOptions}
                                value={filters.category || ALL}
                                onChange={(value) => updateFilter("category", value === ALL ? "" : value)}
                                placeholder="All categories"
                                searchPlaceholder="Search categories"
                                emptyText="No category found"
                            />
                        </div>
                        <div className="flex flex-col gap-1">
                            <Label>Account</Label>
                            <Combobox
                                options={accountOptions}
                                value={filters.account || ALL}
                                onChange={(value) => updateFilter("account", value === ALL ? "" : value)}
                                placeholder="All accounts"
                                searchPlaceholder="Search accounts"
                                emptyText="No account found"
                            />
                        </div>
                        <div className="flex flex-col gap-1">
                            <Label>Overdue</Label>
                            <Combobox
                                options={[
                                    { value: ALL, label: "All bills" },
                                    { value: "true", label: "Overdue only" },
                                    { value: "false", label: "Not overdue" },
                                ]}
                                value={filters.overdue || ALL}
                                onChange={(value) => updateFilter("overdue", value === ALL ? "" : value as "true" | "false")}
                                placeholder="All bills"
                            />
                        </div>
                        <div className="flex flex-col gap-1">
                            <Label>Fully paid</Label>
                            <Combobox
                                options={[
                                    { value: ALL, label: "Hide fully paid" },
                                    { value: "true", label: "Include fully paid" },
                                ]}
                                value={filters.includePaid || ALL}
                                onChange={(value) => updateFilter("includePaid", value === ALL ? "" : "true")}
                                placeholder="Hide fully paid"
                            />
                        </div>
                    </FiltersPopover>

                    {hasFilters && (
                        <Button type="button" variant="outline" onClick={clearFilters}>
                            <X />Clear filters
                        </Button>
                    )}
                </div>

                <FilterChips chips={chips} />
            </Card>

            <Card className="p-6 m-2 rounded-2xl shadow-md border">
                <div className="overflow-x-auto w-full">
                    {loading ? (
                        <LoadingState />
                    ) : groups.length === 0 ? (
                        <div className="h-20 flex text-center items-center justify-center w-full">
                            <h2>No Bills Available</h2>
                        </div>
                    ) : (
                        <Table className="min-w-full">
                            <TableCaption>
                                <Pagination>
                                    <PaginationContent>
                                        <PaginationItem>
                                            <PaginationPrevious
                                                onClick={previousPage}
                                                className={page === 1 ? "pointer-events-none opacity-50" : "cursor-pointer"}
                                            />
                                        </PaginationItem>
                                        <PaginationItem>
                                            <PaginationLink className="font-bold text-primary cursor-default">
                                                {page} / {totalPages}
                                            </PaginationLink>
                                        </PaginationItem>
                                        <PaginationItem>
                                            <PaginationNext
                                                onClick={nextPage}
                                                className={page >= totalPages ? "pointer-events-none opacity-50" : "cursor-pointer"}
                                            />
                                        </PaginationItem>
                                    </PaginationContent>
                                </Pagination>
                            </TableCaption>
                            <TableHeader>
                                <TableRow>
                                    <TableHead className="font-semibold text-sm text-muted-foreground">Name</TableHead>
                                    <TableHead className="font-semibold text-sm text-muted-foreground">Next Due</TableHead>
                                    <TableHead className="font-semibold text-sm text-muted-foreground">Amount</TableHead>
                                    <TableHead className="font-semibold text-sm text-muted-foreground">Occurrences</TableHead>
                                    <TableHead className="font-semibold text-sm text-muted-foreground">Status</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {groups.map((group) => (
                                    <TableRow
                                        key={`${group.kind}:${group.id}`}
                                        className="cursor-pointer"
                                        tabIndex={0}
                                        role="button"
                                        onClick={() => openGroup(group)}
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter" || e.key === " ") {
                                                e.preventDefault()
                                                openGroup(group)
                                            }
                                        }}
                                    >
                                        <TableCell className="py-3">
                                            <div className="flex flex-col gap-0.5 min-w-0">
                                                <span className="font-medium truncate">{group.name}</span>
                                                <span className="text-xs text-muted-foreground truncate">{group.account ?? "—"}</span>
                                                <span className="flex items-center gap-3 text-xs text-muted-foreground">
                                                    <span className="truncate">{group.category ?? "—"}</span>
                                                    {group.kind === "series" && (
                                                        <span className="inline-flex items-center gap-1 shrink-0">
                                                            <Repeat className="size-3" />{formatRecurrence(group)}
                                                            {!group.is_active && " (inactive)"}
                                                        </span>
                                                    )}
                                                </span>
                                            </div>
                                        </TableCell>
                                        <TableCell className="py-3 text-sm">
                                            <div className="flex items-center gap-1.5">
                                                {group.next_due_date
                                                    ? format(parse(group.next_due_date, "yyyy-MM-dd", new Date()), "d MMM yyyy")
                                                    : <span className="text-muted-foreground">—</span>}
                                                {group.overdue_count > 0 && <AlertTriangle className="size-3.5 text-destructive" />}
                                            </div>
                                        </TableCell>
                                        <TableCell className="py-3 text-sm">
                                            {CURRENCIES.find((c) => c.code === group.currency)?.symbol ?? group.currency} {parseFloat(group.amount).toFixed(2)}
                                        </TableCell>
                                        <TableCell className="py-3 text-sm">
                                            <div className="flex items-center gap-1.5">
                                                <span>{group.occurrence_count}</span>
                                                {group.overdue_count > 0 && (
                                                    <Badge variant="destructive">{group.overdue_count} overdue</Badge>
                                                )}
                                                {group.overdue_count === 0 && group.unpaid_count > 0 && (
                                                    <Badge variant="secondary">{group.unpaid_count} unpaid</Badge>
                                                )}
                                                {group.awaiting_document_count > 0 && (
                                                    <Badge className="bg-yellow-600 text-white border-yellow-600">
                                                        <FileWarning className="size-3" />{group.awaiting_document_count} awaiting doc
                                                    </Badge>
                                                )}
                                            </div>
                                        </TableCell>
                                        <TableCell className="py-3">
                                            {group.latest_status ? (
                                                <Badge variant={group.latest_status === "unpaid" ? "secondary" : "default"} className={STATUS_BADGE_CLASS[group.latest_status]}>
                                                    {STATUS_LABELS[group.latest_status]}
                                                </Badge>
                                            ) : (
                                                <Badge variant="default" className={STATUS_BADGE_CLASS.paid}>Paid</Badge>
                                            )}
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    )}
                </div>
            </Card>
        </div>
    )
}

export default BillGroupListPage
