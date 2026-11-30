import { useEffect, useRef, useState } from "react"
import { useParams, useNavigate } from "react-router-dom"
import { CalendarIcon, Ban, RotateCcw, Download, ArrowRight } from "lucide-react"
import { toast } from "@/lib/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
    Form,
    FormField,
    FormItem,
    FormLabel,
    FormControl,
    FormDescription,
    FormMessage,
} from "@/components/ui/form"
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select"
import { format } from "date-fns"
import { Calendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Card, CardHeader, CardTitle } from "@/components/ui/card"
import { LoadingState } from "@/components/loading-state"
import { Badge } from "@/components/ui/badge"
import { Combobox, type ComboboxOption } from "@/components/ui/combobox"
import { CreatableCombobox, isNewComboboxValue, comboboxNewValueName } from "@/components/ui/creatable-combobox"
import { LinkedItemsSection } from "@/components/linked-items-section"
import { resolveAccountId, resolveLocationId } from "@/lib/creatable"
import { useCurrentUserId, isOwnedBy } from "@/hooks/use-current-user-id"
import Alert from "@/lib/alertDialog"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import { z } from "zod"
import { cn } from "@/lib/utils"
import { AmountDisplay, AMOUNT_META } from "@/components/amount-display"
import { useCachedResource } from "@/hooks/use-cached-resource"
import { getTransaction, updateTransaction, deactivateTransaction, reactivateTransaction } from "@/api/transactions"
import { searchAccounts } from "@/api/accounts"
import { searchCategories } from "@/api/categories"
import { searchTags } from "@/api/tags"
import { listTransactionTags, linkTag, unlinkTag } from "@/api/transactionTags"
import { searchAttachments, getAttachment } from "@/api/attachments"
import { listTransactionAttachments, linkAttachment, unlinkAttachment } from "@/api/transactionAttachments"
import { searchBudgets } from "@/api/budgets"
import { listTransactionBudgets, linkBudget, unlinkBudget } from "@/api/transactionBudgets"
import { listAccountLocations } from "@/api/accountLocations"
import { CURRENCIES } from "@/lib/currencies"
import { COUNTRIES } from "@/lib/countries"
import { FILTER_OPTIONS_PAGE_SIZE } from "@/lib/filterConstants"
import type { Tag, Attachment, Budget, Transaction, TransactionPatch, TransactionType } from "@/api/types"

// Filter-dropdown source: up to 1000 rows in one call (vs. the plain list
// endpoints' 100-row cap), same as the transactions-list filter. Note this
// view is active-only — if this transaction's own source/destination/
// category has since been deactivated, it won't be in these results, and
// the Combobox will show its placeholder instead of the real name.
const ACCOUNT_CATEGORY_PAGE_SIZE = 1000

const formSchema = z.object({
    date: z.date({ required_error: "Date is required" }),
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, { message: "Use HH:MM (24-hour)" }),
    name: z.string()
        .min(1, { message: "Name is required" })
        .max(255, { message: "Name must be less than 255 characters" }),
    type: z.enum(["expenditure", "income", "transfer"]),
    amount: z.coerce.number()
        .min(0, { message: "Amount must be zero or greater" })
        .transform((val) => parseFloat(val.toFixed(2))),
    currency_code: z.string().length(3, { message: "Select a currency" }),
    category_id: z.string().nullable().optional(),
    source_account_id: z.string({ required_error: "Source account is required" }).min(1, { message: "Source account is required" }),
    destination_account_id: z.string({ required_error: "Destination account is required" }).min(1, { message: "Destination account is required" }),
    source_location_id: z.string().nullable().optional(),
    destination_location_id: z.string().nullable().optional(),
    // Only used (and required) when the respective *_location_id above is a
    // not-yet-created location — the backend requires a country on any new
    // physical location, and these inline-created ones are always physical.
    source_location_country: z.string().optional(),
    destination_location_country: z.string().optional(),
}).superRefine((data, ctx) => {
    if (isNewComboboxValue(data.source_location_id) && !data.source_location_country) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Country is required for a new location", path: ["source_location_country"] })
    }
    if (isNewComboboxValue(data.destination_location_id) && !data.destination_location_country) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Country is required for a new location", path: ["destination_location_country"] })
    }
})

const TYPE_LABELS: Record<TransactionType, string> = {
    expenditure: "Expenditure",
    income: "Income",
    transfer: "Transfer",
}

const TYPE_ACTIVE_CLASSES: Record<TransactionType, string> = {
    expenditure: "bg-red-600 text-white border-red-600 hover:bg-red-600",
    income: "bg-green-600 text-white border-green-600 hover:bg-green-600",
    transfer: "bg-blue-600 text-white border-blue-600 hover:bg-blue-600",
}

function TransactionEditPage() {
    const { transaction_id } = useParams<{ transaction_id: string }>()
    const navigate = useNavigate()

    const [transaction, setTransaction] = useState<Transaction | null>(null)
    const currentUserId = useCurrentUserId()
    const owned = isOwnedBy(transaction?.user_id, currentUserId)
    const [loading, setLoading] = useState(true)

    const { data: accountsData } = useCachedResource("accounts:search", () => searchAccounts({ pageSize: ACCOUNT_CATEGORY_PAGE_SIZE }))
    const { data: categoriesData } = useCachedResource("categories:search", () => searchCategories({ pageSize: ACCOUNT_CATEGORY_PAGE_SIZE }))
    const { data: tagsData } = useCachedResource("tags:search", () => searchTags({ pageSize: FILTER_OPTIONS_PAGE_SIZE }))
    const { data: attachmentsData } = useCachedResource("attachments:search", () => searchAttachments({ pageSize: FILTER_OPTIONS_PAGE_SIZE }))
    const { data: budgetsData } = useCachedResource("budgets:search", () => searchBudgets({ pageSize: FILTER_OPTIONS_PAGE_SIZE }))
    const accounts = accountsData ?? []
    const categories = categoriesData ?? []
    const tagOptions: ComboboxOption[] = (tagsData ?? []).map((t) => ({ value: t.id, label: t.name }))
    const attachmentOptions: ComboboxOption[] = (attachmentsData ?? []).map((a) => ({ value: a.id, label: a.name }))
    const budgetOptions: ComboboxOption[] = (budgetsData ?? []).map((b) => ({ value: b.id, label: b.name }))

    const [linkedTags, setLinkedTags] = useState<Tag[]>([])
    const [linkedTagsLoading, setLinkedTagsLoading] = useState(true)
    const [linkedAttachments, setLinkedAttachments] = useState<Attachment[]>([])
    const [linkedAttachmentsLoading, setLinkedAttachmentsLoading] = useState(true)
    const [linkedBudgets, setLinkedBudgets] = useState<Budget[]>([])
    const [linkedBudgetsLoading, setLinkedBudgetsLoading] = useState(true)
    const [sourceLocationOptions, setSourceLocationOptions] = useState<ComboboxOption[]>([])
    const [destinationLocationOptions, setDestinationLocationOptions] = useState<ComboboxOption[]>([])

    const form = useForm<z.infer<typeof formSchema>>({ resolver: zodResolver(formSchema) })
    const {
        formState: { errors, isSubmitting },
    } = form

    // Live preview only — react-hook-form's watch, not a source of truth.
    const previewType = form.watch("type")
    const previewAmount = form.watch("amount")
    const previewCurrency = form.watch("currency_code")
    const sourceAccountId = form.watch("source_account_id")
    const destinationAccountId = form.watch("destination_account_id")

    // Each leg's location must already be linked (via account_locations) to
    // that same leg's account — independently, not a shared/merged list —
    // so each side gets its own option fetch, scoped to its own account and
    // refetched whenever that account changes. On an actual account change,
    // the current location defaults to the new account's first linked
    // location (alphabetical, per the backend's ordering) unless it's
    // already valid for that account. The very first run — this
    // transaction's own existing source/destination loading in via
    // fetchTransaction's form.reset — is skipped so opening the edit page
    // can't fill in a location the transaction didn't already have.
    const previousSourceAccountIdRef = useRef<string | undefined>(undefined)
    useEffect(() => {
        // A brand-new (not-yet-created) account has no linked locations to
        // fetch — any location typed for it is necessarily a new one too.
        if (!sourceAccountId || isNewComboboxValue(sourceAccountId)) {
            setSourceLocationOptions([])
            return
        }
        let cancelled = false
        listAccountLocations(sourceAccountId, { pageSize: 100 }).then(({ data }) => {
            if (cancelled) return
            const options = data.map((location) => ({ value: location.id, label: location.name }))
            setSourceLocationOptions(options)

            const previous = previousSourceAccountIdRef.current
            if (previous !== undefined && previous !== sourceAccountId) {
                const currentValue = form.getValues("source_location_id")
                if (!currentValue || !options.some((option) => option.value === currentValue)) {
                    form.setValue("source_location_id", options[0]?.value ?? null)
                }
            }
            previousSourceAccountIdRef.current = sourceAccountId
        }).catch((error: Error) => toast.error(error.message))
        return () => {
            cancelled = true
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [sourceAccountId])

    const previousDestinationAccountIdRef = useRef<string | undefined>(undefined)
    useEffect(() => {
        if (!destinationAccountId || isNewComboboxValue(destinationAccountId)) {
            setDestinationLocationOptions([])
            return
        }
        let cancelled = false
        listAccountLocations(destinationAccountId, { pageSize: 100 }).then(({ data }) => {
            if (cancelled) return
            const options = data.map((location) => ({ value: location.id, label: location.name }))
            setDestinationLocationOptions(options)

            const previous = previousDestinationAccountIdRef.current
            if (previous !== undefined && previous !== destinationAccountId) {
                const currentValue = form.getValues("destination_location_id")
                if (!currentValue || !options.some((option) => option.value === currentValue)) {
                    form.setValue("destination_location_id", options[0]?.value ?? null)
                }
            }
            previousDestinationAccountIdRef.current = destinationAccountId
        }).catch((error: Error) => toast.error(error.message))
        return () => {
            cancelled = true
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [destinationAccountId])

    const fetchTransaction = async () => {
        try {
            const { data } = await getTransaction(transaction_id!)
            setTransaction(data)
            const dt = new Date(data.datetime)
            form.reset({
                date: dt,
                time: dt.toLocaleTimeString("en-GB", {
                    hour: "2-digit",
                    minute: "2-digit",
                    hour12: false,
                    timeZone: "Asia/Kuala_Lumpur",
                }),
                name: data.name ?? "",
                type: data.type,
                amount: parseFloat(data.amount),
                currency_code: data.currency_code,
                category_id: data.category_id ?? null,
                source_account_id: data.source_account_id,
                destination_account_id: data.destination_account_id,
                source_location_id: data.source_location_id ?? null,
                destination_location_id: data.destination_location_id ?? null,
                source_location_country: "",
                destination_location_country: "",
            })
        } catch (error) {
            toast.error((error as Error).message)
        } finally {
            setLoading(false)
        }
    }

    const fetchLinkedTags = async () => {
        setLinkedTagsLoading(true)
        try {
            const { data } = await listTransactionTags(transaction_id!, { pageSize: 100 })
            setLinkedTags(data)
        } catch (error) {
            toast.error((error as Error).message)
        } finally {
            setLinkedTagsLoading(false)
        }
    }

    const fetchLinkedAttachments = async () => {
        setLinkedAttachmentsLoading(true)
        try {
            const { data } = await listTransactionAttachments(transaction_id!, { pageSize: 100 })
            setLinkedAttachments(data)
        } catch (error) {
            toast.error((error as Error).message)
        } finally {
            setLinkedAttachmentsLoading(false)
        }
    }

    const fetchLinkedBudgets = async () => {
        setLinkedBudgetsLoading(true)
        try {
            const { data } = await listTransactionBudgets(transaction_id!, { pageSize: 100 })
            setLinkedBudgets(data)
        } catch (error) {
            toast.error((error as Error).message)
        } finally {
            setLinkedBudgetsLoading(false)
        }
    }

    useEffect(() => {
        fetchTransaction()
        fetchLinkedTags()
        fetchLinkedAttachments()
        fetchLinkedBudgets()
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [transaction_id])

    const countryOptions: ComboboxOption[] = COUNTRIES.map((c) => ({ value: c.code, label: c.name }))
    const accountOptions: ComboboxOption[] = accounts.map((a) => ({ value: a.id, label: a.name }))
    const categoryOptions: ComboboxOption[] = categories.map((c) => ({ value: c.id, label: c.name }))

    const onSubmit = async (data: z.infer<typeof formSchema>) => {
        try {
            // Any account/location typed with no match gets created here,
            // before the transaction patch — resolveLocationId needs the
            // leg's own (now-real) account id to link the new location to.
            const sourceAccountId = await resolveAccountId(data.source_account_id)
            const destinationAccountId = await resolveAccountId(data.destination_account_id)
            const sourceLocationId = await resolveLocationId(data.source_location_id, sourceAccountId, data.source_location_country)
            const destinationLocationId = await resolveLocationId(data.destination_location_id, destinationAccountId, data.destination_location_country)

            const datePart = data.date.toLocaleDateString("en-CA", { timeZone: "Asia/Kuala_Lumpur" })
            const patch: TransactionPatch = {
                // Explicit +08:00 offset required — Asia/Kuala_Lumpur has no
                // DST, so this is always correct, and the backend now hard-
                // rejects a naive datetime (see app/db/transaction_operation.py
                // in dompet — a naive value was silently misread as UTC,
                // which is what corrupted the Firefly-migrated rows and 8
                // real user-created transactions before being fixed).
                datetime: `${datePart}T${data.time}:00+08:00`,
                type: data.type,
                amount: data.amount,
                currency_code: data.currency_code,
                category_id: data.category_id || undefined,
                source_account_id: sourceAccountId,
                destination_account_id: destinationAccountId,
                source_location_id: sourceLocationId,
                destination_location_id: destinationLocationId,
            }
            // Never send a blank name — omit it rather than trust the backend to reject it.
            if (data.name && data.name.trim() !== "") {
                patch.name = data.name.trim()
            }
            await updateTransaction(transaction_id!, patch)
            toast.success("Transaction updated")
            navigate("/transactions")
        } catch (error) {
            toast.error((error as Error).message)
        }
    }

    const onBack = () => navigate(-1)

    const handleOpenAttachment = async (attachmentId: string) => {
        // Linked-attachment listings no longer carry a download_url (listing
        // many attachments shouldn't pay for an S3 presigned-URL generation
        // per row) — fetch one on demand for the attachment being opened.
        const newTab = window.open("", "_blank")
        try {
            const { data } = await getAttachment(attachmentId)
            if (newTab && data.download_url) newTab.location.href = data.download_url
        } catch (error) {
            if (newTab) newTab.close()
            toast.error((error as Error).message)
        }
    }

    const handleToggleActive = async () => {
        try {
            if (transaction!.is_active) {
                await deactivateTransaction(transaction_id!)
                toast.success("Transaction deactivated")
            } else {
                await reactivateTransaction(transaction_id!)
                toast.success("Transaction reactivated")
            }
            fetchTransaction()
        } catch (error) {
            toast.error((error as Error).message)
        }
    }

    return (
        <div className="min-h-svh m-2 items-center justify-center">
            <Card className="flex flex-col p-6 rounded-2xl shadow-md border items-start justify-start">
                <CardHeader className="pt-0 pb-4 w-full">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                        <CardTitle>Transaction ID: {transaction_id}</CardTitle>
                        {transaction && owned && (
                            <div className="flex items-center gap-2">
                                <Badge variant={transaction.is_active ? "secondary" : "outline"}>
                                    {transaction.is_active ? "Active" : "Inactive"}
                                </Badge>
                                <Alert
                                    button_text={transaction.is_active ? <><Ban />Deactivate</> : <><RotateCcw />Reactivate</>}
                                    title={transaction.is_active ? "Deactivate Transaction" : "Reactivate Transaction"}
                                    description={
                                        transaction.is_active
                                            ? "This will mark the transaction inactive. It can be reactivated later."
                                            : "This will restore the transaction to active status."
                                    }
                                    action={handleToggleActive}
                                />
                                <Button
                                    type="button"
                                    variant="outline"
                                    disabled
                                    title="Rollback requires picking a prior operation, but no endpoint yet exists to list a transaction's operation history."
                                >
                                    Rollback
                                </Button>
                            </div>
                        )}
                    </div>
                </CardHeader>
                {loading || currentUserId === undefined ? (
                    <LoadingState />
                ) : !owned ? (
                    <p className="text-sm text-muted-foreground">
                        This transaction belongs to another user (you can see it through a shared budget), so it can&apos;t be edited here.
                    </p>
                ) : (
                    <Form {...form}>
                        <form className="w-full max-w-screen-md flex flex-col gap-6" onSubmit={form.handleSubmit(onSubmit)}>
                            {/* Live amount preview */}
                            <div className="flex justify-center py-2">
                                <AmountDisplay
                                    transaction={{ type: previewType, amount: previewAmount, currency: previewCurrency }}
                                    className="text-3xl"
                                />
                            </div>

                            {/* Type Field — icon toggle group instead of a plain dropdown */}
                            <FormField
                                control={form.control}
                                name="type"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel>Type</FormLabel>
                                        <div className="grid grid-cols-3 gap-2">
                                            {(Object.entries(TYPE_LABELS) as [TransactionType, string][]).map(([value, label]) => {
                                                const { Icon } = AMOUNT_META[value]
                                                const active = field.value === value
                                                return (
                                                    <button
                                                        key={value}
                                                        type="button"
                                                        onClick={() => field.onChange(value)}
                                                        className={cn(
                                                            "flex items-center justify-center gap-1.5 rounded-md border px-2 py-1.5 text-xs font-medium transition-colors",
                                                            active ? TYPE_ACTIVE_CLASSES[value] : "hover:bg-muted"
                                                        )}
                                                    >
                                                        <Icon className="size-3.5" />
                                                        {label}
                                                    </button>
                                                )
                                            })}
                                        </div>
                                        <FormDescription>
                                            Purely descriptive — both accounts below are always your own accounts, there is no separate external/system account.
                                        </FormDescription>
                                        <FormMessage>{errors.type?.message}</FormMessage>
                                    </FormItem>
                                )}
                            />

                            {/* Amount + Currency — one compound control */}
                            <div>
                                <Label>Amount</Label>
                                <div className="flex gap-2 mt-2">
                                    <FormField
                                        control={form.control}
                                        name="currency_code"
                                        render={({ field }) => (
                                            <FormItem className="w-24 shrink-0">
                                                <Select onValueChange={field.onChange} value={field.value}>
                                                    <FormControl>
                                                        <SelectTrigger>
                                                            <SelectValue placeholder="Currency">
                                                                {CURRENCIES.find((c) => c.code === field.value)?.symbol ?? field.value}
                                                            </SelectValue>
                                                        </SelectTrigger>
                                                    </FormControl>
                                                    <SelectContent>
                                                        {CURRENCIES.map((currency) => (
                                                            <SelectItem key={currency.code} value={currency.code}>
                                                                {currency.symbol} {currency.code}
                                                            </SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                                <FormMessage>{errors.currency_code?.message}</FormMessage>
                                            </FormItem>
                                        )}
                                    />
                                    <FormField
                                        control={form.control}
                                        name="amount"
                                        render={({ field }) => (
                                            <FormItem className="flex-1">
                                                <FormControl>
                                                    <Input type="number" step="0.01" placeholder="0.00" {...field} />
                                                </FormControl>
                                                <FormMessage>{errors.amount?.message}</FormMessage>
                                            </FormItem>
                                        )}
                                    />
                                </div>
                            </div>

                            {/* Name Field */}
                            <FormField
                                control={form.control}
                                name="name"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel>Name</FormLabel>
                                        <FormControl>
                                            <Input placeholder="Transaction Name" {...field} />
                                        </FormControl>
                                        <FormDescription />
                                        <FormMessage>{errors.name?.message}</FormMessage>
                                    </FormItem>
                                )}
                            />

                            {/* Date + Time — stack on mobile, side by side from sm: up */}
                            <div className="flex flex-col sm:flex-row gap-4">
                                <FormField
                                    control={form.control}
                                    name="date"
                                    render={({ field }) => (
                                        <FormItem className="flex-1">
                                            <FormLabel>Date</FormLabel>
                                            <Popover>
                                                <PopoverTrigger asChild>
                                                    <FormControl>
                                                        <Button variant="outline" className="w-full justify-start font-normal">
                                                            <CalendarIcon />
                                                            {field.value ? format(field.value, "PPP") : <span>Pick a date</span>}
                                                        </Button>
                                                    </FormControl>
                                                </PopoverTrigger>
                                                <PopoverContent align="start">
                                                    <Calendar
                                                        mode="single"
                                                        selected={field.value}
                                                        onSelect={field.onChange}
                                                        disabled={(date) => date > new Date() || date < new Date("1900-01-01")}
                                                        defaultMonth={field.value}
                                                        initialFocus
                                                    />
                                                </PopoverContent>
                                            </Popover>
                                            <FormDescription />
                                            <FormMessage>{errors.date?.message}</FormMessage>
                                        </FormItem>
                                    )}
                                />

                                <FormField
                                    control={form.control}
                                    name="time"
                                    render={({ field }) => (
                                        <FormItem className="sm:w-40">
                                            <FormLabel>Time</FormLabel>
                                            <FormControl>
                                                <Input type="time" {...field} />
                                            </FormControl>
                                            <FormDescription />
                                            <FormMessage>{errors.time?.message}</FormMessage>
                                        </FormItem>
                                    )}
                                />
                            </div>

                            {/* Category Field */}
                            <FormField
                                control={form.control}
                                name="category_id"
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel>Category</FormLabel>
                                        <Combobox
                                            options={categoryOptions}
                                            value={field.value}
                                            onChange={field.onChange}
                                            placeholder="Select a category (optional)"
                                            searchPlaceholder="Search categories"
                                            emptyText="No category found"
                                        />
                                        <FormDescription />
                                        <FormMessage>{errors.category_id?.message}</FormMessage>
                                    </FormItem>
                                )}
                            />

                            {/* Source → Destination, each paired with its own Location — stack on mobile, side by side from sm: up */}
                            <div className="flex flex-col sm:flex-row gap-4">
                                <div className="flex-1 min-w-0 flex flex-col gap-4">
                                    <FormField
                                        control={form.control}
                                        name="source_account_id"
                                        render={({ field }) => (
                                            <FormItem>
                                                <FormLabel>Source Account</FormLabel>
                                                <CreatableCombobox
                                                    options={accountOptions}
                                                    value={field.value}
                                                    onChange={field.onChange}
                                                    placeholder="Select or type the source account"
                                                    searchPlaceholder="Search or type a new account name"
                                                    emptyText="No account found"
                                                />
                                                <FormDescription>Account the money/activity originates from.</FormDescription>
                                                {isNewComboboxValue(field.value) && (
                                                    <p className="text-xs text-destructive">
                                                        &quot;{comboboxNewValueName(field.value)}&quot; doesn&apos;t exist — a new account will be created when you submit.
                                                    </p>
                                                )}
                                                <FormMessage>{errors.source_account_id?.message}</FormMessage>
                                            </FormItem>
                                        )}
                                    />

                                    <FormField
                                        control={form.control}
                                        name="source_location_id"
                                        render={({ field }) => (
                                            <FormItem>
                                                <FormLabel>Source Location</FormLabel>
                                                <CreatableCombobox
                                                    options={sourceLocationOptions}
                                                    value={field.value}
                                                    onChange={field.onChange}
                                                    placeholder="No location (optional)"
                                                    searchPlaceholder="Search or type a new location name"
                                                    emptyText={sourceAccountId ? "No locations linked to this account" : "Select an account first"}
                                                />
                                                <FormDescription>Must be linked to this account.</FormDescription>
                                                {isNewComboboxValue(field.value) && (
                                                    <p className="text-xs text-destructive">
                                                        &quot;{comboboxNewValueName(field.value)}&quot; doesn&apos;t exist — a new location will be created and linked to this account when you submit.
                                                    </p>
                                                )}
                                                <FormMessage>{errors.source_location_id?.message}</FormMessage>
                                            </FormItem>
                                        )}
                                    />

                                    {isNewComboboxValue(form.watch("source_location_id")) && (
                                        <FormField
                                            control={form.control}
                                            name="source_location_country"
                                            render={({ field }) => (
                                                <FormItem>
                                                    <FormLabel>New Location&apos;s Country</FormLabel>
                                                    <Combobox
                                                        options={countryOptions}
                                                        value={field.value || null}
                                                        onChange={field.onChange}
                                                        placeholder="Select a country"
                                                        searchPlaceholder="Search countries"
                                                        emptyText="No country found"
                                                    />
                                                    <FormMessage>{errors.source_location_country?.message}</FormMessage>
                                                </FormItem>
                                            )}
                                        />
                                    )}
                                </div>

                                <ArrowRight className="size-4 text-muted-foreground shrink-0 self-center rotate-90 sm:rotate-0" />

                                <div className="flex-1 min-w-0 flex flex-col gap-4">
                                    <FormField
                                        control={form.control}
                                        name="destination_account_id"
                                        render={({ field }) => (
                                            <FormItem>
                                                <FormLabel>Destination Account</FormLabel>
                                                <CreatableCombobox
                                                    options={accountOptions}
                                                    value={field.value}
                                                    onChange={field.onChange}
                                                    placeholder="Select or type the destination account"
                                                    searchPlaceholder="Search or type a new account name"
                                                    emptyText="No account found"
                                                />
                                                <FormDescription>Account the money/activity goes to.</FormDescription>
                                                {isNewComboboxValue(field.value) && (
                                                    <p className="text-xs text-destructive">
                                                        &quot;{comboboxNewValueName(field.value)}&quot; doesn&apos;t exist — a new account will be created when you submit.
                                                    </p>
                                                )}
                                                <FormMessage>{errors.destination_account_id?.message}</FormMessage>
                                            </FormItem>
                                        )}
                                    />

                                    <FormField
                                        control={form.control}
                                        name="destination_location_id"
                                        render={({ field }) => (
                                            <FormItem>
                                                <FormLabel>Destination Location</FormLabel>
                                                <CreatableCombobox
                                                    options={destinationLocationOptions}
                                                    value={field.value}
                                                    onChange={field.onChange}
                                                    placeholder="No location (optional)"
                                                    searchPlaceholder="Search or type a new location name"
                                                    emptyText={destinationAccountId ? "No locations linked to this account" : "Select an account first"}
                                                />
                                                <FormDescription>Must be linked to this account.</FormDescription>
                                                {isNewComboboxValue(field.value) && (
                                                    <p className="text-xs text-destructive">
                                                        &quot;{comboboxNewValueName(field.value)}&quot; doesn&apos;t exist — a new location will be created and linked to this account when you submit.
                                                    </p>
                                                )}
                                                <FormMessage>{errors.destination_location_id?.message}</FormMessage>
                                            </FormItem>
                                        )}
                                    />

                                    {isNewComboboxValue(form.watch("destination_location_id")) && (
                                        <FormField
                                            control={form.control}
                                            name="destination_location_country"
                                            render={({ field }) => (
                                                <FormItem>
                                                    <FormLabel>New Location&apos;s Country</FormLabel>
                                                    <Combobox
                                                        options={countryOptions}
                                                        value={field.value || null}
                                                        onChange={field.onChange}
                                                        placeholder="Select a country"
                                                        searchPlaceholder="Search countries"
                                                        emptyText="No country found"
                                                    />
                                                    <FormMessage>{errors.destination_location_country?.message}</FormMessage>
                                                </FormItem>
                                            )}
                                        />
                                    )}
                                </div>
                            </div>

                            <div className="flex flex-col gap-8 pt-6 border-t">
                                <LinkedItemsSection
                                    title="Tags"
                                    linkedItems={linkedTags}
                                    linkedLoading={linkedTagsLoading}
                                    options={tagOptions}
                                    comboboxPlaceholder="Select a tag to link"
                                    renderItemLabel={(tag) => tag.name}
                                    onLink={async (tagId) => {
                                        try {
                                            await linkTag(transaction_id!, tagId)
                                            fetchLinkedTags()
                                        } catch (error) {
                                            toast.error((error as Error).message)
                                        }
                                    }}
                                    onUnlink={async (tag) => {
                                        try {
                                            await unlinkTag(transaction_id!, tag.id)
                                            fetchLinkedTags()
                                        } catch (error) {
                                            toast.error((error as Error).message)
                                        }
                                    }}
                                />

                                <LinkedItemsSection
                                    title="Attachments"
                                    linkedItems={linkedAttachments}
                                    linkedLoading={linkedAttachmentsLoading}
                                    options={attachmentOptions}
                                    comboboxPlaceholder="Select an attachment to link"
                                    renderItemLabel={(attachment) => attachment.name}
                                    renderItemExtra={(attachment) => (
                                        <button
                                            type="button"
                                            title="Download"
                                            onClick={() => handleOpenAttachment(attachment.id)}
                                        >
                                            <Download className="size-3" />
                                        </button>
                                    )}
                                    onLink={async (attachmentId) => {
                                        try {
                                            await linkAttachment(transaction_id!, attachmentId)
                                            fetchLinkedAttachments()
                                        } catch (error) {
                                            toast.error((error as Error).message)
                                        }
                                    }}
                                    onUnlink={async (attachment) => {
                                        try {
                                            await unlinkAttachment(transaction_id!, attachment.id)
                                            fetchLinkedAttachments()
                                        } catch (error) {
                                            toast.error((error as Error).message)
                                        }
                                    }}
                                />

                                <LinkedItemsSection
                                    title="Budgets"
                                    linkedItems={linkedBudgets}
                                    linkedLoading={linkedBudgetsLoading}
                                    options={budgetOptions}
                                    comboboxPlaceholder="Select a budget to link"
                                    renderItemLabel={(budget) => budget.name}
                                    onLink={async (budgetId) => {
                                        try {
                                            await linkBudget(transaction_id!, budgetId)
                                            fetchLinkedBudgets()
                                        } catch (error) {
                                            toast.error((error as Error).message)
                                        }
                                    }}
                                    onUnlink={async (budget) => {
                                        try {
                                            await unlinkBudget(transaction_id!, budget.id)
                                            fetchLinkedBudgets()
                                        } catch (error) {
                                            toast.error((error as Error).message)
                                        }
                                    }}
                                />
                            </div>

                            <div className="flex flex-col gap-2 w-full max-w-xs">
                                <Button type="submit" disabled={isSubmitting}>Submit</Button>
                                <Button type="button" onClick={onBack}>Back</Button>
                            </div>
                        </form>
                    </Form>
                )}
            </Card>
        </div>
    )
}

export default TransactionEditPage
