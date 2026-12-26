import { createContext, useContext } from "react"

export type Confirmation = {
  title: string
  description: string
  action: string
}

export const ConfirmationContext = createContext<
  ((options: Confirmation) => Promise<boolean>) | null
>(null)

export function useConfirmation() {
  const confirm = useContext(ConfirmationContext)
  if (!confirm) throw new Error("Missing ConfirmationProvider")
  return confirm
}
