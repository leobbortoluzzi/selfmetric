import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  ConfirmationContext,
  type Confirmation,
} from "@/hooks/use-confirmation"

export function ConfirmationProvider({ children }: { children: ReactNode }) {
  const [prompt, setPrompt] = useState<Confirmation | null>(null)
  const pending = useRef<((confirmed: boolean) => void) | null>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const confirm = useCallback((options: Confirmation) => {
    if (pending.current) return Promise.resolve(false)
    return new Promise<boolean>((resolve) => {
      pending.current = resolve
      setPrompt(options)
    })
  }, [])

  useEffect(() => () => pending.current?.(false), [])

  function finish(confirmed: boolean) {
    pending.current?.(confirmed)
    pending.current = null
    setPrompt(null)
  }

  return (
    <ConfirmationContext.Provider value={confirm}>
      {children}
      <AlertDialog
        open={!!prompt}
        onOpenChange={(open) => {
          if (!open) finish(false)
        }}
      >
        {prompt && (
          <AlertDialogContent initialFocus={cancel}>
            <AlertDialogHeader>
              <AlertDialogTitle>{prompt.title}</AlertDialogTitle>
              <AlertDialogDescription>
                {prompt.description}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel ref={cancel}>Cancelar</AlertDialogCancel>
              <AlertDialogAction onClick={() => finish(true)}>
                {prompt.action}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        )}
      </AlertDialog>
    </ConfirmationContext.Provider>
  )
}
