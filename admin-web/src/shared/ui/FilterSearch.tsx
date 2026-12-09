import { Search, X } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { FormField } from '@/shared/ui/FormField'

/** Filter-drawer search. Same icon, clear button, and label as the copied blocks. */
export function FilterSearch({
  placeholder,
  value,
  onChange,
  showClear,
}: {
  placeholder: string
  value: string
  onChange: (value: string) => void
  showClear: boolean
}) {
  return (
    <FormField label="Search">
      <div className="relative">
        <Search size={16} className="pointer-events-none absolute top-2.5 left-3 text-muted-foreground" />
        <Input
          className="pr-9 pl-9"
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        {showClear && (
          <button
            type="button"
            className="absolute top-2 right-2 rounded-md p-1 text-muted-foreground hover:bg-muted"
            onClick={() => onChange('')}
          >
            <X size={14} />
          </button>
        )}
      </div>
    </FormField>
  )
}
