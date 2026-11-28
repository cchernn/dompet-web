import { useState } from "react"
import { useNavigate, useSearchParams } from "react-router-dom"
import {
    FilePlus, X, Trash2, Repeat, Paperclip, FilePenLine, AlertTriangle, ArrowLeftRight, ArrowLeft, FileCheck, FileWarning,
} from "lucide-react"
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
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover"
import {
    Sheet,
    SheetContent,
    SheetHeader,
    SheetFooter,
    SheetTitle,
    SheetDescription,
} from "@/components/ui/sheet"
import { Input } from "@/components/ui/input"
import { LoadingState } from "@/components/loading-state"
import { Badge } from "@/components/ui/badge"
import { Combobox, type ComboboxOption } from "@/components/ui/combobox"
import { DateRangeFilter } from "@/components/date-range-filter"
import { FiltersPopover } from "@/components/filters-popover"
import { FilterChips, type FilterChip } from "@/components/filter-chips"
import Alert from "@/lib/alertDialog"
import { toast } from "@/lib/toast"
import { searchBills, deleteBill } from "@/api/bills"
import { searchCategories } from "@/api/categories"
import { searchAccounts } from "@/api/accounts"
import { getAttachment } from "@/api/attachments"
import { cn } from "@/lib/utils"
import { usePaginatedList } from "@/hooks/use-paginated-list"
import { useCachedResource } from "@/hooks/use-cached-resource"
import { CURRENCIES } from "@/lib/currencies"
import { ALL, FILTER_OPTIONS_PAGE_SIZE } from "@/lib/filterConstants"
import { formatDateRangeLabel } from "@/lib/dateFilters"
import type { BillDocumentStatus, BillSearchResult, BillStatus } from "@/api/types"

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

// "not_required" never shows a badge (see DocumentBadge below), so it has
// no label/class entry here.
const DOCUMENT_STATUS_LABELS: Partial<Record<BillDocumentStatus, string>> = {
    awaiting: "Awaiting Document",
    confirmed: "Document Confirmed",
}

function DocumentBadge({ status }: { status: BillDocumentStatus }) {
    if (status === "not_required") return null
    if (status === "confirmed") {
        return (
            <Badge className="bg-green-600 text-white border-green-600">
                <FileCheck className="size-3" />{DOCUMENT_STATUS_LABELS.confirmed}
            </Badge>
        )
    }
    return (
        <Badge className="bg-yellow-600 text-white border-yellow-600">
            <FileWarning className="size-3" />{DOCUMENT_STATUS_LABELS.awaiting}
        </Badge>
    )
}

interface Filters {
    q: string
    category: string
    account: string
    status: BillStatus | ""
    documentStatus: BillDocumentStatus | ""
    recurring: "" | "true" | "false"
    from: string
    to: string
}

const EMPTY_FILTERS: Filters = {
    q: "", category: "", account: "", status: "", documentStatus: "", recurring: "", from: "", to: "",
}

function BillListPage() {
    const navigate = useNavigate()
    const [sheetOpen, setSheetOpen] = useState(false)
    const [selectedBill, setSelectedBill] = useState<BillSearchResult | null>(null)
    const [searchParams, setSearchParams] = useSearchParams()
    // Set when drilled in from a group on /bills -- scopes this page to one
    // series' occurrences, or (since /bills/search has no single-id filter)
    // to one specific one-off bill, filtered out of a full fetch client-side.
    const seriesId = searchParams.get("series_id") ?? undefined
    const billId = searchParams.get("bill_id") ?? undefined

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

    const [filters, setFilters] = useState<Filters>(() => ({
        ...EMPTY_FILTERS,
        q: searchParams.get("q") ?? "",
    }))
    const {
        items: bills,
        loading,
        page,
        setPage,
        totalPages,
        totalCount,
        nextPage,
        previousPage,
        reload,
    } = usePaginatedList(({ page, pageSize }) => {
        if (billId) {
            // No id filter on /bills/search -- fetch a full page and pick
            // out the one bill this group refers to.
            return searchBills({ page: 1, pageSize: FILTER_OPTIONS_PAGE_SIZE }).then(({ data, metadata }) => {
                const match = data.filter((b) => b.id === billId)
                return { data: match, metadata: { ...metadata, page: 1, page_size: match.length, total_count: match.length, total_pages: 1 } }
            })
        }
        return searchBills({
            page, pageSize,
            q: filters.q || undefined,
            category: filters.category || undefined,
            account: filters.account || undefined,
            status: filters.status || undefined,
            documentStatus: filters.documentStatus || undefined,
            isRecurring: filters.recurring === "" ? undefined : filters.recurring === "true",
            from: filters.from || undefined,
            to: filters.to || undefined,
            seriesId,
        })
    })

    const updateFilter = <K extends keyof Filters>(key: K, value: Filters[K]) => {
        setFilters((prev) => ({ ...prev, [key]: value }))
        setPage(1)
        reload()
    }

    const handleDateChange = (from: string, to: string) => {
        setFilters((prev) => ({ ...prev, from, to }))
        setPage(1)
        reload()
    }

    const clearFilters = () => {
        setFilters(EMPTY_FILTERS)
        setSearchParams({}, { replace: true })
        setPage(1)
        reload()
    }

    const hasFilters = filters.q || filters.category || filters.account || filters.status || filters.documentStatus
        || filters.recurring || filters.from || filters.to

    const chips: FilterChip[] = (
        [
            (filters.from || filters.to) && {
                key: "date", label: "Bill Date", value: formatDateRangeLabel(filters.from, filters.to, "All bill dates"), onRemove: () => handleDateChange("", ""),
            },
            filters.q && { key: "q", label: "Name", value: filters.q, onRemove: () => updateFilter("q", "") },
            filters.category && { key: "category", label: "Category", value: filters.category, onRemove: () => updateFilter("category", "") },
            filters.account && { key: "account", label: "Account", value: filters.account, onRemove: () => updateFilter("account", "") },
            filters.status && { key: "status", label: "Status", value: STATUS_LABELS[filters.status as BillStatus], onRemove: () => updateFilter("status", "") },
            filters.documentStatus && {
                key: "documentStatus", label: "Document",
                value: DOCUMENT_STATUS_LABELS[filters.documentStatus as BillDocumentStatus] ?? "Not required",
                onRemove: () => updateFilter("documentStatus", ""),
            },
            filters.recurring && { key: "recurring", label: "Recurring", value: filters.recurring === "true" ? "Yes" : "No", onRemove: () => updateFilter("recurring", "") },
        ] as (FilterChip | "" | false)[]
    ).filter((chip): chip is FilterChip => Boolean(chip))

    const handleAdd = () => navigate("/bills/add")

    const openBill = (bill: BillSearchResult) => {
        setSelectedBill(bill)
        setSheetOpen(true)
    }

    const handleOpenAttachment = async (attachmentId: string) => {
        // Search results only carry the attachment id, not a download_url
        // (that's only ever generated for a single GET /attachments/{id}) —
        // same pattern as the Transactions list page.
        const newTab = window.open("", "_blank")
        try {
            const { data } = await getAttachment(attachmentId)
            if (newTab && data.download_url) newTab.location.href = data.download_url
        } catch (error) {
            if (newTab) newTab.close()
            toast.error((error as Error).message)
        }
    }

    const handleDelete = async (id: string) => {
        try {
            await deleteBill(id)
            toast.success("Bill deleted")
            setSheetOpen(false)
            reload()
        } catch (error) {
            toast.error((error as Error).message)
        }
    }

    return (
        <div className="min-h-svh m-2">
            {(seriesId || billId) && (
                <div className="m-2">
                    <Button variant="ghost" className="-ml-3" onClick={() => navigate("/bills")}>
                        <ArrowLeft />Back to Bills
                    </Button>
                </div>
            )}
            <div className="flex items-baseline gap-3 m-2">
                <h1 className="text-2xl font-semibold tracking-tight">Bills</h1>
                <span className="text-2xl font-semibold text-muted-foreground">{totalCount.toLocaleString()}</span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-4 m-2">
                <Button className="min-w-[12rem]" onClick={handleAdd}><FilePlus />Add bill</Button>
            </div>

            <Card className="p-4 m-2 rounded-2xl shadow-md border">
                <div className="flex flex-wrap items-end gap-4">
                    <DateRangeFilter label="Bill Date" from={filters.from} to={filters.to} onChange={handleDateChange} emptyLabel="All bill dates" />

                    <div className="flex flex-col gap-1 w-48">
                        <Label>Name</Label>
                        <Input
                            placeholder="Search by name"
                            value={filters.q}
                            onChange={(e) => updateFilter("q", e.target.value)}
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
                            <Label>Status</Label>
                            <Combobox
                                options={[
                                    { value: ALL, label: "All statuses" },
                                    { value: "unpaid", label: "Unpaid" },
                                    { value: "partial", label: "Partially Paid" },
                                    { value: "paid", label: "Paid" },
                                ]}
                                value={filters.status || ALL}
                                onChange={(value) => updateFilter("status", value === ALL ? "" : value as BillStatus)}
                                placeholder="All statuses"
                            />
                        </div>
                        <div className="flex flex-col gap-1">
                            <Label>Document</Label>
                            <Combobox
                                options={[
                                    { value: ALL, label: "All bills" },
                                    { value: "not_required", label: "Not required" },
                                    { value: "awaiting", label: "Awaiting document" },
                                    { value: "confirmed", label: "Document confirmed" },
                                ]}
                                value={filters.documentStatus || ALL}
                                onChange={(value) => updateFilter("documentStatus", value === ALL ? "" : value as BillDocumentStatus)}
                                placeholder="All bills"
                            />
                        </div>
                        <div className="flex flex-col gap-1">
                            <Label>Recurring</Label>
                            <Combobox
                                options={[
                                    { value: ALL, label: "All bills" },
                                    { value: "true", label: "Recurring only" },
                                    { value: "false", label: "One-off only" },
                                ]}
                                value={filters.recurring || ALL}
                                onChange={(value) => updateFilter("recurring", value === ALL ? "" : value as "true" | "false")}
                                placeholder="All bills"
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
                    ) : bills.length === 0 ? (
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
                                    <TableHead className="font-semibold text-sm text-muted-foreground">Date</TableHead>
                                    <TableHead className="font-semibold text-sm text-muted-foreground">Name</TableHead>
                                    <TableHead className="font-semibold text-sm text-muted-foreground">Amount</TableHead>
                                    <TableHead className="font-semibold text-sm text-muted-foreground">Status</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {bills.map((bill) => (
                                    <TableRow
                                        key={bill.id}
                                        className="cursor-pointer"
                                        tabIndex={0}
                                        role="button"
                                        onClick={() => openBill(bill)}
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter" || e.key === " ") {
                                                e.preventDefault()
                                                openBill(bill)
                                            }
                                        }}
                                    >
                                        <TableCell className="py-3 text-sm">
                                            <div className="flex flex-col gap-0.5">
                                                <div className="flex items-center gap-1.5">
                                                    {format(parse(bill.bill_date, "yyyy-MM-dd", new Date()), "d MMM yyyy")}
                                                    {bill.is_overdue && <AlertTriangle className="size-3.5 text-destructive" />}
                                                </div>
                                                <span className="text-xs text-muted-foreground">
                                                    Due {format(parse(bill.due_date, "yyyy-MM-dd", new Date()), "d MMM yyyy")}
                                                </span>
                                                {bill.status === "paid" && bill.transactions.length > 0 && (
                                                    <span className="text-xs text-muted-foreground">
                                                        Paid {format(new Date(bill.transactions[bill.transactions.length - 1].datetime), "d MMM yyyy")}
                                                    </span>
                                                )}
                                            </div>
                                        </TableCell>
                                        <TableCell className="py-3">
                                            <div className="flex flex-col gap-0.5 min-w-0">
                                                <span className="font-medium truncate">{bill.name}</span>
                                                <span className="text-xs text-muted-foreground truncate">{bill.account ?? "—"}</span>
                                                <span className="flex items-center gap-3 text-xs text-muted-foreground">
                                                    <span className="truncate">{bill.category ?? "—"}</span>
                                                    <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                                                        {bill.is_recurring && (
                                                            <span className="inline-flex items-center gap-1">
                                                                <Repeat className="size-3" />
                                                            </span>
                                                        )}
                                                        {bill.attachments.length > 0 && (
                                                            <Popover>
                                                                <PopoverTrigger asChild>
                                                                    <button type="button" className="inline-flex items-center gap-1 hover:text-foreground">
                                                                        <Paperclip className="size-3" />{bill.attachments.length}
                                                                    </button>
                                                                </PopoverTrigger>
                                                                <PopoverContent align="end" className="w-56 p-2">
                                                                    <div className="flex flex-col gap-1">
                                                                        {bill.attachments.map((a) => (
                                                                            <button
                                                                                key={a.id}
                                                                                type="button"
                                                                                onClick={() => handleOpenAttachment(a.id)}
                                                                                className="text-left text-sm truncate hover:underline"
                                                                            >
                                                                                {a.name}
                                                                            </button>
                                                                        ))}
                                                                    </div>
                                                                </PopoverContent>
                                                            </Popover>
                                                        )}
                                                        {bill.transactions.length > 0 && (
                                                            <Popover>
                                                                <PopoverTrigger asChild>
                                                                    <button type="button" className="inline-flex items-center gap-1 hover:text-foreground">
                                                                        <ArrowLeftRight className="size-3" />{bill.transactions.length}
                                                                    </button>
                                                                </PopoverTrigger>
                                                                <PopoverContent align="end" className="w-56 p-2">
                                                                    <div className="flex flex-col gap-1">
                                                                        {bill.transactions.map((t) => (
                                                                            <button
                                                                                key={t.id}
                                                                                type="button"
                                                                                onClick={() => navigate(`/transactions/${t.id}`)}
                                                                                className="text-left text-sm truncate hover:underline"
                                                                            >
                                                                                {t.name}
                                                                            </button>
                                                                        ))}
                                                                    </div>
                                                                </PopoverContent>
                                                            </Popover>
                                                        )}
                                                    </div>
                                                </span>
                                            </div>
                                        </TableCell>
                                        <TableCell className="py-3 text-sm">
                                            <div className="flex flex-col gap-0.5">
                                                <span>
                                                    {CURRENCIES.find((c) => c.code === bill.currency)?.symbol ?? bill.currency} {parseFloat(bill.amount).toFixed(2)}
                                                </span>
                                                {(() => {
                                                    const balance = Math.max(0, parseFloat(bill.amount) - parseFloat(bill.paid_amount))
                                                    const symbol = CURRENCIES.find((c) => c.code === bill.currency)?.symbol ?? bill.currency
                                                    return (
                                                        <span className={cn("text-xs", balance > 0 ? "text-destructive" : "text-green-600")}>
                                                            {balance > 0 ? `-${symbol} ${balance.toFixed(2)}` : `${symbol} 0.00`}
                                                        </span>
                                                    )
                                                })()}
                                            </div>
                                        </TableCell>
                                        <TableCell className="py-3">
                                            <div className="flex flex-col gap-1 items-start">
                                                <Badge variant={bill.status === "unpaid" ? "secondary" : "default"} className={STATUS_BADGE_CLASS[bill.status]}>
                                                    {STATUS_LABELS[bill.status]}
                                                </Badge>
                                                <DocumentBadge status={bill.document_status} />
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    )}
                </div>
            </Card>

            <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
                <SheetContent className="w-full sm:max-w-md overflow-y-auto">
                    <SheetHeader>
                        <SheetTitle>Bill</SheetTitle>
                        <SheetDescription className="sr-only">Bill details</SheetDescription>
                    </SheetHeader>
                    {selectedBill && (
                        <>
                            <div className="flex flex-col gap-6 mt-4">
                                <div>
                                    <div className="text-xl font-semibold">{selectedBill.name}</div>
                                    <div className="flex items-center gap-2 mt-1">
                                        <Badge variant={selectedBill.status === "unpaid" ? "secondary" : "default"} className={STATUS_BADGE_CLASS[selectedBill.status]}>
                                            {STATUS_LABELS[selectedBill.status]}
                                        </Badge>
                                        {selectedBill.is_overdue && <Badge variant="destructive">Overdue</Badge>}
                                        <DocumentBadge status={selectedBill.document_status} />
                                        {selectedBill.is_recurring && <Badge variant="outline"><Repeat className="size-3" />Recurring</Badge>}
                                    </div>
                                </div>

                                <div className="grid grid-cols-[110px_1fr] gap-y-3 gap-x-4 text-sm">
                                    <span className="text-muted-foreground">Bill Date</span>
                                    <span>{format(parse(selectedBill.bill_date, "yyyy-MM-dd", new Date()), "d MMM yyyy")}</span>

                                    <span className="text-muted-foreground">Due Date</span>
                                    <span>{format(parse(selectedBill.due_date, "yyyy-MM-dd", new Date()), "d MMM yyyy")}</span>

                                    <span className="text-muted-foreground">Amount</span>
                                    <span>
                                        {CURRENCIES.find((c) => c.code === selectedBill.currency)?.symbol ?? selectedBill.currency} {parseFloat(selectedBill.amount).toFixed(2)}
                                    </span>

                                    <span className="text-muted-foreground">Paid</span>
                                    <span>
                                        {CURRENCIES.find((c) => c.code === selectedBill.currency)?.symbol ?? selectedBill.currency} {parseFloat(selectedBill.paid_amount).toFixed(2)}
                                    </span>

                                    <span className="text-muted-foreground">Category</span>
                                    <span>{selectedBill.category ?? "—"}</span>

                                    <span className="text-muted-foreground">Account</span>
                                    <span>{selectedBill.account ?? "—"}</span>

                                    <span className="text-muted-foreground">Attachments</span>
                                    <span>
                                        {selectedBill.attachments.length > 0 ? (
                                            <div className="flex flex-col gap-1">
                                                {selectedBill.attachments.map((a) => (
                                                    <button
                                                        key={a.id}
                                                        type="button"
                                                        onClick={() => handleOpenAttachment(a.id)}
                                                        className="text-left hover:underline"
                                                    >
                                                        {a.name}
                                                    </button>
                                                ))}
                                            </div>
                                        ) : "—"}
                                    </span>

                                    <span className="text-muted-foreground">Transactions</span>
                                    <span>
                                        {selectedBill.transactions.length > 0 ? (
                                            <div className="flex flex-col gap-1">
                                                {selectedBill.transactions.map((t) => (
                                                    <button
                                                        key={t.id}
                                                        type="button"
                                                        onClick={() => navigate(`/transactions/${t.id}`)}
                                                        className="text-left hover:underline"
                                                    >
                                                        {t.name}
                                                    </button>
                                                ))}
                                            </div>
                                        ) : "—"}
                                    </span>
                                </div>
                            </div>

                            <SheetFooter className="mt-6">
                                <Button onClick={() => navigate(`/bills/${selectedBill.id}`)}>
                                    <FilePenLine />Edit
                                </Button>
                                <Alert
                                    button_text={<><Trash2 />Delete</>}
                                    title="Confirm Delete"
                                    description="This action cannot be undone. Deleted bills cannot be restored from this app."
                                    action={() => handleDelete(selectedBill.id)}
                                />
                            </SheetFooter>
                        </>
                    )}
                </SheetContent>
            </Sheet>
        </div>
    )
}

export default BillListPage
