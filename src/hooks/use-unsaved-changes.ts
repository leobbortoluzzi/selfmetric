import { useEffect } from "react"
import { useConfirmation } from "@/hooks/use-confirmation"

export function useConfirmPageLeave() {
  const confirm = useConfirmation()
  return function confirmPageLeave() {
    const clean = window.dispatchEvent(
      new Event("before-page-leave", { cancelable: true })
    )
    return (
      clean ||
      confirm({
        title: "Descartar alterações?",
        description:
          "Se você sair desta tela, as alterações não salvas serão perdidas.",
        action: "Descartar e sair",
      })
    )
  }
}

export function useUnsavedChanges(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return
    function beforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = ""
    }
    function beforeLeave(event: Event) {
      event.preventDefault()
    }
    window.addEventListener("beforeunload", beforeUnload)
    window.addEventListener("before-page-leave", beforeLeave)
    return () => {
      window.removeEventListener("beforeunload", beforeUnload)
      window.removeEventListener("before-page-leave", beforeLeave)
    }
  }, [dirty])
}
