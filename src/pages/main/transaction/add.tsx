import { useEffect, useState, type Dispatch, type SetStateAction } from "react"
import { useNavigate, useSearchParams } from "react-router-dom"
import { CalendarIcon, ArrowRight, X, Sparkles } from "lucide-react"
import { toast } from "@/lib/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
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
import { Combobox, type ComboboxOption } from "@/components/ui/combobox"
import { CreatableCombobox, isNewComboboxValue, comboboxNewValueName } from "@/components/ui/creatable-combobox"
import { LinkedItemsSection } from "@/components/linked-items-section"
import { resolveAccountId, resolveLocationId } from "@/lib/creatable"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import { z } from "zod"
import { cn } from "@/lib/utils"
import { AmountDisplay, AMOUNT_META } from "@/components/amount-display"
import { useCachedResource } from "@/hooks/use-cached-resource"
import { createTransaction } from "@/api/transactions"
import { searchAccounts } from "@/api/accounts"
import { searchCategories } from "@/api/categories"
import { searchTags } from "@/api/tags"
import { linkTag } from "@/api/transactionTags"
import { searchAttachments } from "@/api/attachments"
import { linkAttachment } from "@/api/transactionAttachments"
import { searchBudgets } from "@/api/budgets"
import { linkBudget } from "@/api/transactionBudgets"
import { listAccountLocations } from "@/api/accountLocations"
import { getStagedTransaction, createStagedTransaction, updateStagedTransaction, approveStagedTransaction } from "@/api/stagedTransactions"
import { searchTransactionSuggestions, currentTzOffset } from "@/api/transactionSuggestions"
import { CURRENCIES } from "@/lib/currencies"
import { COUNTRIES } from "@/lib/countries"
import { FILTER_OPTIONS_PAGE_SIZE } from "@/lib/filterConstants"
import type { TagSearchResult, AttachmentSearchResult, BudgetSearchResult, TransactionType, StagedTransaction, TransactionSuggestion } from "@/api/types"

// Filter-dropdown source: up to 1000 rows in one call (vs. the plain list
// endpoints' 100-row cap), same as the transactions-list filter.
const ACCOUNT_CATEGORY_PAGE_SIZE = 1000

// Loose on purpose: "Save as Draft" can submit this half-filled (a draft
// only checks SHAPE here, never presence — see the manual completeness
// check in onSubmit, which is where "Submit" alone enforces presence).
const formSchema = z.object({
    date: z.date().nullable().optional(),
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, { message: "Use HH:MM (24-hour)" }),
    name: z.string().max(255, { message: "Name must be less than 255 characters" }).optional(),
    type: z.enum(["expenditure", "income", "transfer"]).nullable().optional(),
    amount: z.string().optional()
        .refine((val) => !val || (!isNaN(Number(val)) && Number(val) >= 0), { message: "Amount must be zero or greater" }),
    currency_code: z.string().nullable().optional(),
    category_id: z.string().nullable().optional(),
    source_account_id: z.string().nullable().optional(),
    destination_account_id: z.string().nullable().optional(),
    source_location_id: z.string().nullable().optional(),
    destination_location_id: z.string().nullable().optional(),
    // Only used (and required) when the respective *_location_id above is a
    // not-yet-created location — the backend requires a country on any new
    // physical location, and these inline-created ones are always physical.
    source_location_country: z.string().optional(),
    destination_location_country: z.string().optional(),
    notes: z.string().optional(),
}).superRefine((data, ctx) => {
    if (isNewComboboxValue(data.source_location_id) && !data.source_location_country) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Country is required for a new location", path: ["source_location_country"] })
    }
    if (isNewComboboxValue(data.destination_location_id) && !data.destination_location_country) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Country is required for a new location", path: ["destination_location_country"] })
    }
    // A location is only valid relative to its own leg's account -- same
    // rule the backend enforces, checked here too since a CreatableCombobox
    // lets you type a new location name even with no account chosen yet.
    if (data.source_location_id && !data.source_account_id) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Select a source account first", path: ["source_location_id"] })
    }
    if (data.destination_location_id && !data.destination_account_id) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Select a destination account first", path: ["destination_location_id"] })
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

function timeString(date: Date) {
    return date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kuala_Lumpur" })
}

function TransactionAddPage() {
    const navigate = useNavigate()
    const [searchParams] = useSearchParams()
    // Set when arriving from the Transactions list's Drafts tab — resumes
    // and (on Submit) approves that draft instead of creating a free-
    // standing transaction. See onSubmit/onSaveDraft.
    const draftId = searchParams.get("draft")

    const { data: accountsData } = useCachedResource("accounts:search", () => searchAccounts({ pageSize: ACCOUNT_CATEGORY_PAGE_SIZE }))
    const { data: categoriesData } = useCachedResource("categories:search", () => searchCategories({ pageSize: ACCOUNT_CATEGORY_PAGE_SIZE }))
    const { data: tagsData } = useCachedResource("tags:search", () => searchTags({ pageSize: FILTER_OPTIONS_PAGE_SIZE }))
    const { data: attachmentsData } = useCachedResource("attachments:search", () => searchAttachments({ pageSize: FILTER_OPTIONS_PAGE_SIZE }))
    const { data: budgetsData } = useCachedResource("budgets:search", () => searchBudgets({ pageSize: FILTER_OPTIONS_PAGE_SIZE }))
    const accounts = accountsData ?? []
    const categories = categoriesData ?? []
    const tags = tagsData ?? []
    const attachments = attachmentsData ?? []
    const budgets = budgetsData ?? []

    // The transaction doesn't exist yet, so these can't be linked via the
    // real POST /transactions/{id}/tags-style endpoints until after create —
    // held here as pending selections and linked in a follow-up pass in
    // onSubmit once we have a real transaction id. When resuming a draft,
    // this is prefilled from its own tag_ids/budget_ids/attachment_ids (see
    // the draftData effect below) and sent wholesale on save/approve.
    const [pendingTags, setPendingTags] = useState<TagSearchResult[]>([])
    const [pendingAttachments, setPendingAttachments] = useState<AttachmentSearchResult[]>([])
    const [pendingBudgets, setPendingBudgets] = useState<BudgetSearchResult[]>([])
    const [sourceLocationOptions, setSourceLocationOptions] = useState<ComboboxOption[]>([])
    const [destinationLocationOptions, setDestinationLocationOptions] = useState<ComboboxOption[]>([])

    const [draftData, setDraftData] = useState<StagedTransaction | null>(null)
    const [suggestions, setSuggestions] = useState<TransactionSuggestion[]>([])
    // Tracks a suggestion card click so "Save as Draft" (when not already
    // resuming a draft) records where it came from — same as the backend's
    // own "suggestion" origin, inheriting that pattern's tags/budgets.
    const [suggestionOriginId, setSuggestionOriginId] = useState<string | null>(null)

    const form = useForm<z.infer<typeof formSchema>>({
        resolver: zodResolver(formSchema),
        defaultValues: {
            date: new Date(),
            time: timeString(new Date()),
            name: "",
            type: "expenditure",
            amount: "",
            currency_code: "MYR",
            category_id: null,
            source_account_id: null,
            destination_account_id: null,
            source_location_id: null,
            destination_location_id: null,
            source_location_country: "",
            destination_location_country: "",
            notes: "",
        },
    })

    const {
        formState: { errors, isSubmitting },
    } = form

    // Top suggestions for the carousel — skipped while resuming a specific
    // draft, where unrelated suggestions would just be noise.
    useEffect(() => {
        if (draftId) return
        searchTransactionSuggestions({ pageSize: 8, tzOffset: currentTzOffset() })
            .then(({ data }) => setSuggestions(data))
            .catch((error: Error) => toast.error(error.message))
    }, [draftId])

    // ?draft=<staged_id> (set by the Transactions list's Drafts tab)
    // prefills the whole form from that draft, including nulls — a draft
    // can be missing almost anything.
    useEffect(() => {
        if (!draftId) return
        getStagedTransaction(draftId).then(({ data }) => {
            setDraftData(data)
            form.reset({
                date: data.datetime ? new Date(data.datetime) : new Date(),
                time: data.datetime ? timeString(new Date(data.datetime)) : timeString(new Date()),
                name: data.name ?? "",
                type: data.type ?? null,
                amount: data.amount ?? "",
                currency_code: data.currency_code ?? null,
                category_id: data.category_id ?? null,
                source_account_id: data.source_account_id ?? null,
                destination_account_id: data.destination_account_id ?? null,
                source_location_id: data.source_location_id ?? null,
                destination_location_id: data.destination_location_id ?? null,
                source_location_country: "",
                destination_location_country: "",
                notes: data.notes ?? "",
            })
        }).catch((error: Error) => toast.error(error.message))
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [draftId])

    // Resolves the draft's tag/budget/attachment ids against the cached
    // lists once both are available — kept separate from the fetch above
    // so it re-runs if those lists finish loading after the draft does,
    // without refetching the draft itself.
    useEffect(() => {
        if (!draftData) return
        if (tagsData) setPendingTags(tagsData.filter((tag) => draftData.tag_ids.includes(tag.id)))
        if (budgetsData) setPendingBudgets(budgetsData.filter((budget) => draftData.budget_ids.includes(budget.id)))
        if (attachmentsData) setPendingAttachments(attachmentsData.filter((attachment) => draftData.attachment_ids.includes(attachment.id)))
    }, [draftData, tagsData, budgetsData, attachmentsData])

    // Live preview only — react-hook-form's watch, not a source of truth.
    const previewType = form.watch("type")
    const previewAmount = form.watch("amount")
    const previewCurrency = form.watch("currency_code")
    const sourceAccountId = form.watch("source_account_id")
    const destinationAccountId = form.watch("destination_account_id")
    const date = form.watch("date")

    // Each leg's location must already be linked (via account_locations) to
    // that same leg's account — independently, not a shared/merged list —
    // so each side gets its own option fetch, scoped to its own account and
    // refetched whenever that account changes. Whatever location is
    // currently selected is kept only if it's still valid for the new
    // account; otherwise it defaults to that account's first linked
    // location (alphabetical, per the backend's ordering), or clears if the
    // account has none linked yet.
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

            const currentValue = form.getValues("source_location_id")
            if (!currentValue || !options.some((option) => option.value === currentValue)) {
                form.setValue("source_location_id", options[0]?.value ?? null)
            }
        }).catch((error: Error) => toast.error(error.message))
        return () => {
            cancelled = true
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [sourceAccountId])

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

            const currentValue = form.getValues("destination_location_id")
            if (!currentValue || !options.some((option) => option.value === currentValue)) {
                form.setValue("destination_location_id", options[0]?.value ?? null)
            }
        }).catch((error: Error) => toast.error(error.message))
        return () => {
            cancelled = true
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [destinationAccountId])

    const countryOptions: ComboboxOption[] = COUNTRIES.map((c) => ({ value: c.code, label: c.name }))
    const accountOptions: ComboboxOption[] = accounts.map((a) => ({ value: a.id, label: a.name }))
    const categoryOptions: ComboboxOption[] = categories.map((c) => ({ value: c.id, label: c.name }))
    const tagOptions: ComboboxOption[] = tags.map((t) => ({ value: t.id, label: t.name }))
    const attachmentOptions: ComboboxOption[] = attachments.map((a) => ({ value: a.id, label: a.name }))
    const budgetOptions: ComboboxOption[] = budgets.map((b) => ({ value: b.id, label: b.name }))

    const addPending = <T extends { id: string }>(setter: Dispatch<SetStateAction<T[]>>, source: T[]) => (id: string) => {
        const item = source.find((entry) => entry.id === id)
        if (item) setter((prev) => [...prev, item])
    }
    const removePending = <T extends { id: string }>(setter: Dispatch<SetStateAction<T[]>>) => (item: T) => setter((prev) => prev.filter((entry) => entry.id !== item.id))

    // Fills the form from a suggestion card — individual setValue calls
    // rather than form.reset so whatever date/time/notes the user already
    // has stays put; only the pattern's own fields change.
    const handleUseSuggestion = (suggestion: TransactionSuggestion) => {
        form.setValue("name", suggestion.name)
        form.setValue("type", suggestion.type)
        form.setValue("amount", suggestion.last_amount)
        form.setValue("currency_code", suggestion.currency)
        form.setValue("category_id", suggestion.category_id ?? null)
        form.setValue("source_account_id", suggestion.source_account_id)
        form.setValue("destination_account_id", suggestion.destination_account_id)
        form.setValue("source_location_id", suggestion.source_location_id ?? null)
        form.setValue("destination_location_id", suggestion.destination_location_id ?? null)
        setSuggestionOriginId(suggestion.origin_transaction_id)
    }

    const datetimeFromForm = (data: z.infer<typeof formSchema>) =>
        data.date ? `${data.date.toLocaleDateString("en-CA", { timeZone: "Asia/Kuala_Lumpur" })}T${data.time}:00+08:00` : null

    const onSubmit = async (data: z.infer<typeof formSchema>) => {
        // "Save as Draft" shares this same schema/resolver on purpose (it's
        // loose), so presence is only enforced here, for a real submit.
        const missing: string[] = []
        if (!data.name) { form.setError("name", { message: "Name is required" }); missing.push("name") }
        if (!data.type) { form.setError("type", { message: "Type is required" }); missing.push("type") }
        if (!data.amount) { form.setError("amount", { message: "Amount is required" }); missing.push("amount") }
        if (!data.currency_code) { form.setError("currency_code", { message: "Currency is required" }); missing.push("currency") }
        if (!data.source_account_id) { form.setError("source_account_id", { message: "Source account is required" }); missing.push("source account") }
        if (!data.destination_account_id) { form.setError("destination_account_id", { message: "Destination account is required" }); missing.push("destination account") }
        if (!data.date) { form.setError("date", { message: "Date is required" }); missing.push("date") }
        if (missing.length > 0) {
            toast.error(`Missing: ${missing.join(", ")}`)
            return
        }

        try {
            // Any account/location typed with no match gets created here,
            // before the transaction itself — resolveLocationId needs the
            // leg's own (now-real) account id to link the new location to.
            const sourceAccountId = await resolveAccountId(data.source_account_id!)
            const destinationAccountId = await resolveAccountId(data.destination_account_id!)
            const sourceLocationId = await resolveLocationId(data.source_location_id, sourceAccountId, data.source_location_country)
            const destinationLocationId = await resolveLocationId(data.destination_location_id, destinationAccountId, data.destination_location_country)
            const datetime = datetimeFromForm(data)!

            if (draftId) {
                // Sync any edits made here plus the current tag/budget/
                // attachment selections onto the draft, then approve it —
                // one step, and it keeps the audit trail (the draft stays
                // as a record, marked approved) instead of leaving an
                // orphaned draft behind.
                await updateStagedTransaction(draftId, {
                    name: data.name, type: data.type, amount: parseFloat(data.amount!),
                    currency_code: data.currency_code, category_id: data.category_id || null,
                    source_account_id: sourceAccountId, destination_account_id: destinationAccountId,
                    source_location_id: sourceLocationId, destination_location_id: destinationLocationId,
                    datetime, notes: data.notes || null,
                    tag_ids: pendingTags.map((tag) => tag.id),
                    budget_ids: pendingBudgets.map((budget) => budget.id),
                    attachment_ids: pendingAttachments.map((attachment) => attachment.id),
                })
                await approveStagedTransaction(draftId)
                toast.success("Draft approved — transaction created")
                navigate("/transactions")
                return
            }

            const { data: created } = await createTransaction({
                // Explicit +08:00 offset required — Asia/Kuala_Lumpur has no
                // DST, so this is always correct, and the backend now hard-
                // rejects a naive datetime (see app/db/transaction_operation.py
                // in dompet — a naive value was silently misread as UTC,
                // which is what corrupted the Firefly-migrated rows and 8
                // real user-created transactions before being fixed).
                datetime,
                name: data.name!,
                type: data.type!,
                amount: parseFloat(data.amount!),
                currency_code: data.currency_code!,
                category_id: data.category_id || undefined,
                source_account_id: sourceAccountId,
                destination_account_id: destinationAccountId,
                source_location_id: sourceLocationId || undefined,
                destination_location_id: destinationLocationId || undefined,
            })

            // The transaction now exists, so pending tag/attachment/budget
            // selections can actually be linked. A failure here shouldn't
            // block navigation — the transaction itself was created fine —
            // so each link is caught individually and reported. Any failed
            // link must be retried from the transaction's own edit page
            // (reachable from the list), not automatically here.
            let linkFailures = 0
            for (const tag of pendingTags) {
                try {
                    await linkTag(created.id, tag.id)
                } catch (error) {
                    linkFailures += 1
                    toast.error(`Couldn't link tag "${tag.name}": ${(error as Error).message}`)
                }
            }
            for (const attachment of pendingAttachments) {
                try {
                    await linkAttachment(created.id, attachment.id)
                } catch (error) {
                    linkFailures += 1
                    toast.error(`Couldn't link attachment "${attachment.name}": ${(error as Error).message}`)
                }
            }
            for (const budget of pendingBudgets) {
                try {
                    await linkBudget(created.id, budget.id)
                } catch (error) {
                    linkFailures += 1
                    toast.error(`Couldn't link budget "${budget.name}": ${(error as Error).message}`)
                }
            }

            toast.success(linkFailures > 0 ? "Transaction created (some links failed)" : "Transaction created")
            navigate("/transactions")
        } catch (error) {
            toast.error((error as Error).message)
        }
    }

    // Everything is optional here on purpose — a draft can be saved
    // half-filled. Account/location creation is still resolved eagerly
    // (skipped for a leg left blank) so a draft never stores an unresolved
    // "__new__:" sentinel value.
    const onSaveDraft = async (data: z.infer<typeof formSchema>) => {
        try {
            const sourceAccountId = data.source_account_id ? await resolveAccountId(data.source_account_id) : null
            const destinationAccountId = data.destination_account_id ? await resolveAccountId(data.destination_account_id) : null
            const sourceLocationId = sourceAccountId ? await resolveLocationId(data.source_location_id, sourceAccountId, data.source_location_country) : null
            const destinationLocationId = destinationAccountId ? await resolveLocationId(data.destination_location_id, destinationAccountId, data.destination_location_country) : null

            const body = {
                name: data.name || null,
                type: data.type || null,
                amount: data.amount ? parseFloat(data.amount) : null,
                currency_code: data.currency_code || null,
                category_id: data.category_id || null,
                source_account_id: sourceAccountId,
                destination_account_id: destinationAccountId,
                source_location_id: sourceLocationId,
                destination_location_id: destinationLocationId,
                datetime: datetimeFromForm(data),
                notes: data.notes || null,
                tag_ids: pendingTags.map((tag) => tag.id),
                budget_ids: pendingBudgets.map((budget) => budget.id),
                attachment_ids: pendingAttachments.map((attachment) => attachment.id),
            }

            if (draftId) {
                await updateStagedTransaction(draftId, body)
                toast.success("Draft updated")
            } else {
                await createStagedTransaction({ ...body, origin_transaction_id: suggestionOriginId || undefined })
                toast.success("Draft saved")
            }
            navigate("/transactions?tab=drafts")
        } catch (error) {
            toast.error((error as Error).message)
        }
    }

    const onBack = () => navigate(-1)

    return (
        <div className="min-h-svh m-2 items-center justify-center">
            <Card className="flex flex-col p-6 rounded-2xl shadow-md border items-start justify-start">
                <CardHeader className="pt-0 pb-4">
                    <CardTitle>{draftId ? "Resume Draft" : "New Transaction"}</CardTitle>
                </CardHeader>

                {!draftId && suggestions.length > 0 && (
                    <div className="w-full max-w-screen-md mb-6">
                        <Label className="mb-2 block">
                            <Sparkles className="inline size-3.5 mr-1" />Suggestions
                        </Label>
                        <div className="flex gap-3 overflow-x-auto pb-2 -mx-1 px-1">
                            {suggestions.map((suggestion) => (
                                <button
                                    key={suggestion.origin_transaction_id}
                                    type="button"
                                    onClick={() => handleUseSuggestion(suggestion)}
                                    className="shrink-0 w-56 text-left rounded-xl border p-3 hover:border-primary hover:bg-muted/50 transition-colors"
                                >
                                    <div className="font-medium truncate text-sm">{suggestion.name}</div>
                                    <div className="flex items-center justify-between mt-1">
                                        <AmountDisplay
                                            transaction={{ type: suggestion.type, amount: suggestion.last_amount, currency: suggestion.currency }}
                                            className="text-sm"
                                        />
                                        <span className="text-xs text-muted-foreground">{suggestion.times_used}×</span>
                                    </div>
                                    <div className="text-xs text-muted-foreground truncate mt-1">
                                        {suggestion.source_account} <ArrowRight className="inline size-3" /> {suggestion.destination_account}
                                    </div>
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                <Form {...form}>
                    <form className="w-full max-w-screen-md flex flex-col gap-6" onSubmit={form.handleSubmit(onSubmit)}>
                        {/* Live amount preview */}
                        <div className="flex justify-center py-2">
                            <AmountDisplay
                                transaction={{ type: previewType ?? "expenditure", amount: previewAmount || 0, currency: previewCurrency ?? "" }}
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
                                            <Select onValueChange={field.onChange} value={field.value ?? undefined}>
                                                <FormControl>
                                                    <SelectTrigger>
                                                        {/* Explicit children override Radix's default (which mirrors
                                                            the selected SelectItem's full label) so the trigger stays
                                                            compact — the dropdown list still shows symbol + code. */}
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
                                        <div className="flex gap-2">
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
                                                        selected={field.value ?? undefined}
                                                        onSelect={field.onChange}
                                                        disabled={(date) => date > new Date() || date < new Date("1900-01-01")}
                                                        defaultMonth={field.value ?? undefined}
                                                        initialFocus
                                                    />
                                                </PopoverContent>
                                            </Popover>
                                            {date && (
                                                <Button type="button" variant="outline" size="icon" onClick={() => field.onChange(null)}>
                                                    <X />
                                                </Button>
                                            )}
                                        </div>
                                        <FormDescription />
                                        <FormMessage>{errors.date?.message}</FormMessage>
                                    </FormItem>
                                )}
                            />

                            {date && (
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
                            )}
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

                        {/* Notes — draft-only working note, dropped when you Submit (the backend never carries it onto the real transaction) */}
                        <FormField
                            control={form.control}
                            name="notes"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel>Notes</FormLabel>
                                    <FormControl>
                                        <Textarea placeholder="Working notes for a draft — not saved if you Submit directly" {...field} />
                                    </FormControl>
                                    <FormMessage>{errors.notes?.message}</FormMessage>
                                </FormItem>
                            )}
                        />

                        {/* Tags / Attachments / Budgets — linked after creation (or sent wholesale on save/approve for a draft), see onSubmit/onSaveDraft */}
                        <div className="flex flex-col gap-8 pt-6 border-t">
                            <LinkedItemsSection
                                title="Tags"
                                linkedItems={pendingTags}
                                linkedLoading={false}
                                options={tagOptions}
                                comboboxPlaceholder="Select a tag to link"
                                renderItemLabel={(tag) => tag.name}
                                onLink={addPending(setPendingTags, tags)}
                                onUnlink={removePending(setPendingTags)}
                            />

                            <LinkedItemsSection
                                title="Attachments"
                                linkedItems={pendingAttachments}
                                linkedLoading={false}
                                options={attachmentOptions}
                                comboboxPlaceholder="Select an attachment to link"
                                renderItemLabel={(attachment) => attachment.name}
                                onLink={addPending(setPendingAttachments, attachments)}
                                onUnlink={removePending(setPendingAttachments)}
                            />

                            <LinkedItemsSection
                                title="Budgets"
                                linkedItems={pendingBudgets}
                                linkedLoading={false}
                                options={budgetOptions}
                                comboboxPlaceholder="Select a budget to link"
                                renderItemLabel={(budget) => budget.name}
                                onLink={addPending(setPendingBudgets, budgets)}
                                onUnlink={removePending(setPendingBudgets)}
                            />
                        </div>

                        <div className="flex flex-col gap-2 w-full max-w-xs">
                            <Button type="submit" disabled={isSubmitting}>{draftId ? "Approve & Submit" : "Submit"}</Button>
                            <Button type="button" variant="outline" disabled={isSubmitting} onClick={form.handleSubmit(onSaveDraft)}>
                                {draftId ? "Save Draft" : "Save as Draft"}
                            </Button>
                            <Button type="button" onClick={onBack}>Back</Button>
                        </div>
                    </form>
                </Form>
            </Card>
        </div>
    )
}

export default TransactionAddPage
