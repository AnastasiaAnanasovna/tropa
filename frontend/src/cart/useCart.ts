import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { api } from "../api/client"
import { ApiError, unwrap } from "../api/errors"
import { cartQuery, type CartItem, type Product } from "../api/queries"
import { useSession } from "../api/session"
import { cartLine, emptyCart, guestCart, useGuestCart, withQuantity } from "./guestCart"
import { mergeGuestCart } from "./merge"

type Change = { line: CartItem; quantity: number; operation: "add" | "set" | "remove" }

export function useCart() {
  const { tokens, epoch } = useSession()
  const guest = useGuestCart()
  const queryClient = useQueryClient()
  const query = useQuery({ ...cartQuery(epoch), enabled: !!tokens })
  const key = cartQuery(epoch).queryKey
  const [guestError, setGuestError] = useState("")
  const mutation = useMutation({
    scope: { id: `cart-${epoch}` },
    mutationFn: async (change: Change) => {
      const product_id = change.line.product_id
      if (change.operation === "add") {
        return unwrap(await api.POST("/api/cart/items/", { body: { product_id, quantity: 1 } }))
      }
      if (change.operation === "remove") {
        const result = await api.DELETE("/api/cart/items/{product_id}/", {
          params: { path: { product_id } },
        })
        if (!result.response.ok) throw new ApiError(result.response.status, result.error)
        return undefined
      }
      return unwrap(await api.PATCH("/api/cart/items/{product_id}/", {
        params: { path: { product_id } }, body: { quantity: change.quantity },
      }))
    },
    onMutate: async (change) => {
      await queryClient.cancelQueries({ queryKey: key })
      const previous = queryClient.getQueryData(key)
      queryClient.setQueryData(key, withQuantity(previous ?? emptyCart, change.line, change.quantity))
      return { previous }
    },
    onError: (_error, _change, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous)
      else queryClient.setQueryData(key, emptyCart)
    },
    onSuccess: (result) => {
      if (result) queryClient.setQueryData(key, result)
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  })
  const mergeMutation = useMutation({ mutationFn: () => mergeGuestCart(epoch) })
  const cart = tokens ? query.data ?? emptyCart : guest

  function change(line: CartItem, quantity: number, operation: Change["operation"]) {
    setGuestError("")
    if (quantity < 0 || (quantity > 0 && quantity > line.stock)) return
    if (tokens) mutation.mutate({ line, quantity, operation })
    else {
      try { guestCart.set(line, quantity) }
      catch (error) { setGuestError(error instanceof Error ? error.message : "Не удалось изменить корзину.") }
    }
  }

  return {
    cart,
    count: cart.items.reduce((sum, line) => sum + line.quantity, 0),
    pending: mutation.isPending || mergeMutation.isPending,
    loading: !!tokens && query.isPending,
    queryError: tokens ? query.error : null,
    actionError: guestError || mutation.error || mergeMutation.error,
    retry: () => query.refetch(),
    guestPending: !!tokens && guest.items.length > 0,
    retryMerge: () => mergeMutation.mutate(),
    add(product: Product) {
      const quantity = (cart.items.find((item) => item.product_id === product.id)?.quantity ?? 0) + 1
      change(cartLine(product), quantity, "add")
    },
    setQuantity(line: CartItem, quantity: number) { change(line, quantity, "set") },
    remove(line: CartItem) { change(line, 0, "remove") },
  }
}
