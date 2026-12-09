import { useEffect, type Dispatch, type SetStateAction } from 'react'

/** Trim the search box after 350ms. Reset the page only when the trimmed text changes. */
export function useDebouncedPageSearch(
  searchInput: string,
  setSearch: Dispatch<SetStateAction<string>>,
  setPage: Dispatch<SetStateAction<number>>,
) {
  useEffect(() => {
    const t = window.setTimeout(() => {
      const next = searchInput.trim()
      setSearch((prev) => {
        if (prev === next) return prev
        setPage(1)
        return next
      })
    }, 350)
    return () => window.clearTimeout(t)
  }, [searchInput, setSearch, setPage])
}
