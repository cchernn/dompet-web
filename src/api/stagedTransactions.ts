import apiClient from "@/lib/apiClient"
import { invalidateResource } from "@/lib/resourceCache"
import type {
    StagedTransaction, StagedTransactionInput, StagedTransactionPatch, StagedTransactionSearchResult,
    StagedTransactionStatus, StagedTransactionOrigin, TransactionType, Transaction,
} from "@/api/types"
import type { ListParams } from "@/api/accounts"

// status defaults to "draft" server-side if omitted; pass "all" for every status.
export const listStagedTransactions = ({ page = 1, pageSize = 25 }: ListParams = {}, status?: StagedTransactionStatus | "all") =>
    apiClient.get<StagedTransaction[]>("/staged-transactions", { page, page_size: pageSize, status })

export interface StagedTransactionSearchParams {
    page?: number
    pageSize?: number
    // ILIKE on name OR notes.
    q?: string
    // Defaults to "draft" server-side if omitted; pass "all" for every status.
    status?: StagedTransactionStatus | "all"
    type?: TransactionType
    origin?: StagedTransactionOrigin
    isComplete?: boolean
    // Matches either leg.
    accountId?: string
}

export const searchStagedTransactions = ({ page = 1, pageSize = 25, q, status, type, origin, isComplete, accountId }: StagedTransactionSearchParams = {}) =>
    apiClient.get<StagedTransactionSearchResult[]>("/staged-transactions/search", {
        page, page_size: pageSize, q, status, type, origin, is_complete: isComplete, account_id: accountId,
    })

export const getStagedTransaction = (stagedId: string) => apiClient.get<StagedTransaction>(`/staged-transactions/${stagedId}`)

export const createStagedTransaction = (body: StagedTransactionInput) =>
    apiClient.post<StagedTransaction>("/staged-transactions", body).then((result) => { invalidateResource("staged-transactions"); return result })

export const updateStagedTransaction = (stagedId: string, body: StagedTransactionPatch) =>
    apiClient.put<StagedTransaction>(`/staged-transactions/${stagedId}`, body).then((result) => { invalidateResource("staged-transactions"); return result })

// One-way soft delete (status -> 'discarded') -- no reactivate route exists.
export const discardStagedTransaction = (stagedId: string) =>
    apiClient.delete<StagedTransaction>(`/staged-transactions/${stagedId}`).then((result) => { invalidateResource("staged-transactions"); return result })

// Turns a draft into a real transaction (same validation as POST /transactions)
// and marks the draft approved, returning the new transaction. `datetime`
// supplies or overrides the draft's own datetime at approval time (required
// if the draft was staged without one).
export const approveStagedTransaction = (stagedId: string, datetime?: string) =>
    apiClient.post<Transaction>(`/staged-transactions/${stagedId}/approve`, datetime ? { datetime } : undefined)
        .then((result) => { invalidateResource("staged-transactions"); return result })
