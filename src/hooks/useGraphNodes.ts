import { useMemo, useState } from 'react'
import type { GraphNode } from '../map/types'
import { laneRouteNodes } from '../services/laneRoutes'
import { multimodalDataService, useMapResource } from '../services/multimodalDataService'

const empty: GraphNode[] = []

// Preserve each view's lookup priority when two nodes share an alias.
export function useGraphNodes(order: 'catalog-first' | 'search-first') {
  const catalog = useMapResource(multimodalDataService.nodes)
  const catalogNodes = catalog?.data ?? empty
  const catalogIndex = laneRouteNodes(catalogNodes)
  const [remembered, setRemembered] = useState<GraphNode[]>([])
  const nodes = useMemo(() => {
    if (!remembered.length) return catalogNodes
    if (order === 'search-first') return [...remembered, ...catalogNodes]
    return [...catalogNodes, ...remembered.filter((node) => !catalogIndex.byId.has(node.id))]
  }, [order, remembered, catalogNodes, catalogIndex])
  const ids = laneRouteNodes(nodes)
  const rememberNodes = (...items: GraphNode[]) => {
    const known = order === 'search-first' ? ids : catalogIndex
    const extra = items.filter((node) => !known.byId.has(node.id))
    if (extra.length) {
      setRemembered((current) => [...new Map([...current, ...extra].map((node) => [node.id, node])).values()])
    }
  }
  return { catalog, catalogNodes, nodes, ids, byId: ids.byId, rememberNodes }
}
