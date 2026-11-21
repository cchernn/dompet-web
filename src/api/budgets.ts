import apiClient from "@/lib/apiClient"
import { invalidateResource } from "@/lib/resourceCache"
import type { Budget, BudgetInput, BudgetPatch, BudgetSearchResult, BudgetSummary, BudgetTrend, Transaction, TrendBucket } from "@/api/types"
import type { ListParams, SearchParams } from "@/api/accounts"

export const listBudgets = ({ page = 1, pageSize = 25, includeInactive = false }: ListParams = {}) =>
    apiClient.get<Budget[]>("/budgets", { page, page_size: pageSize, include_inactive: includeInactive || undefined })

// Filter-dropdown source: up to 1000 rows in one call, ordered by
// transaction_count desc then name asc (most-used budgets sort first).
// budgetId is an exact match (vs. q's substring ILIKE on name) -- prefer it
// whenever a specific budget's id is known, e.g. one picked from a dropdown,
// since a budget name can be a substring of another's.
export const searchBudgets = ({ page = 1, pageSize = 25, q, budgetId }: SearchParams & { budgetId?: string } = {}) =>
    apiClient.get<BudgetSearchResult[]>("/budgets/search", { page, page_size: pageSize, q, budget_id: budgetId })

// Same filter contract as searchBudgets's `q`/`budgetId`, plus a date range —
// the backend reuses this on both the summary and trend queries.
export interface BudgetInsightsParams {
    from?: string
    to?: string
    q?: string
    budgetId?: string
}

export const getBudgetSummary = ({ from, to, q, budgetId }: BudgetInsightsParams = {}) =>
    apiClient.get<BudgetSummary>("/budgets/summary", { from, to, q, budget_id: budgetId })

export const getBudgetTrend = (bucket: TrendBucket, { from, to, q, budgetId }: BudgetInsightsParams = {}) =>
    apiClient.get<BudgetTrend>("/budgets/trend", { bucket, from, to, q, budget_id: budgetId })

export const getBudget = (budgetId: string) => apiClient.get<Budget>(`/budgets/${budgetId}`)

export const createBudget = (body: BudgetInput) =>
    apiClient.post<Budget>("/budgets", body).then((result) => { invalidateResource("budgets"); return result })

export const updateBudget = (budgetId: string, body: BudgetPatch) =>
    apiClient.put<Budget>(`/budgets/${budgetId}`, body).then((result) => { invalidateResource("budgets"); return result })

// One-way soft delete (is_active=false) — no reactivate route exists.
export const deleteBudget = (budgetId: string) =>
    apiClient.delete<Budget>(`/budgets/${budgetId}`).then((result) => { invalidateResource("budgets"); return result })

// Read-only sub-list. Returns the plain Transaction model (raw account/
// category ids, `datetime` not `date`) — NOT the denormalized search-view
// shape (TransactionSearchResult) that /transactions/search returns. As of
// this backend version it also does NOT filter out deactivated transactions
// (a known backend gap) — don't filter client-side.
export const listBudgetTransactions = (budgetId: string, { page = 1, pageSize = 25 }: { page?: number; pageSize?: number } = {}) =>
    apiClient.get<Transaction[]>(`/budgets/${budgetId}/transactions`, { page, page_size: pageSize })
