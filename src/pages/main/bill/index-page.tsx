import { useSearchParams } from "react-router-dom"
import BillGroupListPage from "./group-list"
import BillListPage from "./list"

// /bills itself: the groups view, unless scoped into a group's individual
// occurrences via ?series_id= or ?bill_id= (set by BillGroupListPage).
function BillsIndexPage() {
    const [searchParams] = useSearchParams()
    if (searchParams.get("series_id") || searchParams.get("bill_id")) {
        return <BillListPage />
    }
    return <BillGroupListPage />
}

export default BillsIndexPage
