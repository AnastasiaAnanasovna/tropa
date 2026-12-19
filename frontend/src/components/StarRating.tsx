import { useRef, useState, type KeyboardEvent } from "react"

type Props = { value: number; onChange: (rating: number) => void; describedBy?: string; invalid?: boolean }

export function StarRating({ value, onChange, describedBy, invalid }: Props) {
  const [hovered, setHovered] = useState<number | null>(null)
  const buttons = useRef<Array<HTMLButtonElement | null>>([])
  const chosen = value || 1

  function onKey(event: KeyboardEvent<HTMLButtonElement>, rating: number) {
    let next: number
    switch (event.key) {
      case "ArrowRight": case "ArrowUp": next = Math.min(5, rating + 1); break
      case "ArrowLeft": case "ArrowDown": next = Math.max(1, rating - 1); break
      case "Home": next = 1; break
      case "End": next = 5; break
      default: return
    }
    event.preventDefault()
    setHovered(null)
    onChange(next)
    buttons.current[next - 1]?.focus()
  }

  return <div className="star-input" role="radiogroup" aria-label="Оценка товара"
    aria-required="true" aria-invalid={invalid} aria-describedby={describedBy}
    onMouseLeave={() => setHovered(null)}>
    {[1, 2, 3, 4, 5].map((rating) =>
      <button key={rating} ref={(element) => { buttons.current[rating - 1] = element }}
        type="button" role="radio" aria-checked={value === rating}
        aria-label={`Оценка ${rating} из 5`} tabIndex={rating === chosen ? 0 : -1}
        className={rating <= (hovered ?? value) ? "selected" : ""}
        onMouseEnter={() => setHovered(rating)} onClick={() => onChange(rating)}
        onKeyDown={(event) => onKey(event, rating)}>
        <span aria-hidden="true">★</span>
      </button>,
    )}
  </div>
}
