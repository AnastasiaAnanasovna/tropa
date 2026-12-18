import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { QueryClientProvider } from "@tanstack/react-query"
import { RouterProvider } from "react-router/dom"
import { queryClient } from "./api/queries"
import { createStoreRouter } from "./router"
import "./styles.css"

const root = document.getElementById("root")
if (!root) throw new Error("Application root is missing")
const router = createStoreRouter()

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router}/>
    </QueryClientProvider>
  </StrictMode>,
)
