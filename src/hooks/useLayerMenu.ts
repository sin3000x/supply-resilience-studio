import { useEffect, useRef, useState } from 'react'

export function useLayerMenu() {
  const [layersOpen, setLayersOpen] = useState(false)
  const layerControl = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!layersOpen) return
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !layerControl.current?.contains(event.target)) setLayersOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [layersOpen])
  return { layersOpen, setLayersOpen, layerControl }
}
