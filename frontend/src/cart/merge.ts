import { api } from "../api/client"
import { unwrap } from "../api/errors"
import { cartQuery, queryClient } from "../api/queries"
import { sessionStore } from "../api/session"
import { guestCart } from "./guestCart"

let merging: { epoch: number; promise: Promise<void> } | undefined

export function mergeGuestCart(epoch: number): Promise<void> {
  if (merging?.epoch === epoch) return merging.promise
  const snapshot = guestCart.getSnapshot()
  if (!snapshot.items.length) return Promise.resolve()
  const promise = (async () => {
    try {
      const result = unwrap(await api.POST("/api/cart/merge/", {
        body: { items: snapshot.items.map(({ product_id, quantity }) => ({ product_id, quantity })) },
      }))
      if (sessionStore.getSnapshot().epoch === epoch) {
        queryClient.setQueryData(cartQuery(epoch).queryKey, result)
        guestCart.completeMerge(snapshot)
      }
    } finally {
      if (merging?.epoch === epoch) merging = undefined
    }
  })()
  merging = { epoch, promise }
  return promise
}
