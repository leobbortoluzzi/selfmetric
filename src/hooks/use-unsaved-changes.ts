import { useEffect } from "react"

export function confirmPageLeave() {
  return window.dispatchEvent(
    new Event("before-page-leave", { cancelable: true })
  )
}

export function useUnsavedChanges(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return
    function beforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = ""
    }
    function beforeLeave(event: Event) {
      if (
        !window.confirm(
          "Há alterações não salvas. Sair desta tela e descartar o rascunho?"
        )
      )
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
