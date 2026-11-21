// Sentinel for "no filter selected" in a Select/Combobox, since those
// components can't use an empty string as a value.
export const ALL = "__all__"

// Filter dropdowns fetch every row in one call rather than paginating — the
// */search endpoints for these resources raise the page-size ceiling to
// 1000 (vs. the normal list endpoints' 100) specifically for this use case.
export const FILTER_OPTIONS_PAGE_SIZE = 1000
