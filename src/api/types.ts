// Domain types mirroring the dompet backend's actual response shapes
// (~/projects/dompet, app/models/*.py) — kept hand-written rather than
// generated, since there's no shared OpenAPI-to-TS pipeline yet. Field
// names/optionality here should track the backend's pydantic models.

export type TransactionType = "expenditure" | "income" | "transfer"
export type LocationType = "physical" | "online"
export type NotificationType = "success" | "error" | "warning" | "info"
export type AccountType = "bank" | "wallet" | "merchant" | "online" | "utility" | "subscription" | "other"
export type BillRecurrenceUnit = "day" | "week" | "month" | "year"
export type BillStatus = "unpaid" | "partial" | "paid"
// Derived, not stored: not_required (doesn't need one), confirmed (an
// attachment is linked to the bill itself, or document_confirmed_date was
// set by hand), awaiting (neither has happened yet). Independent of
// BillStatus/is_overdue.
export type BillDocumentStatus = "not_required" | "awaiting" | "confirmed"

export interface Account {
    id: string
    // Owner (Cognito sub). Plain-model reads include it; compare to the current user to gate edits.
    user_id?: string | null
    code: string
    name: string
    description?: string
    type: AccountType
    is_active: boolean
    created_at: string
    updated_at: string
}

export interface Transaction {
    id: string
    // Owner (Cognito sub). Plain-model reads include it; compare to the current user to gate edits.
    user_id?: string | null
    datetime: string
    name: string
    type: TransactionType
    amount: string
    currency_code: string
    category_id?: string | null
    source_account_id: string
    destination_account_id: string
    // Each independently must already be linked (via account_locations) to
    // its own leg's account — not a free-standing/global picker, and not
    // mutually exclusive (a location can be valid for both legs at once).
    source_location_id?: string | null
    destination_location_id?: string | null
    is_active: boolean
    created_at: string
    updated_at: string
}

// Shape of a row from GET /transactions/search (vw_transactions) — distinct
// from Transaction: joined names instead of ids, no user_id/account ids,
// tags/budgets as string arrays, attachments as {id, filename} refs (no
// download_url on list results — see AttachmentRef).
export interface TransactionSearchResult {
    id: string
    user_id: string
    // Resolved from the owner's public profile (dompet.vw_users_public) —
    // null if that user hasn't created one yet. Prefer these over user_id
    // for anything shown on screen (e.g. whose transaction this is in a
    // shared budget) — user_id itself is never displayed, only compared.
    username?: string | null
    display_name?: string | null
    date: string
    datetime: string
    name: string
    type: TransactionType
    amount: string
    currency: string
    category?: string | null
    source: string
    destination: string
    // Joined location names only — no ids. If an id is ever needed (e.g. to
    // preselect it in an edit form), it must come from a separate
    // GET /transactions/{id} call (plain Transaction model), not this one.
    source_location?: string | null
    destination_location?: string | null
    tags: string[]
    budgets: string[]
    attachments: AttachmentRef[]
    // Names of any bills this transaction's linked bill_payments rows pay
    // toward (see dompet.vw_transactions) — not the same as `budgets`, and
    // a transaction can pay more than one bill if a single payment was
    // split across several bill_payments rows.
    bills: string[]
    // Attachments belonging to those bills (e.g. the invoice/receipt
    // itself), distinct from this transaction's own `attachments`.
    bill_attachments: AttachmentRef[]
}

export interface AttachmentRef {
    id: string
    // User-given display label, separate from filename (the stored file
    // reference) -- defaults to filename unless given explicitly at upload.
    name: string
    filename: string
}

// Shapes from the */search endpoints (GET /accounts/search, /categories/search,
// /tags/search, /budgets/search — dompet.vw_* views) used to populate filter
// dropdowns. Distinct from the plain resource models: no is_active/timestamps
// (the view is pre-filtered to active rows only), plus a computed
// transaction_count the view orders by (transaction_count DESC, name ASC) so
// common picks sort first. These four resources' search endpoints also accept
// a raised page-size ceiling (1000, vs. the normal list endpoints' 100) so a
// dropdown can fetch every row in one call — locations/attachments search
// does NOT get this raised ceiling (they stay typeahead-only, per the backend).
export interface AccountSearchResult {
    id: string
    code: string
    name: string
    description?: string | null
    transaction_count: number
    type: AccountType
    // Accounts can link to more than one location (e.g. a wallet usable at
    // several physical branches) — a count, not a single location name.
    location_count: number
}

export interface CategorySearchResult {
    id: string
    name: string
    parent_id?: string | null
    transaction_count: number
    // null = global/shared (visible to everyone, immutable through the app);
    // a real id = owned by that user, normal CRUD applies.
    user_id?: string | null
    // Resolved from the owner's public profile — null for global categories,
    // or if the owner hasn't created a profile yet.
    username?: string | null
    display_name?: string | null
}

export interface TagSearchResult {
    id: string
    name: string
    transaction_count: number
}

export interface BudgetSearchResult {
    id: string
    name: string
    transaction_count: number
    owner_user_id: string
    // Resolved from the owner's public profile — null if they haven't
    // created one yet.
    owner_username?: string | null
    owner_display_name?: string | null
    // Usernames of this budget's members (not including the owner),
    // ordered by when they joined — a null entry is a member who hasn't
    // created a profile yet. No display_name available for these (the
    // view only resolves username here).
    members: (string | null)[]
    // Datetime of the most recently linked transaction (what the list is
    // now sorted by, DESC) — not the budget row's own updated_at, and null
    // if the budget has no transactions.
    last_updated?: string | null
}

// --- Insights (GET /transactions/summary|trend, /budgets/summary|trend) ---
// Decimal fields serialize as strings, same convention as Transaction.amount.

export type TrendBucket = "day" | "week" | "month"

export interface TrendPoint {
    period_start: string
    // Backend-formatted for display (e.g. "10 Mar", "Week of Mar 3", "Mar 2026") —
    // don't reconstruct a label from period_start on the frontend.
    period_label: string
    income: string
    expense: string
    net: string
    count: number
}

// Shared by /budgets/summary's by_budget (single currency per the Budgets
// page's own exact-budget-id scoping, so no per-currency split there).
export interface BudgetBreakdown {
    budget: string
    total: string
    count: number
}

// Per-currency totals, keyed by currency code in TransactionSummary.by_total
// — amounts in different currencies are never added together.
export interface CurrencyTotals {
    total_income: string
    total_expense: string
    total_transfer: string
    net: string
    transaction_count: number
}

// Shared shape of every /transactions/summary breakdown row: one row per
// (label, currency); transfers are excluded from all of them.
interface TransactionBreakdownMetrics {
    currency: string
    total_income: string
    total_expense: string
    net: string
    count: number
}

export interface TransactionCategoryBreakdown extends TransactionBreakdownMetrics {
    // "Uncategorized" for transactions without one.
    category: string
}

export interface TransactionAccountBreakdown extends TransactionBreakdownMetrics {
    // A transaction counts toward both its source and its destination
    // account, so rows overlap by design.
    account: string
}

export interface TransactionBudgetBreakdown extends TransactionBreakdownMetrics {
    budget: string
}

export interface TransactionUserBreakdown extends TransactionBreakdownMetrics {
    user_id: string
    username?: string | null
    display_name?: string | null
}

export interface TransactionTrendPoint extends TrendPoint {
    currency: string
}

export interface TransactionSummary {
    // All dates/datetimes are UTC — convert on display, same convention as
    // TransactionTrend below.
    timezone: string
    default_currency?: string | null
    // Present currencies, caller's default_currency first, then by activity.
    currencies: string[]
    by_total: Record<string, CurrencyTotals>
    by_category: TransactionCategoryBreakdown[]
    by_account: TransactionAccountBreakdown[]
    by_budget: TransactionBudgetBreakdown[]
    by_user: TransactionUserBreakdown[]
}

export interface TransactionTrend {
    timezone: string
    default_currency?: string | null
    currencies: string[]
    bucket: TrendBucket
    // One point per (period, currency) — count includes transfers, income/expense don't.
    series: TransactionTrendPoint[]
}

export interface BudgetSummary {
    budget_count: number
    total_transactions: number
    total_income: string
    total_expense: string
    net: string
    by_budget: BudgetBreakdown[]
}

export interface BudgetTrend {
    bucket: TrendBucket
    series: TrendPoint[]
}

export interface LocationSearchResult {
    id: string
    name: string
    type: LocationType
    // Number of accounts linked to this location — search still orders by
    // this (DESC, name ASC), preserving the original dropdown-popularity intent.
    account_count: number
    // Number of transactions at this location (as source or destination).
    transaction_count: number
    // null = public/shared (read-only through the app, see Location.user_id);
    // a real id = private to that user, normal CRUD applies.
    user_id?: string | null
    // Resolved from the owner's public profile — null for public/shared
    // locations, or if the owner hasn't created a profile yet.
    username?: string | null
    display_name?: string | null
    // ISO 3166-1 alpha-2 code; null for online locations.
    country?: string | null
}

// vw_attachments has no download_url (that's only ever generated for a
// single GET /attachments/{id}, not eagerly for a list).
export interface AttachmentSearchResult {
    id: string
    name: string
    filename: string
    content_type?: string | null
    size_bytes?: number | null
    created_at: string
    transaction_count: number
}

export interface Category {
    id: string
    user_id?: string | null
    name: string
    parent_id?: string | null
    is_active: boolean
    created_at: string
    updated_at: string
}

export interface Location {
    id: string
    // null = public/shared (visible to everyone, but per the backend's
    // current RLS policies cannot be edited or deleted through the app —
    // only read); a real id = private to that user, normal CRUD applies.
    user_id?: string | null
    type: LocationType
    name: string
    google_maps_url?: string | null
    url?: string | null
    // ISO 3166-1 alpha-2 code (e.g. "MY"). Required for physical locations,
    // null for online ones.
    country?: string | null
    is_active: boolean
    created_at: string
    updated_at: string
}

export interface AccountLocationLink {
    account_id: string
    location_id: string
    created_at: string
}

export interface Tag {
    id: string
    // Owner (Cognito sub). Plain-model reads include it; compare to the current user to gate edits.
    user_id?: string | null
    name: string
    is_active: boolean
    created_at: string
    updated_at: string
}

export interface TransactionTagLink {
    transaction_id: string
    tag_id: string
    created_at: string
}

// download_url is only ever present on a single-record fetch
// (GET /attachments/{id}) — list endpoints omit it (see
// _to_attachment_summary on the backend).
export interface Attachment {
    id: string
    // Owner (Cognito sub). Plain-model reads include it; compare to the current user to gate edits.
    user_id?: string | null
    // User-given display label, separate from filename -- defaults to
    // filename unless given explicitly at upload. Editable via PUT.
    name: string
    // The file name used for the S3 storage key at upload time -- never
    // changes after upload (re-uploading a new file is a new Attachment).
    filename: string
    content_type?: string | null
    size_bytes?: number | null
    download_url?: string
    is_active: boolean
    created_at: string
    updated_at: string
}

export interface TransactionAttachmentLink {
    transaction_id: string
    attachment_id: string
    created_at: string
}

export interface Budget {
    id: string
    // Owner (Cognito sub). Plain-model reads include it; compare to the current user to gate edits.
    user_id?: string | null
    name: string
    is_active: boolean
    created_at: string
    updated_at: string
}

export interface BudgetMember {
    budget_id: string
    // Cognito UUID — internal identifier, never shown in the UI; prefer
    // username/display_name for anything displayed.
    user_id: string
    // null if the member hasn't created a user profile yet.
    username?: string | null
    display_name?: string | null
    created_at: string
}

export interface TransactionBudgetLink {
    transaction_id: string
    budget_id: string
    created_at: string
}

// id is the same Cognito sub used as user_id everywhere else — there's no
// separate surrogate key. Only GET/PUT /users/me returns this full shape
// (including configuration) — there's no endpoint to look up another
// user's profile directly; usernames only ever surface already-resolved,
// as username/display_name fields on other resources (see e.g.
// TransactionSearchResult, BudgetMember above).
export interface User {
    id: string
    username: string
    display_name?: string | null
    // Short-lived presigned S3 GET URL, regenerated on every read — null if
    // no picture has been uploaded. Don't cache/persist this across reloads.
    avatar_url?: string | null
    configuration: Record<string, unknown>
    created_at: string
    updated_at: string
}

// POST /users and PUT /users/me return this instead of a flat User — unlike
// a plain GET, a create/edit call can also request a new avatar upload (via
// avatar_content_type on the request), so the response hands back a
// presigned PUT url alongside the updated profile.
export interface UserProfileResult {
    user: User
    avatar_upload_url: string | null
}

// --- Request bodies -------------------------------------------------------
// Deliberately loose (not the full zod-validated shape) — these exist to
// catch field-name typos and gross shape mismatches against the backend
// contract, not to replace each page's own zod schema for value validation.

export interface AccountInput {
    // Optional — the backend auto-generates one from `name` if omitted.
    code?: string
    name: string
    description?: string
    // Optional — defaults to "other" server-side if omitted.
    type?: AccountType
}
export type AccountPatch = Partial<AccountInput>

export interface TransactionInput {
    datetime: string
    name: string
    type: TransactionType
    amount: number
    currency_code: string
    category_id?: string
    source_account_id: string
    destination_account_id: string
    source_location_id?: string | null
    destination_location_id?: string | null
}
export type TransactionPatch = Partial<TransactionInput>

export interface CategoryInput {
    name: string
    parent_id?: string | null
}
export type CategoryPatch = Partial<CategoryInput>

export interface LocationInput {
    type: LocationType
    name: string
    google_maps_url?: string | null
    url?: string | null
    // ISO 3166-1 alpha-2 code. Required for physical locations (the backend
    // rejects a physical location with none); ignored for online ones.
    country?: string | null
    // Create-only — the backend doesn't support changing visibility via
    // update. Defaults to false (private to the creator) if omitted.
    is_public?: boolean
}
export type LocationPatch = Partial<LocationInput>

export interface TagInput {
    name: string
}
export type TagPatch = Partial<TagInput>

export interface AttachmentPatch {
    name: string
}

export interface BudgetInput {
    name: string
}
export type BudgetPatch = Partial<BudgetInput>

export interface BillInput {
    name: string
    amount: number
    currency_code: string
    category_id?: string | null
    account_id?: string | null
    bill_date: string
    // Defaults to bill_date server-side if omitted.
    due_date?: string
}
// document_confirmed_date isn't part of create (requires_document is series-
// only, so the backend rejects it on a one-off) -- update-only, confirms by
// hand when no attachment is linked; null clears it.
export type BillPatch = Partial<BillInput> & { document_confirmed_date?: string | null }

export interface BillSeriesInput {
    name: string
    amount: number
    currency_code: string
    category_id?: string | null
    account_id?: string | null
    recurrence_unit: BillRecurrenceUnit
    recurrence_count: number
    // First occurrence's bill_date (issue date), not due_date.
    anchor_date: string
    // Default false server-side. Each occurrence generated from now on will
    // need its bill document confirmed (an attachment, or a manual date)
    // before it counts as confirmed.
    requires_document?: boolean
}
// anchor_date is create-only server-side -- see BillSeries above.
export type BillSeriesPatch = Partial<Omit<BillSeriesInput, "anchor_date">>

export interface BillPaymentInput {
    // Omitted amount_paid defaults to the bill's full amount server-side;
    // omitted paid_date defaults to today.
    amount_paid?: number
    paid_date?: string
    notes?: string
    transaction_id?: string
}

// PUT /bills/{id}/payments/{payment_id} -- unlike create, transaction_id
// can be explicitly set to null here to unlink it while keeping the rest
// of the payment as-is.
export type BillPaymentPatch = Partial<Omit<BillPaymentInput, "transaction_id">> & {
    transaction_id?: string | null
}

// One occurrence -- either a one-off bill (series_id null) or a single
// cycle lazily generated from a BillSeries (see sync_bills on the backend,
// called at the top of every bill/notification read). An occurrence copies
// its series' name/amount/etc. at generation time rather than reading it
// live, so editing a series later never rewrites history.
export interface Bill {
    id: string
    user_id?: string | null
    series_id?: string | null
    name: string
    amount: string
    currency_code: string
    category_id?: string | null
    account_id?: string | null
    bill_date: string
    due_date: string
    // Copied from the series at generation time; always false for a one-off.
    requires_document: boolean
    // Set by hand to confirm the document when no attachment is linked;
    // null clears it. Only meaningful when requires_document is true.
    document_confirmed_date?: string | null
    is_active: boolean
    created_at: string
    updated_at: string
}

// The recurring template a Bill occurrence is generated from. anchor_date
// is create-only -- the backend's UPDATABLE_FIELDS for bill_series omits it,
// since every occurrence's due date is computed fresh from it each sync.
export interface BillSeries {
    id: string
    user_id?: string | null
    name: string
    amount: string
    currency_code: string
    category_id?: string | null
    account_id?: string | null
    recurrence_unit: BillRecurrenceUnit
    recurrence_count: number
    anchor_date: string
    // Each occurrence generated from now on needs its bill document (an
    // attachment, or a manual confirmation date) to count as confirmed.
    // Already-generated occurrences keep the value they were created with.
    requires_document: boolean
    is_active: boolean
    created_at: string
    updated_at: string
}

// A payment applied toward a bill -- optionally linked to a real
// transaction, but doesn't have to be. Multiple payments can apply to one
// bill (partial payments).
export interface BillPayment {
    id: string
    user_id?: string | null
    bill_id: string
    transaction_id?: string | null
    amount_paid: string
    paid_date: string
    notes?: string | null
    created_at: string
}

// Shape of a row from GET /bills/search (dompet.vw_bills) -- joined
// category/account names, plus status/paid_amount/is_overdue derived from
// bill_payments rather than stored. Active bills only (the view is
// pre-filtered, same as the other */search endpoints).
export interface BillSearchResult {
    id: string
    name: string
    bill_date: string
    due_date: string
    amount: string
    currency: string
    category?: string | null
    account?: string | null
    is_recurring: boolean
    paid_amount: string
    status: BillStatus
    is_overdue: boolean
    requires_document: boolean
    document_status: BillDocumentStatus
    document_confirmed_date?: string | null
    document_confirmed_via?: "attachment" | "manual" | null
    // Kept alongside `attachments` for backward compatibility -- equal to
    // attachments.length.
    attachment_count: number
    attachments: AttachmentRef[]
    // Count of distinct transactions linked via a bill_payments row, not
    // the count of payments (a bill can have several payments, and more
    // than one can link the same transaction).
    transaction_count: number
    transactions: TransactionRef[]
}

// Minimal transaction reference, same spirit as AttachmentRef -- enough to
// show the linked transaction inline and navigate to GET /transactions/{id}
// without a round trip per row.
export interface TransactionRef {
    id: string
    name: string
    datetime: string
    amount: string
    currency_code: string
}

export interface BillAttachmentLink {
    bill_id: string
    attachment_id: string
    created_at: string
}

export type BillGroupKind = "series" | "one_off"

// Shape of a row from GET /bills/groups (dompet.vw_bill_groups) -- one row
// per bill_series (kind "series") or standalone bill (kind "one_off"). `id`
// means different things depending on `kind`: a bill_series id for a
// series group, a bill id for a one-off group. `amount`/`latest_status`/
// `latest_bill_date` reflect the latest occurrence for a series, or the
// bill itself for a one-off.
export interface BillGroup {
    kind: BillGroupKind
    id: string
    name: string
    amount: string
    currency: string
    category?: string | null
    account?: string | null
    recurrence_unit?: BillRecurrenceUnit | null
    recurrence_count?: number | null
    // False for a deactivated series that still has unpaid occurrences;
    // always true for a one-off.
    is_active: boolean
    occurrence_count: number
    unpaid_count: number
    overdue_count: number
    next_due_date?: string | null
    // Null once every occurrence in the group is paid.
    latest_status?: BillStatus | null
    latest_bill_date?: string | null
    // The series' current setting; always false for a one-off.
    requires_document: boolean
    // Occurrences that need a document that hasn't arrived or been confirmed.
    awaiting_document_count: number
}

export interface BillBudgetLink {
    bill_id: string
    budget_id: string
    created_at: string
}

export type StatementStatus = "pending" | "received" | "overdue"

export interface StatementInput {
    account_id: string
    statement_date: string
    period_start: string
    period_end: string
    received_date?: string
    opening_balance?: number
    closing_balance?: number
    // Required by the backend only once a balance is given.
    currency_code?: string
    notes?: string
}
// account_id is fixed at creation -- not in the backend's UPDATABLE_FIELDS.
export type StatementPatch = Partial<Omit<StatementInput, "account_id">>

export interface StatementSeriesInput {
    account_id: string
    // Copied onto each generated statement.
    currency_code?: string
    recurrence_unit: BillRecurrenceUnit
    recurrence_count: number
    // First occurrence's statement_date.
    anchor_date: string
}
// account_id and anchor_date are both create-only server-side.
export type StatementSeriesPatch = Partial<Omit<StatementSeriesInput, "account_id" | "anchor_date">>

// One occurrence -- either a standalone statement (series_id null) or a
// single cycle generated from a StatementSeries (see sync_statements on the
// backend, called at the top of every statement/notification read).
export interface Statement {
    id: string
    user_id?: string | null
    series_id?: string | null
    account_id: string
    statement_date: string
    period_start: string
    period_end: string
    received_date?: string | null
    opening_balance?: string | null
    closing_balance?: string | null
    currency_code?: string | null
    notes?: string | null
    is_active: boolean
    created_at: string
    updated_at: string
}

// The recurring schedule a Statement occurrence is generated from. An
// account can only have one active series at a time (enforced server-side).
// account_id and anchor_date are both create-only.
export interface StatementSeries {
    id: string
    user_id?: string | null
    account_id: string
    currency_code?: string | null
    recurrence_unit: BillRecurrenceUnit
    recurrence_count: number
    anchor_date: string
    is_active: boolean
    created_at: string
    updated_at: string
}

// Shape of a row from GET /statements/search (dompet.vw_statements) --
// joined account name, plus status derived from received_date/statement_date
// rather than stored. Active statements only (the view is pre-filtered).
export interface StatementSearchResult {
    id: string
    account_id: string
    account: string
    statement_date: string
    period_start: string
    period_end: string
    received_date?: string | null
    status: StatementStatus
    is_recurring: boolean
    opening_balance?: string | null
    closing_balance?: string | null
    currency?: string | null
    notes?: string | null
    attachment_count: number
    attachments: AttachmentRef[]
}

export interface StatementAttachmentLink {
    statement_id: string
    attachment_id: string
    created_at: string
}

export type StagedTransactionStatus = "draft" | "approved" | "discarded"
// 'import' exists server-side but is reserved for a later phase -- the API
// doesn't accept it yet.
export type StagedTransactionOrigin = "manual" | "suggestion"

export interface StagedTransactionInput {
    // Defaults to "suggestion" if origin_transaction_id is given, else "manual".
    origin?: StagedTransactionOrigin
    // Records the transaction a suggestion-sourced draft was copied from;
    // also inherits its tags/budgets unless tag_ids/budget_ids are given.
    origin_transaction_id?: string
    // Every field below is optional -- a draft can be saved half-filled;
    // completeness is only checked on approve.
    name?: string | null
    type?: TransactionType | null
    amount?: number | null
    currency_code?: string | null
    category_id?: string | null
    source_account_id?: string | null
    destination_account_id?: string | null
    // Each independently must already be linked to its own leg's account,
    // same rule as Transaction.
    source_location_id?: string | null
    destination_location_id?: string | null
    datetime?: string | null
    notes?: string | null
    // Sent as full lists -- a key that's present replaces that set
    // wholesale; a key left out leaves the existing links untouched.
    tag_ids?: string[]
    budget_ids?: string[]
    attachment_ids?: string[]
}
// origin/origin_transaction_id are create-only -- not in the backend's
// updatable field set.
export type StagedTransactionPatch = Partial<Omit<StagedTransactionInput, "origin" | "origin_transaction_id">>

export interface StagedTransaction {
    id: string
    user_id: string
    status: StagedTransactionStatus
    origin: StagedTransactionOrigin
    origin_transaction_id?: string | null
    // The real transaction this draft became, once approved.
    approved_transaction_id?: string | null
    name?: string | null
    type?: TransactionType | null
    amount?: string | null
    currency_code?: string | null
    category_id?: string | null
    source_account_id?: string | null
    destination_account_id?: string | null
    source_location_id?: string | null
    destination_location_id?: string | null
    datetime?: string | null
    // Staging-only working note -- deliberately not carried onto the real
    // transaction when approved.
    notes?: string | null
    tag_ids: string[]
    budget_ids: string[]
    attachment_ids: string[]
    created_at: string
    updated_at: string
}

// Shape of a row from GET /staged-transactions/search (dompet.vw_staged_transactions).
export interface StagedTransactionSearchResult {
    id: string
    status: StagedTransactionStatus
    origin: StagedTransactionOrigin
    origin_transaction_id?: string | null
    approved_transaction_id?: string | null
    name?: string | null
    type?: TransactionType | null
    amount?: string | null
    currency?: string | null
    category?: string | null
    category_id?: string | null
    source_account?: string | null
    source_account_id?: string | null
    destination_account?: string | null
    destination_account_id?: string | null
    source_location?: string | null
    destination_location?: string | null
    datetime?: string | null
    notes?: string | null
    // Field names still blocking approval (e.g. "amount", "datetime").
    missing_fields: string[]
    is_complete: boolean
    created_at: string
    updated_at: string
}

// Row from GET /transactions/suggestions (dompet.vw_transaction_suggestions)
// -- not a stored resource, just a ranked grouping of past transactions
// sharing name/type/currency/category/both accounts. origin_transaction_id
// is the group's most recent transaction; open the add page with
// ?from=<id> to prefill a new transaction from it.
export interface TransactionSuggestion {
    name: string
    type: TransactionType
    currency: string
    category_id?: string | null
    category?: string | null
    source_account_id: string
    source_account: string
    destination_account_id: string
    destination_account: string
    source_location_id?: string | null
    destination_location_id?: string | null
    // The most common amount across the pattern's past uses.
    typical_amount: string
    // The amount of the most recent use.
    last_amount: string
    times_used: number
    used_last_90d: number
    last_used: string
    // Past uses around this time of day on the same kind of day; 0 when no
    // tz_offset was passed to the search.
    time_matches: number
    // Recency-weighted frequency.
    score: number
    // score with the time-of-day boost applied -- what results are sorted by.
    ranked_score: number
    origin_transaction_id: string
}

export interface Notification {
    id: string
    user_id: string
    type: NotificationType
    message: string
    description?: string | null
    entity_type?: string | null
    entity_id?: string | null
    is_read: boolean
    created_at: string
}

export interface NotificationInput {
    type: NotificationType
    message: string
    description?: string
    entity_type?: string
    entity_id?: string
}

export interface UserInput {
    // 3-30 chars, letters/numbers/underscore only (enforced server-side) — the
    // public handle other users address this account by. Unrelated to the
    // Cognito sign-in username, which is the account's email.
    username: string
    display_name?: string | null
    configuration?: Record<string, unknown>
    // Set to request a presigned upload URL for a new avatar (restricted
    // server-side to image/png|jpeg|webp|gif) — stored at a fixed
    // profiles/{user_id}/avatar key, so a new upload just overwrites the old one.
    avatar_content_type?: string
}
export type UserPatch = Partial<UserInput>

export interface AssistantReply {
    reply: string
}

// The backend holds no conversation state between requests -- the full
// history (oldest first, alternating user/assistant) is sent back on
// every call. Each assistant entry's text must be the exact reply string
// the backend returned for that turn.
export interface AssistantHistoryEntry {
    role: "user" | "assistant"
    text: string
}
