import apiClient from "@/lib/apiClient"
import type { BillGroup, BillGroupKind } from "@/api/types"

export interface BillGroupSearchParams {
    page?: number
    pageSize?: number
    q?: string
    kind?: BillGroupKind
    category?: string
    account?: string
    isOverdue?: boolean
    // Backend default is false: fully-settled one-off bills drop off the
    // list, while series groups always stay listed regardless of paid
    // status. Max page size 1000, same as /bills/search.
    includePaid?: boolean
}

// One row per bill_series or standalone bill -- see dompet.vw_bill_groups.
export const searchBillGroups = ({ page = 1, pageSize = 25, q, kind, category, account, isOverdue, includePaid }: BillGroupSearchParams = {}) =>
    apiClient.get<BillGroup[]>("/bills/groups", {
        page, page_size: pageSize, q, kind, category, account,
        is_overdue: isOverdue, include_paid: includePaid,
    })
