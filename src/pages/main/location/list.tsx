import { useEffect, useRef, useState } from "react"
import { useNavigate } from "react-router-dom"
import { FilePenLine, Trash2, FilePlus, Link, X, FileText, Landmark } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select"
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
import {
    Sheet,
    SheetContent,
    SheetHeader,
    SheetFooter,
    SheetTitle,
    SheetDescription,
} from "@/components/ui/sheet"
import { LoadingState } from "@/components/loading-state"
import { Badge } from "@/components/ui/badge"
import { UserBadge } from "@/components/user-badge"
import { FiltersPopover } from "@/components/filters-popover"
import { FilterChips, type FilterChip } from "@/components/filter-chips"
import { toast } from "@/lib/toast"
import Alert from "@/lib/alertDialog"
import authService from "@/lib/authService"
import { isOwnedBy } from "@/hooks/use-current-user-id"
import { usePaginatedList } from "@/hooks/use-paginated-list"
import { searchLocations, deleteLocation, getLocation } from "@/api/locations"
import { ALL } from "@/lib/filterConstants"
import type { LocationSearchResult, LocationType } from "@/api/types"

const LOCATION_TYPE_LABELS = {
    physical: "Physical",
    online: "Online",
}

const OWNER_LABELS: Record<"mine" | "public", string> = {
    mine: "Mine",
    public: "Public",
}

function LocationListPage() {
    const navigate = useNavigate()
    const [sheetOpen, setSheetOpen] = useState(false)
    const [selectedLocation, setSelectedLocation] = useState<LocationSearchResult | null>(null)
    const [selectedUrl, setSelectedUrl] = useState<string | null>(null)
    const [search, setSearch] = useState("")
    const [owner, setOwner] = useState<"" | "mine" | "public">("")
    const [type, setType] = useState<LocationType | "">("")
    const [currentUserId, setCurrentUserId] = useState<string | null>(null)

    useEffect(() => {
        authService.getUser()
            .then((id) => setCurrentUserId(id ?? null))
            .catch((error: Error) => toast.error(error.message))
    }, [])

    const ownerParam = owner === "mine" ? (currentUserId ?? undefined) : owner === "public" ? "null" : undefined

    const {
        items: locations,
        page,
        setPage,
        totalPages,
        totalCount,
        loading,
        nextPage,
        previousPage,
        reload,
    } = usePaginatedList(({ page, pageSize }) =>
        searchLocations({ page, pageSize, q: search || undefined, owner: ownerParam, type: type || undefined })
    )

    const handleAdd = () => {
        navigate(`/locations/add`)
    }

    const openLocation = (location: LocationSearchResult) => {
        setSelectedLocation(location)
        setSheetOpen(true)
    }

    // The search view doesn't carry google_maps_url/url — fetch the full
    // record on demand. Keyed on the selected id with a cancel flag so a
    // slow response for a previously-clicked row can't overwrite the URL
    // of the one currently shown.
    const selectedLocationId = selectedLocation?.id
    useEffect(() => {
        if (!selectedLocationId) return
        let cancelled = false
        setSelectedUrl(null)
        getLocation(selectedLocationId)
            .then(({ data }) => {
                if (!cancelled) setSelectedUrl((data.type === "physical" ? data.google_maps_url : data.url) ?? null)
            })
            .catch((error: Error) => {
                if (!cancelled) toast.error(error.message)
            })
        return () => {
            cancelled = true
        }
    }, [selectedLocationId])

    const handleDelete = async (id: string) => {
        try {
            await deleteLocation(id)
            toast.success("Location deleted.")
            setSheetOpen(false)
            reload()
        } catch (error) {
            toast.error((error as Error).message)
        }
    }

    const handleOpenUrl = (url: string) => {
        window.open(url, "_blank", "noopener,noreferrer")
    }

    // Debounce the name search so typing doesn't fire a request per keystroke.
    const didMount = useRef(false)
    useEffect(() => {
        if (!didMount.current) {
            didMount.current = true
            return
        }
        const timeout = setTimeout(() => {
            setPage(1)
            reload()
        }, 300)
        return () => clearTimeout(timeout)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [search])

    const updateOwner = (value: string) => {
        setOwner(value === ALL ? "" : (value as "mine" | "public"))
        setPage(1)
        reload()
    }

    const updateType = (value: string) => {
        setType(value === ALL ? "" : (value as LocationType))
        setPage(1)
        reload()
    }

    const clearFilters = () => {
        setSearch("")
        setOwner("")
        setType("")
        setPage(1)
        reload()
    }

    const hasFilters = search || owner || type

    const chips: FilterChip[] = (
        [
            search && { key: "search", label: "Search", value: search, onRemove: () => setSearch("") },
            type && { key: "type", label: "Type", value: LOCATION_TYPE_LABELS[type as LocationType], onRemove: () => updateType(ALL) },
            owner && { key: "owner", label: "Owner", value: OWNER_LABELS[owner as "mine" | "public"], onRemove: () => updateOwner(ALL) },
        ] as (FilterChip | "" | false)[]
    ).filter((chip): chip is FilterChip => Boolean(chip))

    return (
        <div className="min-h-svh m-2">
            <div className="flex items-baseline gap-3 m-2">
                <h1 className="text-2xl font-semibold tracking-tight">Locations</h1>
                <span className="text-2xl font-semibold text-muted-foreground">{totalCount.toLocaleString()}</span>
            </div>
            <div className="m-2">
                <Button className="min-w-[12rem]" onClick={handleAdd}><FilePlus />Add location</Button>
            </div>

            <Card className="p-4 m-2 rounded-2xl shadow-md border">
                <div className="flex flex-wrap items-end gap-4">
                    <div className="flex flex-col gap-1">
                        <Label>Search</Label>
                        <Input
                            className="w-56"
                            placeholder="Search by name"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                        />
                    </div>

                    <div className="flex flex-col gap-1">
                        <Label>Type</Label>
                        <Select value={type || ALL} onValueChange={updateType}>
                            <SelectTrigger className="w-32">
                                <SelectValue placeholder="All types" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value={ALL}>All types</SelectItem>
                                {(Object.entries(LOCATION_TYPE_LABELS) as [LocationType, string][]).map(([value, label]) => (
                                    <SelectItem key={value} value={value}>{label}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>

                    <FiltersPopover>
                        <div className="flex flex-col gap-1">
                            <Label>Owner</Label>
                            <Select value={owner || ALL} onValueChange={updateOwner}>
                                <SelectTrigger className="w-full">
                                    <SelectValue placeholder="All" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value={ALL}>All</SelectItem>
                                    <SelectItem value="mine" disabled={!currentUserId}>Mine</SelectItem>
                                    <SelectItem value="public">Public</SelectItem>
                                </SelectContent>
                            </Select>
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

            <Card className="p-6 rounded-2xl shadow-md border">
                <div className="overflow-x-auto w-full">
                    {
                        loading ?
                            <LoadingState />
                        :
                        locations.length === 0 ?
                            <div className="h-20 flex text-center items-center justify-center w-full">
                                <h2>No Locations Available</h2>
                            </div>
                        :
                        <Table className="min-w-full">
                            <TableCaption>
                                <Pagination>
                                    <PaginationContent>
                                        <PaginationItem>
                                            <PaginationPrevious
                                                onClick={previousPage}
                                                className={page <= 1 ? "pointer-events-none opacity-50" : "cursor-pointer"}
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
                                    <TableHead className="font-semibold text-sm text-muted-foreground">Location</TableHead>
                                    <TableHead className="font-semibold text-sm text-muted-foreground">Type</TableHead>
                                    <TableHead className="font-semibold text-sm text-muted-foreground">Owner</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {locations.map((location) => (
                                    <TableRow
                                        key={location.id}
                                        className="cursor-pointer"
                                        tabIndex={0}
                                        role="button"
                                        onClick={() => openLocation(location)}
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter" || e.key === " ") {
                                                e.preventDefault()
                                                openLocation(location)
                                            }
                                        }}
                                    >
                                        <TableCell className="py-3">
                                            <div className="flex flex-col gap-0.5 min-w-0">
                                                <span className="font-medium truncate">{location.name}</span>
                                                <span className="flex items-center gap-3 text-xs text-muted-foreground">
                                                    <span className="inline-flex items-center gap-1">
                                                        <FileText className="size-3" />{location.transaction_count}
                                                    </span>
                                                    <span className="inline-flex items-center gap-1">
                                                        <Landmark className="size-3" />{location.account_count}
                                                    </span>
                                                </span>
                                            </div>
                                        </TableCell>
                                        <TableCell className="py-3">
                                            <div className="flex items-center gap-1.5">
                                                <Badge variant="outline">{LOCATION_TYPE_LABELS[location.type]}</Badge>
                                                {location.country && <Badge variant="outline">{location.country}</Badge>}
                                            </div>
                                        </TableCell>
                                        <TableCell className="py-3">
                                            {location.user_id == null ? (
                                                <Badge variant="outline">Public</Badge>
                                            ) : (
                                                <UserBadge username={location.username} displayName={location.display_name} />
                                            )}
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    }
                </div>
            </Card>

            <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
                <SheetContent className="w-full sm:max-w-md overflow-y-auto">
                    <SheetHeader>
                        <SheetTitle>Location</SheetTitle>
                        <SheetDescription className="sr-only">Location details</SheetDescription>
                    </SheetHeader>
                    {selectedLocation && (
                        <>
                            <div className="flex flex-col gap-6 mt-4">
                                <div className="flex items-center gap-2">
                                    <div className="text-xl font-semibold">{selectedLocation.name}</div>
                                    <Badge variant="outline">{LOCATION_TYPE_LABELS[selectedLocation.type]}</Badge>
                                    {selectedLocation.country && <Badge variant="outline">{selectedLocation.country}</Badge>}
                                    {selectedLocation.user_id == null ? (
                                        <Badge variant="outline">Public</Badge>
                                    ) : (
                                        <UserBadge username={selectedLocation.username} displayName={selectedLocation.display_name} />
                                    )}
                                </div>

                                {selectedLocation.user_id == null && (
                                    <p className="text-sm text-muted-foreground">
                                        Public locations can&apos;t be edited or deleted from this app.
                                    </p>
                                )}

                                <div className="grid grid-cols-[110px_1fr] gap-y-3 gap-x-4 text-sm">
                                    <span className="text-muted-foreground">Transactions</span>
                                    <span className="inline-flex items-center gap-1">
                                        <FileText className="size-3" />{selectedLocation.transaction_count.toLocaleString()}
                                    </span>

                                    <span className="text-muted-foreground">Accounts</span>
                                    <span className="inline-flex items-center gap-1">
                                        <Landmark className="size-3" />{selectedLocation.account_count.toLocaleString()}
                                    </span>
                                </div>

                                {selectedUrl && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        className="self-start"
                                        onClick={() => handleOpenUrl(selectedUrl)}
                                    >
                                        <Link />{selectedUrl}
                                    </Button>
                                )}
                            </div>

                            <SheetFooter className="mt-6">
                                {isOwnedBy(selectedLocation.user_id, currentUserId) && (
                                    <>
                                        <Button onClick={() => navigate(`/locations/${selectedLocation.id}`)}>
                                            <FilePenLine />Edit
                                        </Button>
                                        <Alert
                                            button_text={<><Trash2 />Delete</>}
                                            title="Confirm Delete"
                                            description="This action cannot be undone and cannot be reversed from this app."
                                            action={() => handleDelete(selectedLocation.id)}
                                        />
                                    </>
                                )}
                                <Button
                                    variant="outline"
                                    onClick={() => navigate(`/transactions?source_location=${encodeURIComponent(selectedLocation.name)}`)}
                                >
                                    <FileText />View Transactions
                                </Button>
                            </SheetFooter>
                        </>
                    )}
                </SheetContent>
            </Sheet>
        </div>
    )
}

export default LocationListPage
