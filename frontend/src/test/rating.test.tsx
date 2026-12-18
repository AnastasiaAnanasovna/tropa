import { useState } from "react"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import { StarRating } from "../components/StarRating"

function RatingExample() {
  const [value, setValue] = useState(0)
  return <><StarRating value={value} onChange={setValue}/><button>Следующее поле</button></>
}

describe("StarRating", () => {
  it("supports roving keyboard focus and bounded arrow/Home/End controls", async () => {
    const user = userEvent.setup()
    render(<RatingExample/>)
    const first = screen.getByRole("radio", { name: "Оценка 1 из 5" })
    const second = screen.getByRole("radio", { name: "Оценка 2 из 5" })
    const fifth = screen.getByRole("radio", { name: "Оценка 5 из 5" })
    await user.tab()
    expect(first).toHaveFocus()
    await user.keyboard("{ArrowRight}")
    expect(second).toHaveFocus()
    expect(second).toHaveAttribute("aria-checked", "true")
    await user.keyboard("{End}{ArrowUp}")
    expect(fifth).toHaveFocus()
    expect(fifth).toHaveAttribute("aria-checked", "true")
    await user.keyboard("{Home}{ArrowLeft}")
    expect(first).toHaveFocus()
    expect(first).toHaveAttribute("aria-checked", "true")
    await user.tab()
    expect(screen.getByRole("button", { name: "Следующее поле" })).toHaveFocus()
  })

  it("supports hover preview and mouse selection", async () => {
    const user = userEvent.setup()
    render(<RatingExample/>)
    const fourth = screen.getByRole("radio", { name: "Оценка 4 из 5" })
    await user.hover(fourth)
    expect(fourth).toHaveClass("selected")
    expect(fourth).toHaveAttribute("aria-checked", "false")
    await user.click(fourth)
    await user.unhover(fourth)
    expect(fourth).toHaveAttribute("aria-checked", "true")
  })
})
