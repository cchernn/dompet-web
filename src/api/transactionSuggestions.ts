import apiClient from "@/lib/apiClient"
import type { TransactionSuggestion, TransactionType } from "@/api/types"

export interface TransactionSuggestionParams {
    page?: number
    pageSize?: number
    // ILIKE on name.
    q?: string
    type?: TransactionType
    // Minimum times_used to qualify; server default is 2.
    minUses?: number
    // Caller's UTC offset in minutes EAST of UTC (480 for Malaysia) --
    // note this is the sign-flipped opposite of JS's own
    // Date.prototype.getTimezoneOffset(). When given, patterns usually
    // recorded around this time of day (and this kind of day) are boosted.
    tzOffset?: number
}

// Not a stored resource -- a ranked grouping of the caller's own past
// transactions sharing name/type/currency/category/both accounts. No
// create/edit; each row's origin_transaction_id is meant to be used either
// to prefill /transactions/add?from=<id> or passed as origin_transaction_id
// when staging a draft (see createStagedTransaction).
export const searchTransactionSuggestions = ({ page = 1, pageSize = 25, q, type, minUses, tzOffset }: TransactionSuggestionParams = {}) =>
    apiClient.get<TransactionSuggestion[]>("/transactions/suggestions", {
        page, page_size: pageSize, q, type, min_uses: minUses, tz_offset: tzOffset,
    })

// Current local offset in minutes EAST of UTC, matching tz_offset's sign
// convention (opposite of getTimezoneOffset()).
export const currentTzOffset = () => -new Date().getTimezoneOffset()
