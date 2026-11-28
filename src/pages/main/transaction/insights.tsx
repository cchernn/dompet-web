import { useMemo, useState } from "react"
import { addDays, endOfMonth, format } from "date-fns"
import { ArrowRightLeft, Receipt, TrendingDown, TrendingUp, Wallet } from "lucide-react"
import { KpiCard } from "@/components/kpi-card"
import { DonutChart, type DonutChartDatum } from "@/components/charts/donut-chart"
import { TrendChart } from "@/components/charts/trend-chart"
import { LoadingState } from "@/components/loading-state"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Carousel, CarouselContent, CarouselItem, CarouselDots } from "@/components/ui/carousel"
import { formatAmount } from "@/lib/format"
import { CURRENCIES } from "@/lib/currencies"
import { fillTrendGaps } from "@/lib/trend"
import { useAsyncData } from "@/hooks/use-async-data"
import { useIsMobile } from "@/hooks/use-mobile"
import { getTransactionSummary, getTransactionTrend, type TransactionInsightsParams } from "@/api/transactions"
import type { TrendBucket, TransactionTrendPoint } from "@/api/types"

function currencySymbol(code: string): string {
    return CURRENCIES.find((c) => c.code === code)?.symbol ?? code
}

function money(code: string, value?: string): string {
    return `${currencySymbol(code)} ${formatAmount(value ?? "0")}`
}

// Every breakdown row carries total_income/total_expense (transfers are
// excluded from all of them) -- the donut's slice size is their sum, same
// "total activity" meaning the single `total` field had before this was
// split by currency and direction.
function toDonutData<T extends { total_income: string; total_expense: string }>(
    items: T[], labelOf: (item: T) => string, maxSlices = 5
): DonutChartDatum[] {
    const valueOf = (item: T) => Number(item.total_income) + Number(item.total_expense)
    const sorted = [...items].sort((a, b) => valueOf(b) - valueOf(a))
    const top = sorted.slice(0, maxSlices)
    const rest = sorted.slice(maxSlices)
    const data: DonutChartDatum[] = top.map((item) => ({ label: labelOf(item), value: valueOf(item) }))
    if (rest.length > 0) {
        data.push({ label: "Other", value: rest.reduce((sum, item) => sum + valueOf(item), 0), clickable: false })
    }
    return data
}

// period_start carries time, not just a date, so `new Date(...)` parses it
// correctly in local time (unlike a bare "YYYY-MM-DD" string elsewhere in
// this app, which would shift a day under UTC parsing).
function bucketDateRange(bucket: TrendBucket, point: TransactionTrendPoint): { from: string; to: string } {
    const start = new Date(point.period_start)
    const from = format(start, "yyyy-MM-dd")
    if (bucket === "day") return { from, to: from }
    if (bucket === "week") return { from, to: format(addDays(start, 6), "yyyy-MM-dd") }
    return { from, to: format(endOfMonth(start), "yyyy-MM-dd") }
}

interface TransactionInsightsProps {
    filters: TransactionInsightsParams
    onDrilldown: (patch: Partial<TransactionInsightsParams>) => void
}

export function TransactionInsights({ filters, onDrilldown }: TransactionInsightsProps) {
    const [bucket, setBucket] = useState<TrendBucket>("day")
    // null = "follow the backend's default" (the caller's default_currency,
    // or the most active currency if they haven't set one).
    const [currency, setCurrency] = useState<string | null>(null)
    const filterKey = JSON.stringify(filters)
    // Click-to-filter is disabled on mobile — slices/bars are too small to
    // tap precisely there, and it fights with scroll gestures.
    const isMobile = useIsMobile()

    const { data: summary, loading: summaryLoading } = useAsyncData(() => getTransactionSummary(filters), [filterKey])
    const { data: trend, loading: trendLoading } = useAsyncData(() => getTransactionTrend(bucket, filters), [filterKey, bucket])

    const currencies = summary?.currencies ?? []
    const selectedCurrency = (currency && currencies.includes(currency) ? currency : currencies[0]) ?? summary?.default_currency ?? null
    const totals = summary && selectedCurrency ? summary.by_total[selectedCurrency] : undefined

    const trendSeries = useMemo(() => {
        const series = selectedCurrency ? (trend?.series ?? []).filter((point) => point.currency === selectedCurrency) : []
        return fillTrendGaps(series, bucket, filters.from, filters.to)
    }, [trend, bucket, filters.from, filters.to, selectedCurrency])

    if (summaryLoading && !summary) return <LoadingState />
    if (!summary) return null
    if (!selectedCurrency) {
        return <div className="text-sm text-muted-foreground px-2">No transactions for these filters</div>
    }

    const byCategory = summary.by_category.filter((item) => item.currency === selectedCurrency)
    const byAccount = summary.by_account.filter((item) => item.currency === selectedCurrency)
    const byBudget = summary.by_budget.filter((item) => item.currency === selectedCurrency)
    const byUser = summary.by_user.filter((item) => item.currency === selectedCurrency)

    const kpiCards = [
        <KpiCard key="income" label="Total Income" value={money(selectedCurrency, totals?.total_income)} icon={TrendingUp} valueClassName="text-green-600" />,
        <KpiCard key="expense" label="Total Expense" value={money(selectedCurrency, totals?.total_expense)} icon={TrendingDown} valueClassName="text-red-600" />,
        <KpiCard key="transfers" label="Transfers" value={money(selectedCurrency, totals?.total_transfer)} icon={ArrowRightLeft} valueClassName="text-blue-600" />,
        <KpiCard key="net" label="Net" value={money(selectedCurrency, totals?.net)} icon={Wallet} />,
        <KpiCard key="count" label="Transactions" value={(totals?.transaction_count ?? 0).toLocaleString()} icon={Receipt} />,
    ]

    const donutCards = [
        <DonutChart
            key="category"
            title="By Category"
            data={toDonutData(byCategory, (item) => item.category)}
            onSliceClick={isMobile ? undefined : (label) => onDrilldown({ category: label })}
        />,
        <DonutChart
            key="account"
            title="By Account"
            data={toDonutData(byAccount, (item) => item.account)}
            onSliceClick={isMobile ? undefined : (label) => onDrilldown({ account: label })}
        />,
        <DonutChart
            key="budget"
            title="By Budget"
            data={toDonutData(byBudget, (item) => item.budget)}
            onSliceClick={isMobile ? undefined : (label) => onDrilldown({ budgets: label })}
        />,
        // Read-only: there's no owner filter on this page to drill into yet.
        <DonutChart
            key="user"
            title="By User"
            data={toDonutData(byUser, (item) => item.display_name || item.username || "Unknown")}
        />,
    ]

    return (
        <div className="flex flex-col gap-4">
            {currencies.length > 1 && (
                <Select value={selectedCurrency} onValueChange={setCurrency}>
                    <SelectTrigger className="w-28 self-end">
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        {currencies.map((code) => (
                            <SelectItem key={code} value={code}>{code}</SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            )}

            {isMobile ? (
                <Carousel>
                    <CarouselContent>
                        {kpiCards.map((card, index) => (
                            <CarouselItem key={index}>{card}</CarouselItem>
                        ))}
                    </CarouselContent>
                    <CarouselDots />
                </Carousel>
            ) : (
                <div className="grid grid-cols-2 md:grid-cols-5 gap-4">{kpiCards}</div>
            )}

            {isMobile ? (
                <Carousel>
                    <CarouselContent>
                        {donutCards.map((card, index) => (
                            <CarouselItem key={index}>{card}</CarouselItem>
                        ))}
                    </CarouselContent>
                    <CarouselDots />
                </Carousel>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">{donutCards}</div>
            )}

            <TrendChart
                bucket={bucket}
                onBucketChange={setBucket}
                series={trendSeries}
                loading={trendLoading}
                onBarClick={isMobile ? undefined : (point) => onDrilldown(bucketDateRange(bucket, point as TransactionTrendPoint))}
            />
        </div>
    )
}
